import {
  collection,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  serverTimestamp,
  onSnapshot,
  runTransaction
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { calculateSellingBillSummary, calculateSellingLineItem } from '../utils/calculations';
import { SellingBill } from '../models/sellingBillModel';
import { getOrCreateDoctorByName } from './doctorService';
import { getNextDoctorBillNumber } from './billSequenceService';
import {
  normalizeStockKey,
  resolveStockDocRef,
  recordStockLedgerEntry
} from './stockLedgerService';

const COLLECTION_NAME = 'selling_bill';
const DOCTOR_COLLECTION = 'doctors';

/**
 * Helper to read doctor document snapshots inside an active transaction (READ phase)
 */
async function readDoctorSnapshots(transaction, docAdjList = []) {
  const map = new Map();
  for (const adj of docAdjList) {
    if (adj && adj.doctorId && !map.has(adj.doctorId)) {
      const doctorDocRef = doc(db, DOCTOR_COLLECTION, adj.doctorId);
      const snap = await transaction.get(doctorDocRef);
      map.set(adj.doctorId, { ref: doctorDocRef, snap });
    }
  }
  return map;
}

/**
 * Helper to update doctor balances inside an active transaction (WRITE phase)
 */
function applyDoctorAdjustmentsInTx(transaction, docAdjList = [], doctorSnapMap = new Map()) {
  const aggregated = new Map();
  for (const adj of docAdjList) {
    if (!adj || !adj.doctorId) continue;
    const existing = aggregated.get(adj.doctorId) || { purchasedDiff: 0, paidDiff: 0 };
    existing.purchasedDiff += Number(adj.purchasedDiff) || 0;
    existing.paidDiff += Number(adj.paidDiff) || 0;
    aggregated.set(adj.doctorId, existing);
  }

  for (const [docId, diffs] of aggregated.entries()) {
    const entry = doctorSnapMap.get(docId);
    if (entry && entry.snap && entry.snap.exists()) {
      const data = entry.snap.data();
      const currentPurchased = Number(data.purchasedAmount || 0);
      const currentPaid = Number(data.paidAmount || 0);
      const newPurchased = Number((currentPurchased + diffs.purchasedDiff).toFixed(2));
      const newPaid = Number((currentPaid + diffs.paidDiff).toFixed(2));
      const newDue = Number((newPurchased - newPaid).toFixed(2));

      transaction.update(entry.ref, {
        purchasedAmount: newPurchased,
        paidAmount: newPaid,
        dueAmount: newDue,
        updatedAt: serverTimestamp()
      });
    }
  }
}

/**
 * Build an authoritative cost snapshot map from stock doc snapshots read inside a transaction.
 */
function buildCostSnapshotMap(targetDocSnapMap) {
  const costMap = new Map();
  for (const [key, snap] of targetDocSnapMap.entries()) {
    if (!snap || !snap.exists()) continue;
    const data = snap.data();
    const purchaseNett = Number(data.purchaseRate) || 0;
    if (purchaseNett <= 0) continue;
    const cgst = Number(data.cgstPercent) || 0;
    const sgst = Number(data.sgstPercent) || 0;
    const gstFactor = 1 + (cgst + sgst) / 100;
    costMap.set(key, {
      costTaxableBase: Number((purchaseNett / gstFactor).toFixed(4)),
      costNettRate: Number(purchaseNett.toFixed(4)),
      costSource: 'SNAPSHOT',
      supplierName: (data.supplierName || '').trim(),
    });
  }
  return costMap;
}

/**
 * Attach cost snapshots to selling bill items, preserving existing SNAPSHOT costs on edits.
 */
function applyCostSnapshotsToItems(items = [], costSnapshotMap = new Map(), existingItems = []) {
  const prevSnapshotByKey = new Map();
  for (const prev of existingItems || []) {
    if (prev && prev.costSource === 'SNAPSHOT' && Number(prev.costNettRate) > 0) {
      const k = normalizeStockKey(prev.itemName || '', prev.batchNo || '', prev.expiryDate || '');
      prevSnapshotByKey.set(k, {
        costTaxableBase: Number(prev.costTaxableBase) || null,
        costNettRate: Number(prev.costNettRate) || null,
        costSource: 'SNAPSHOT',
        supplierName: prev.supplierName || '',
      });
    }
  }

  return items.map((item) => {
    const base = typeof item?.toJson === 'function' ? item.toJson() : { ...item };
    const k = normalizeStockKey(base.itemName || '', base.batchNo || '', base.expiryDate || '');
    const preserved = prevSnapshotByKey.get(k);
    const merged = preserved
      ? { ...base, ...preserved }
      : costSnapshotMap.has(k)
      ? { ...base, ...costSnapshotMap.get(k) }
      : base;

    if (merged.costTaxableBase === undefined || merged.costTaxableBase === null || Number(merged.costTaxableBase) <= 0) {
      delete merged.costTaxableBase;
    }
    if (merged.costNettRate === undefined || merged.costNettRate === null || Number(merged.costNettRate) <= 0) {
      delete merged.costNettRate;
    }
    if (!merged.costSource) {
      delete merged.costSource;
    }
    if (!merged.supplierName) {
      delete merged.supplierName;
    }
    return merged;
  });
}

/**
 * Helper to group line items in a selling bill by unique composite key
 */
function groupSellingItems(items = []) {
  const grouped = new Map();
  for (const item of items) {
    const medName = (item.itemName || '').trim();
    const batchNo = (item.batchNo || '').trim();
    const expiry = (item.expiryDate || '').trim();
    if (!medName) continue;

    const key = normalizeStockKey(medName, batchNo, expiry);
    const qty = Number(item.quantity) || 0;

    if (!grouped.has(key)) {
      grouped.set(key, {
        itemName: medName,
        batchNo,
        expiryDate: expiry,
        quantity: qty
      });
    } else {
      grouped.get(key).quantity += qty;
    }
  }
  return grouped;
}

/**
 * Sync selling bill items to decrement from available stock concurrency-safe using Firestore runTransaction.
 * Optionally bundles extraTxOps (e.g. saving the bill doc) and doctor balance updates into the exact same atomic transaction.
 */
export async function deductBillFromStock(sellingBill, extraTxOps = null, doctorAdjustments = []) {
  const groupedItems = groupSellingItems(sellingBill.items);
  const docAdjList = Array.isArray(doctorAdjustments) ? doctorAdjustments : (doctorAdjustments ? [doctorAdjustments] : []);

  if (groupedItems.size === 0) {
    await runTransaction(db, async (tx) => {
      const doctorSnapMap = await readDoctorSnapshots(tx, docAdjList);
      if (extraTxOps && typeof extraTxOps === 'function') {
        extraTxOps(tx);
      }
      applyDoctorAdjustmentsInTx(tx, docAdjList, doctorSnapMap);
    });
    return;
  }

  const itemRefMap = new Map();
  for (const [key, item] of groupedItems.entries()) {
    const docRef = await resolveStockDocRef(item.itemName, item.batchNo, item.expiryDate);
    itemRefMap.set(key, docRef);
  }

  await runTransaction(db, async (transaction) => {
    // 1. READ PHASE: Read all stock docs AND doctor docs BEFORE any writes
    const targetDocSnapMap = new Map();
    for (const [key, docRef] of itemRefMap.entries()) {
      const snap = await transaction.get(docRef);
      targetDocSnapMap.set(key, snap);
    }

    const doctorSnapMap = await readDoctorSnapshots(transaction, docAdjList);

    // 2. WRITE PHASE: Perform deductions
    for (const [key, item] of groupedItems.entries()) {
      const docRef = itemRefMap.get(key);
      const snap = targetDocSnapMap.get(key);

      if (snap && snap.exists()) {
        const data = snap.data();
        const currentAvailable = Number(data.availableQuantity) || 0;
        const newAvailable = Math.max(0, currentAvailable - item.quantity);

        transaction.update(docRef, {
          availableQuantity: newAvailable,
          updatedAt: serverTimestamp(),
          lastModifiedBy: auth.currentUser?.email || 'System'
        });

        recordStockLedgerEntry(transaction, {
          stockDocId: docRef.id,
          medicineName: item.itemName,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          qtyDelta: -item.quantity,
          balanceBefore: currentAvailable,
          balanceAfter: newAvailable,
          actionType: 'SALE_DEDUCT',
          billId: sellingBill.id || '',
          billNo: sellingBill.billNo || '',
          notes: `Sold to Dr. ${sellingBill.doctorName || 'Unknown'}`
        });
      } else {
        console.warn(`Stock document not found for medicine "${item.itemName}" Batch "${item.batchNo}" during sale.`);
      }
    }

    // 3. Execute extra operations (e.g. creating the bill doc) in the exact same transaction
    const costSnapshotMap = buildCostSnapshotMap(targetDocSnapMap);
    if (extraTxOps && typeof extraTxOps === 'function') {
      extraTxOps(transaction, costSnapshotMap);
    }

    // 4. Update doctor balance in the exact same transaction
    applyDoctorAdjustmentsInTx(transaction, docAdjList, doctorSnapMap);
  });
}

/**
 * Revert stock decrement (add sold items back to stock) concurrency-safe using Firestore runTransaction.
 * Optionally bundles extraTxOps (e.g. deleting the bill doc) and doctor balance updates into the exact same atomic transaction.
 */
export async function addBillBackToStock(sellingBill, extraTxOps = null, doctorAdjustments = []) {
  const groupedItems = groupSellingItems(sellingBill.items);
  const docAdjList = Array.isArray(doctorAdjustments) ? doctorAdjustments : (doctorAdjustments ? [doctorAdjustments] : []);

  if (groupedItems.size === 0) {
    await runTransaction(db, async (tx) => {
      const doctorSnapMap = await readDoctorSnapshots(tx, docAdjList);
      if (extraTxOps && typeof extraTxOps === 'function') {
        extraTxOps(tx);
      }
      applyDoctorAdjustmentsInTx(tx, docAdjList, doctorSnapMap);
    });
    return;
  }

  const itemRefMap = new Map();
  for (const [key, item] of groupedItems.entries()) {
    const docRef = await resolveStockDocRef(item.itemName, item.batchNo, item.expiryDate);
    itemRefMap.set(key, docRef);
  }

  await runTransaction(db, async (transaction) => {
    // 1. READ PHASE: Read stock docs and doctor docs
    const targetDocSnapMap = new Map();
    for (const [key, docRef] of itemRefMap.entries()) {
      const snap = await transaction.get(docRef);
      targetDocSnapMap.set(key, snap);
    }

    const doctorSnapMap = await readDoctorSnapshots(transaction, docAdjList);

    // 2. WRITE PHASE: Revert stock
    for (const [key, item] of groupedItems.entries()) {
      const docRef = itemRefMap.get(key);
      const snap = targetDocSnapMap.get(key);

      if (snap && snap.exists()) {
        const data = snap.data();
        const currentAvailable = Number(data.availableQuantity) || 0;
        const newAvailable = currentAvailable + item.quantity;

        transaction.update(docRef, {
          availableQuantity: newAvailable,
          updatedAt: serverTimestamp(),
          lastModifiedBy: auth.currentUser?.email || 'System'
        });

        recordStockLedgerEntry(transaction, {
          stockDocId: docRef.id,
          medicineName: item.itemName,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          qtyDelta: item.quantity,
          balanceBefore: currentAvailable,
          balanceAfter: newAvailable,
          actionType: 'SALE_DELETE',
          billId: sellingBill.id || '',
          billNo: sellingBill.billNo || '',
          notes: `Reverted Doctor Selling Bill: ${sellingBill.billNo || ''}`
        });
      }
    }

    // 3. Execute extra operations (e.g. deleting the bill doc)
    if (extraTxOps && typeof extraTxOps === 'function') {
      extraTxOps(transaction);
    }

    // 4. Update doctor balance in the exact same transaction
    applyDoctorAdjustmentsInTx(transaction, docAdjList, doctorSnapMap);
  });
}

/**
 * Apply the net difference (delta) when updating an existing selling bill.
 * CRITICAL FIX: Does not blindly remove and re-add. Computes exact differences per medicine.
 * Bundles extraTxOps and doctor balance updates into the exact same atomic transaction.
 */
export async function applySellingBillDelta(oldBill, newBill, extraTxOps = null, doctorAdjustments = []) {
  const oldGrouped = groupSellingItems(oldBill?.items || []);
  const newGrouped = groupSellingItems(newBill?.items || []);
  const docAdjList = Array.isArray(doctorAdjustments) ? doctorAdjustments : (doctorAdjustments ? [doctorAdjustments] : []);

  const allKeys = new Set([...oldGrouped.keys(), ...newGrouped.keys()]);

  // Compute quantity delta for each unique key:
  // soldChange = newSoldQty - oldSoldQty
  // stockDelta = -soldChange = oldSoldQty - newSoldQty
  const deltaMap = new Map();
  for (const key of allKeys) {
    const oldItem = oldGrouped.get(key);
    const newItem = newGrouped.get(key);

    const oldQty = oldItem ? oldItem.quantity : 0;
    const newQty = newItem ? newItem.quantity : 0;
    const soldChange = newQty - oldQty;
    const stockDelta = -soldChange; // If sold 2 more (+2), stock changes by -2

    const baseItem = newItem || oldItem;
    deltaMap.set(key, {
      ...baseItem,
      soldChange,
      stockDelta,
      oldQty,
      newQty
    });
  }

  const itemRefMap = new Map();
  for (const [key, item] of deltaMap.entries()) {
    const docRef = await resolveStockDocRef(item.itemName, item.batchNo, item.expiryDate);
    itemRefMap.set(key, docRef);
  }

  await runTransaction(db, async (transaction) => {
    // 1. READ PHASE: Read stock docs and doctor docs
    const targetDocSnapMap = new Map();
    for (const [key, docRef] of itemRefMap.entries()) {
      const snap = await transaction.get(docRef);
      targetDocSnapMap.set(key, snap);
    }

    const doctorSnapMap = await readDoctorSnapshots(transaction, docAdjList);

    // 2. WRITE PHASE: Apply stock adjustments
    for (const [key, itemInfo] of deltaMap.entries()) {
      const { stockDelta, itemName, batchNo, expiryDate } = itemInfo;
      const docRef = itemRefMap.get(key);
      const snap = targetDocSnapMap.get(key);

      if (snap && snap.exists()) {
        const data = snap.data();
        const currentAvailable = Number(data.availableQuantity) || 0;
        const newAvailable = Math.max(0, currentAvailable + stockDelta);

        if (stockDelta !== 0) {
          transaction.update(docRef, {
            availableQuantity: newAvailable,
            updatedAt: serverTimestamp(),
            lastModifiedBy: auth.currentUser?.email || 'System'
          });

          recordStockLedgerEntry(transaction, {
            stockDocId: docRef.id,
            medicineName: itemName,
            batchNo: batchNo,
            expiryDate: expiryDate,
            qtyDelta: stockDelta,
            balanceBefore: currentAvailable,
            balanceAfter: newAvailable,
            actionType: 'SALE_EDIT',
            billId: newBill.id || oldBill.id || '',
            billNo: newBill.billNo || oldBill.billNo || '',
            notes: `Selling Bill Edit (stock adjustment: ${stockDelta > 0 ? '+' + stockDelta : stockDelta})`
          });
        }
      }
    }

    // 3. Execute extra operations (e.g. updating the bill doc)
    const costSnapshotMap = buildCostSnapshotMap(targetDocSnapMap);
    if (extraTxOps && typeof extraTxOps === 'function') {
      extraTxOps(transaction, costSnapshotMap);
    }

    // 4. Update doctor balance in the exact same transaction
    applyDoctorAdjustmentsInTx(transaction, docAdjList, doctorSnapMap);
  });
}

export async function addSellingBillToFirestore(sellingBillData) {
  let doctor = null;
  if (sellingBillData.doctorName) {
    doctor = await getOrCreateDoctorByName(
      sellingBillData.doctorName,
      sellingBillData.doctorPhone,
      sellingBillData.doctorAddress,
      sellingBillData.doctorTaxId,
      sellingBillData.doctorDlNo
    );
  }
  const doctorId = sellingBillData.doctorId || (doctor ? doctor.id : '');

  const zeroQtyItem = (sellingBillData.items || []).find(i => !i.quantity || Number(i.quantity) <= 0);
  if (zeroQtyItem) {
    throw new Error(
      zeroQtyItem.itemName && zeroQtyItem.itemName.trim()
        ? `Quantity for "${zeroQtyItem.itemName}" must not be 0.`
        : 'Product quantity must not be 0.'
    );
  }

  const formattedItems = (sellingBillData.items || []).map(calculateSellingLineItem);
  const fixedDiscount = Number(sellingBillData.fixedDiscount) || 0;
  const summary = calculateSellingBillSummary(formattedItems, fixedDiscount);
  const isDraft = !!sellingBillData.isDraft;

  const billDocRef = doc(collection(db, COLLECTION_NAME));

  let assignedBillNo = sellingBillData.billNo ? String(sellingBillData.billNo).trim() : '';
  if (!assignedBillNo || assignedBillNo.startsWith('#') || assignedBillNo.toUpperCase() === 'AUTO') {
    assignedBillNo = await getNextDoctorBillNumber();
  }

  const sellingBill = new SellingBill({
    id: billDocRef.id,
    billNo: assignedBillNo,
    doctorId: doctorId,
    doctorName: sellingBillData.doctorName || 'Unknown Doctor',
    doctorPhone: sellingBillData.doctorPhone || '',
    doctorAddress: sellingBillData.doctorAddress || (doctor ? doctor.address : '') || '',
    doctorTaxId: sellingBillData.doctorTaxId || (doctor ? doctor.taxId : '') || '',
    doctorDlNo: sellingBillData.doctorDlNo || (doctor ? doctor.dlNo : '') || '',
    invoiceDate: sellingBillData.invoiceDate || new Date().toISOString().split('T')[0],
    notes: sellingBillData.notes || '',
    items: formattedItems,
    summary: summary,
    createdAt: serverTimestamp(),
    isDraft: isDraft,
    stockSynced: !isDraft
  });

  if (!isDraft) {
    const billNet = Math.max(0, summary.totalAmount - (summary.fixedDiscount || 0));
    const doctorAdjustments = doctorId ? [{ doctorId, purchasedDiff: billNet, paidDiff: 0 }] : [];

    // Commit selling bill document creation, stock deduction, and doctor balance update in a single atomic transaction
    await deductBillFromStock(
      sellingBill,
      (transaction, costSnapshotMap = new Map()) => {
        const billJson = sellingBill.toJson();
        billJson.items = applyCostSnapshotsToItems(billJson.items, costSnapshotMap);
        transaction.set(billDocRef, billJson);
      },
      doctorAdjustments
    );
  } else {
    await setDoc(billDocRef, sellingBill.toJson());
  }

  return SellingBill.fromJson({
    id: billDocRef.id,
    ...sellingBill.toJson(),
    createdAt: new Date().toISOString()
  });
}

export async function updateSellingBillInFirestore(sellingBillId, sellingBillData) {
  const isDraft = !!sellingBillData.isDraft;

  const docRef = doc(db, COLLECTION_NAME, sellingBillId);
  const oldDocSnap = await getDoc(docRef);

  let oldBill = null;
  if (oldDocSnap.exists()) {
    oldBill = SellingBill.fromJson({ id: sellingBillId, ...oldDocSnap.data() });
  }

  const doctor = await getOrCreateDoctorByName(
    sellingBillData.doctorName,
    sellingBillData.doctorPhone,
    sellingBillData.doctorAddress,
    sellingBillData.doctorTaxId,
    sellingBillData.doctorDlNo
  );
  const doctorId = doctor ? doctor.id : '';

  const zeroQtyItem = (sellingBillData.items || []).find(i => !i.quantity || Number(i.quantity) <= 0);
  if (zeroQtyItem) {
    throw new Error(
      zeroQtyItem.itemName && zeroQtyItem.itemName.trim()
        ? `Quantity for "${zeroQtyItem.itemName}" must not be 0.`
        : 'Product quantity must not be 0.'
    );
  }

  const formattedItems = (sellingBillData.items || []).map(calculateSellingLineItem);
  const fixedDiscount = Number(sellingBillData.fixedDiscount) || 0;
  const summary = calculateSellingBillSummary(formattedItems, fixedDiscount);

  const sellingBill = new SellingBill({
    id: sellingBillId,
    billNo: (oldBill && oldBill.billNo) ? oldBill.billNo : (sellingBillData.billNo || ''),
    doctorId: doctorId,
    doctorName: sellingBillData.doctorName,
    doctorPhone: sellingBillData.doctorPhone || '',
    doctorAddress: sellingBillData.doctorAddress || (doctor ? doctor.address : '') || '',
    doctorTaxId: sellingBillData.doctorTaxId || (doctor ? doctor.taxId : '') || '',
    doctorDlNo: sellingBillData.doctorDlNo || (doctor ? doctor.dlNo : '') || '',
    invoiceDate: sellingBillData.invoiceDate,
    notes: sellingBillData.notes || '',
    items: formattedItems,
    summary: summary,
    isDraft: isDraft,
    stockSynced: isDraft ? false : (oldBill?.stockSynced || true)
  });

  const payload = sellingBill.toJson();
  delete payload.createdAt;

  // Case 1: Was draft, now publishing
  if (oldBill && oldBill.isDraft && !isDraft) {
    sellingBill.stockSynced = true;
    payload.stockSynced = true;
    const billNet = Math.max(0, summary.totalAmount - (summary.fixedDiscount || 0));
    const doctorAdjustments = doctorId ? [{ doctorId, purchasedDiff: billNet, paidDiff: 0 }] : [];

    await deductBillFromStock(
      sellingBill,
      (transaction, costSnapshotMap = new Map()) => {
        const snapItems = applyCostSnapshotsToItems(payload.items, costSnapshotMap, oldBill?.items || []);
        transaction.update(docRef, { ...payload, items: snapItems, updatedAt: serverTimestamp() });
      },
      doctorAdjustments
    );
  }
  // Case 2: Was published, updating changes (concurrency-safe delta application!)
  else if (oldBill && !oldBill.isDraft && oldBill.stockSynced && !isDraft) {
    sellingBill.stockSynced = true;
    payload.stockSynced = true;

    // Adjust doctor balance by the net delta
    const oldBillNet = Math.max(0, oldBill.summary.totalAmount - (oldBill.summary.fixedDiscount || 0));
    const newBillNet = Math.max(0, summary.totalAmount - (summary.fixedDiscount || 0));
    const doctorBalanceDelta = newBillNet - oldBillNet;

    const doctorAdjustments = [];
    if (oldBill.doctorId === doctorId) {
      if (doctorId && doctorBalanceDelta !== 0) {
        doctorAdjustments.push({ doctorId, purchasedDiff: doctorBalanceDelta, paidDiff: 0 });
      }
    } else {
      // Doctor was changed
      if (oldBill.doctorId) {
        doctorAdjustments.push({ doctorId: oldBill.doctorId, purchasedDiff: -oldBillNet, paidDiff: 0 });
      }
      if (doctorId) {
        doctorAdjustments.push({ doctorId, purchasedDiff: newBillNet, paidDiff: 0 });
      }
    }

    await applySellingBillDelta(
      oldBill,
      sellingBill,
      (transaction, costSnapshotMap = new Map()) => {
        const snapItems = applyCostSnapshotsToItems(payload.items, costSnapshotMap, oldBill?.items || []);
        transaction.update(docRef, { ...payload, items: snapItems, updatedAt: serverTimestamp() });
      },
      doctorAdjustments
    );
  }
  // Case 3: Was published, now reverting to draft (restore stock)
  else if (oldBill && !oldBill.isDraft && oldBill.stockSynced && isDraft) {
    payload.stockSynced = false;
    const oldBillNet = Math.max(0, oldBill.summary.totalAmount - (oldBill.summary.fixedDiscount || 0));
    const doctorAdjustments = oldBill.doctorId ? [{ doctorId: oldBill.doctorId, purchasedDiff: -oldBillNet, paidDiff: 0 }] : [];

    await addBillBackToStock(
      oldBill,
      (transaction) => {
        transaction.update(docRef, { ...payload, updatedAt: serverTimestamp() });
      },
      doctorAdjustments
    );
  }
  // Case 4: Was draft and stays draft
  else {
    payload.stockSynced = false;
    await updateDoc(docRef, { ...payload, updatedAt: serverTimestamp() });
  }

  return SellingBill.fromJson({
    id: sellingBillId,
    ...payload,
    createdAt: sellingBillData.createdAt || new Date().toISOString()
  });
}

export async function publishDraftSellingBillToFirestore(draftSellingBill) {
  const docRef = doc(db, COLLECTION_NAME, draftSellingBill.id);

  const doctor = await getOrCreateDoctorByName(
    draftSellingBill.doctorName,
    draftSellingBill.doctorPhone,
    draftSellingBill.doctorAddress,
    draftSellingBill.doctorTaxId,
    draftSellingBill.doctorDlNo
  );
  const doctorId = doctor ? doctor.id : '';

  const zeroQtyItem = (draftSellingBill.items || []).find(i => !i.quantity || Number(i.quantity) <= 0);
  if (zeroQtyItem) {
    throw new Error(
      zeroQtyItem.itemName && zeroQtyItem.itemName.trim()
        ? `Quantity for "${zeroQtyItem.itemName}" must not be 0.`
        : 'Product quantity must not be 0.'
    );
  }

  const formattedItems = (draftSellingBill.items || []).map(calculateSellingLineItem);
  const fixedDiscount = Number(draftSellingBill.summary?.fixedDiscount || draftSellingBill.fixedDiscount) || 0;
  const summary = calculateSellingBillSummary(formattedItems, fixedDiscount);

  const publishedBill = new SellingBill({
    id: draftSellingBill.id,
    billNo: draftSellingBill.billNo,
    doctorId: doctorId,
    doctorName: draftSellingBill.doctorName,
    doctorPhone: draftSellingBill.doctorPhone || '',
    doctorAddress: draftSellingBill.doctorAddress || (doctor ? doctor.address : '') || '',
    doctorTaxId: draftSellingBill.doctorTaxId || (doctor ? doctor.taxId : '') || '',
    doctorDlNo: draftSellingBill.doctorDlNo || (doctor ? doctor.dlNo : '') || '',
    invoiceDate: draftSellingBill.invoiceDate,
    notes: draftSellingBill.notes || '',
    items: formattedItems,
    summary: summary,
    isDraft: false,
    stockSynced: true
  });

  const payload = publishedBill.toJson();
  delete payload.createdAt;

  const billNet = Math.max(0, summary.totalAmount - (summary.fixedDiscount || 0));
  const doctorAdjustments = doctorId ? [{ doctorId, purchasedDiff: billNet, paidDiff: 0 }] : [];

  // Commit published status update, stock deduction, and doctor balance update together atomically
  await deductBillFromStock(
    publishedBill,
    (transaction, costSnapshotMap = new Map()) => {
      const snapItems = applyCostSnapshotsToItems(payload.items, costSnapshotMap);
      transaction.update(docRef, { ...payload, items: snapItems, updatedAt: serverTimestamp() });
    },
    doctorAdjustments
  );

  return SellingBill.fromJson({
    id: draftSellingBill.id,
    ...payload,
    createdAt: draftSellingBill.createdAt || new Date().toISOString()
  });
}

const getInvoiceDateTimestamp = (bill) => {
  if (bill.invoiceDate) {
    const t = new Date(bill.invoiceDate).getTime();
    if (!isNaN(t)) return t;
  }
  return 0;
};

const getCreatedAtTimestamp = (bill) => {
  if (bill.createdAt) {
    if (typeof bill.createdAt?.toDate === 'function') return bill.createdAt.toDate().getTime();
    if (typeof bill.createdAt === 'string') {
      const t = new Date(bill.createdAt).getTime();
      if (!isNaN(t)) return t;
    }
    if (bill.createdAt instanceof Date) return bill.createdAt.getTime();
  }
  return 0;
};

const compareBillsByInvoiceDateDesc = (a, b) => {
  const dateA = getInvoiceDateTimestamp(a);
  const dateB = getInvoiceDateTimestamp(b);
  if (dateA !== dateB) {
    return dateB - dateA;
  }
  return getCreatedAtTimestamp(b) - getCreatedAtTimestamp(a);
};

export async function fetchSellingBillsFromFirestore() {
  try {
    const q = query(collection(db, COLLECTION_NAME));
    const querySnapshot = await getDocs(q);
    const sellingBills = [];
    querySnapshot.forEach((docSnap) => {
      sellingBills.push(SellingBill.fromJson({
        id: docSnap.id,
        ...docSnap.data()
      }));
    });
    sellingBills.sort(compareBillsByInvoiceDateDesc);
    return sellingBills;
  } catch (error) {
    console.error('Error fetching selling bills:', error);
    return [];
  }
}

/**
 * Real-time listener for selling bills
 */
export function subscribeSellingBills(onUpdate) {
  const q = query(collection(db, COLLECTION_NAME));
  return onSnapshot(q, (querySnapshot) => {
    const sellingBills = [];
    querySnapshot.forEach((docSnap) => {
      sellingBills.push(SellingBill.fromJson({
        id: docSnap.id,
        ...docSnap.data()
      }));
    });
    sellingBills.sort(compareBillsByInvoiceDateDesc);
    onUpdate(sellingBills);
  }, (error) => {
    console.error('Error in selling bills realtime subscription:', error);
    onUpdate([]);
  });
}

export async function deleteSellingBillFromFirestore(sellingBillId) {
  try {
    const docRef = doc(db, COLLECTION_NAME, sellingBillId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      const data = docSnap.data();
      const oldBill = SellingBill.fromJson({ id: docSnap.id, ...data });

      if (!oldBill.isDraft && oldBill.stockSynced) {
        const oldBillNet = Math.max(0, oldBill.summary.totalAmount - (oldBill.summary.fixedDiscount || 0));
        const doctorAdjustments = oldBill.doctorId ? [{ doctorId: oldBill.doctorId, purchasedDiff: -oldBillNet, paidDiff: 0 }] : [];

        // Stock replenishment, bill deletion, and doctor balance reversal in the exact same atomic transaction
        await addBillBackToStock(
          oldBill,
          (transaction) => {
            transaction.delete(docRef);
          },
          doctorAdjustments
        );
      } else {
        await deleteDoc(docRef);
      }
    }
    return true;
  } catch (error) {
    console.error('Error deleting selling bill:', error);
    throw error;
  }
}
