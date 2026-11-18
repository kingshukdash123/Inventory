import { collection, doc, serverTimestamp, setDoc, query, orderBy, limit, getDocs, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../config/firebase';

const ACTIVITY_COLLECTION = 'activity_ledger';

function sanitizeData(obj) {
  if (obj === null || obj === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch {
    return null;
  }
}

/**
 * Record a comprehensive system activity entry in the activity_ledger collection.
 * Supports running within an active Firestore transaction or as a direct setDoc.
 */
export async function recordSystemActivity({
  actionType,
  category = 'GENERAL',
  billNo = '',
  billId = '',
  targetName = '',
  targetCollection = '',
  targetDocId = '',
  details = null,
  reason = '',
  fieldDiffs = null,
  stockImpact = 'NONE',
  notes = ''
}, externalTransaction = null) {
  try {
    const activityDocRef = doc(collection(db, ACTIVITY_COLLECTION));
    const user = auth.currentUser;
    const performedBy = user ? (user.email || user.uid) : 'System/Staff';

    const resolvedBillNo = billNo || details?.billNo || targetDocId || '';
    const resolvedTargetName = targetName || details?.supplierName || details?.doctorName || '';

    const payload = {
      actionType: String(actionType || ''),
      category: String(category || 'GENERAL'),
      billNo: String(resolvedBillNo || ''),
      billId: String(billId || targetDocId || ''),
      targetName: String(resolvedTargetName || ''),
      targetCollection: String(targetCollection || ''),
      targetDocId: String(targetDocId || ''),
      details: sanitizeData(details),
      reason: String(reason || ''),
      fieldDiffs: sanitizeData(fieldDiffs),
      stockImpact: String(stockImpact || 'NONE'),
      notes: String(notes || ''),
      performedBy: String(performedBy || 'System/Staff'),
      timestamp: serverTimestamp()
    };

    if (externalTransaction && typeof externalTransaction.set === 'function') {
      externalTransaction.set(activityDocRef, payload);
    } else {
      await setDoc(activityDocRef, payload);
    }
  } catch (error) {
    console.error('Failed to record system activity log:', error);
  }
}

/**
 * Fetch recent activity entries from activity_ledger
 */
export async function fetchSystemActivities(limitCount = 60) {
  try {
    const q = query(
      collection(db, ACTIVITY_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({
      id: d.id,
      ...d.data(),
      timestamp: d.data().timestamp?.toDate?.() || d.data().timestamp || null
    }));
  } catch (error) {
    console.error('Error fetching activity ledger:', error);
    return [];
  }
}

/**
 * Subscribe to real-time live activity entries from activity_ledger
 */
export function subscribeSystemActivities(callback, limitCount = 60) {
  try {
    const q = query(
      collection(db, ACTIVITY_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(limitCount)
    );
    return onSnapshot(q, (snapshot) => {
      const activities = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data(),
        timestamp: d.data().timestamp?.toDate?.() || d.data().timestamp || null
      }));
      callback(activities);
    }, (error) => {
      console.warn('Real-time ordered activity subscription warning, falling back to unordered listener:', error);
      const fallbackQuery = query(collection(db, ACTIVITY_COLLECTION), limit(limitCount));
      return onSnapshot(fallbackQuery, (snapshot) => {
        const activities = snapshot.docs.map(d => ({
          id: d.id,
          ...d.data(),
          timestamp: d.data().timestamp?.toDate?.() || d.data().timestamp || null
        }));
        activities.sort((a, b) => {
          const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
          const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
          return tB - tA;
        });
        callback(activities);
      }, (fallbackErr) => {
        console.error('Activity fallback listener also failed:', fallbackErr);
        callback([]);
      });
    });
  } catch (error) {
    console.error('Error setting up activity ledger subscription:', error);
    return () => {};
  }
}
