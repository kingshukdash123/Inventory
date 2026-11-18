import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  getDocs,
  query,
  where,
  limit,
  orderBy
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { parseExpiryToNumber } from '../utils/calculations';

const LEDGER_COLLECTION = 'stock_ledger';
const STOCK_COLLECTION = 'stock';

/**
 * Normalize medicine name, batch number, and expiry date into a clean, uniform string.
 * Strips consecutive spaces and standardizes case.
 */
export function normalizeStockKey(medicineName, batchNo, expiryDate) {
  const normName = (medicineName || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const normBatch = (batchNo || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const normExpiry = (expiryDate || '').trim();
  return `${normName}__${normBatch}__${normExpiry}`;
}

/**
 * Generate a safe, deterministic Firestore document ID for a stock item.
 * Encodes special characters (such as slashes in dates or batch numbers) to ensure Firestore compatibility.
 */
export function getStockDocId(medicineName, batchNo, expiryDate) {
  const key = normalizeStockKey(medicineName, batchNo, expiryDate);
  return encodeURIComponent(key).replace(/\./g, '%2E');
}

/**
 * Resolve the Firestore DocumentReference for a stock item.
 * Direct deterministic lookup first (O(1) document read, no collection scans).
 * Backward compatibility:
 * 1. Checks in-memory allStockDocs if provided.
 * 2. Checks if a document with deterministic ID exists directly.
 * 3. Falls back to querying by fields for any legacy auto-generated doc ID.
 * 4. If new, returns a reference with the deterministic ID for creation.
 */
export async function resolveStockDocRef(medicineName, batchNo, expiryDate, allStockDocs = null) {
  const deterministicId = getStockDocId(medicineName, batchNo, expiryDate);
  const detRef = doc(db, STOCK_COLLECTION, deterministicId);
  const normName = (medicineName || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const normBatch = (batchNo || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const normExpiry = (expiryDate || '').trim();

  // If a pre-fetched array of stock docs is provided (e.g. from in-memory cache), search it
  if (Array.isArray(allStockDocs)) {
    // 1. Exact deterministic ID match
    const byId = allStockDocs.find(d => d.id === deterministicId);
    if (byId) return doc(db, STOCK_COLLECTION, byId.id);

    // 2. Legacy doc match by fields
    const byFields = allStockDocs.find(d => {
      const data = typeof d.data === 'function' ? d.data() : d;
      const dName = (data.medicineName || '').trim().toUpperCase().replace(/\s+/g, ' ');
      const dBatch = (data.batchNo || '').trim().toUpperCase().replace(/\s+/g, ' ');
      const dExpiry = (data.expiryDate || '').trim();
      const expiryMatches = !normExpiry || !dExpiry || dExpiry === normExpiry || 
        (parseExpiryToNumber(dExpiry) > 0 && parseExpiryToNumber(dExpiry) === parseExpiryToNumber(normExpiry));
      return dName === normName && dBatch === normBatch && expiryMatches;
    });
    if (byFields) return doc(db, STOCK_COLLECTION, byFields.id);
  }

  // Direct check for deterministic document: single document read (fast & quota-efficient)
  try {
    const detSnap = await getDoc(detRef);
    if (detSnap.exists()) {
      return detRef;
    }
  } catch (err) {
    console.warn('Error checking deterministic stock doc ref:', err);
  }

  // Fallback: Query Firestore if legacy doc with auto-generated ID or 2-digit year exists
  try {
    const q = query(
      collection(db, STOCK_COLLECTION),
      where('medicineName', '==', normName),
      where('batchNo', '==', normBatch),
      limit(5)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const matched = snap.docs.find(d => {
        const dExpiry = (d.data().expiryDate || '').trim();
        return !normExpiry || !dExpiry || dExpiry === normExpiry ||
          (parseExpiryToNumber(dExpiry) > 0 && parseExpiryToNumber(dExpiry) === parseExpiryToNumber(normExpiry));
      });
      if (matched) return doc(db, STOCK_COLLECTION, matched.id);
      return doc(db, STOCK_COLLECTION, snap.docs[0].id);
    }
  } catch (err) {
    console.warn('Query lookup fallback encountered an error:', err);
  }

  // Fallback 2: Check by batchNo in case legacy doc was stored with mixed-case medicineName
  if (normBatch) {
    try {
      const qBatch = query(
        collection(db, STOCK_COLLECTION),
        where('batchNo', '==', normBatch),
        limit(10)
      );
      const snapBatch = await getDocs(qBatch);
      if (!snapBatch.empty) {
        const matched = snapBatch.docs.find(d => {
          const data = d.data();
          const dName = (data.medicineName || '').trim().toUpperCase().replace(/\s+/g, ' ');
          const dExpiry = (data.expiryDate || '').trim();
          const expiryMatches = !normExpiry || !dExpiry || dExpiry === normExpiry ||
            (parseExpiryToNumber(dExpiry) > 0 && parseExpiryToNumber(dExpiry) === parseExpiryToNumber(normExpiry));
          return dName === normName && expiryMatches;
        });
        if (matched) return doc(db, STOCK_COLLECTION, matched.id);
      }
    } catch (err) {
      console.warn('Batch fallback lookup encountered an error:', err);
    }
  }

  // If completely new, use the deterministic ID
  return detRef;
}

/**
 * Write an immutable audit log entry into `stock_ledger` within an active transaction.
 */
export function recordStockLedgerEntry(transaction, {
  stockDocId,
  medicineName,
  batchNo,
  expiryDate,
  qtyDelta,
  balanceBefore,
  balanceAfter,
  actionType,
  billId = '',
  billNo = '',
  notes = ''
}) {
  const ledgerDocRef = doc(collection(db, LEDGER_COLLECTION));
  const user = auth.currentUser;
  const performedBy = user ? (user.email || user.uid) : 'Anonymous/System';

  transaction.set(ledgerDocRef, {
    stockDocId,
    medicineName: (medicineName || '').trim().toUpperCase(),
    batchNo: (batchNo || '').trim().toUpperCase(),
    expiryDate: (expiryDate || '').trim(),
    qtyDelta: Number(qtyDelta) || 0,
    balanceBefore: Number(balanceBefore) || 0,
    balanceAfter: Number(balanceAfter) || 0,
    actionType: actionType || 'ADJUSTMENT',
    billId: billId || '',
    billNo: billNo || '',
    notes: notes || '',
    performedBy,
    timestamp: serverTimestamp()
  });
}

/**
 * Fetch recent stock ledger history for a specific medicine or across all inventory
 */
export async function fetchStockLedgerEntries(limitCount = 50, medicineName = '') {
  try {
    let q;
    if (medicineName && medicineName.trim()) {
      const norm = medicineName.trim().toUpperCase();
      q = query(
        collection(db, LEDGER_COLLECTION),
        where('medicineName', '==', norm),
        orderBy('timestamp', 'desc'),
        limit(limitCount)
      );
    } else {
      q = query(
        collection(db, LEDGER_COLLECTION),
        orderBy('timestamp', 'desc'),
        limit(limitCount)
      );
    }
    const snap = await getDocs(q);
    return snap.docs.map(d => ({
      id: d.id,
      ...d.data(),
      timestamp: d.data().timestamp?.toDate?.() || d.data().timestamp || null
    }));
  } catch (error) {
    console.error('Error fetching stock ledger:', error);
    return [];
  }
}
