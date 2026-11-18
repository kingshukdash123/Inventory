import {
  collection,
  getDocs,
  doc,
  query,
  serverTimestamp,
  onSnapshot,
  runTransaction
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { StockItem } from '../models/stockItemModel';
import {
  normalizeStockKey,
  resolveStockDocRef,
  recordStockLedgerEntry
} from './stockLedgerService';

const COLLECTION_NAME = 'stock';

/**
 * Fetch all stock items from Firestore sorted by medicine name
 */
export async function fetchStockItemsFromFirestore() {
  try {
    const q = query(collection(db, COLLECTION_NAME));
    const querySnapshot = await getDocs(q);
    const stockItems = [];
    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      stockItems.push(StockItem.fromJson({
        id: docSnap.id,
        ...data
      }));
    });
    stockItems.sort((a, b) =>
      (a.medicineName || '').localeCompare(b.medicineName || '', undefined, { sensitivity: 'base' })
    );
    return stockItems;
  } catch (error) {
    console.error('Error fetching stock items from Firestore:', error);
    return [];
  }
}

/**
 * Real-time listener for stock items
 */
export function subscribeStockItems(onUpdate) {
  const q = query(collection(db, COLLECTION_NAME));
  return onSnapshot(q, (querySnapshot) => {
    const stockItems = [];
    querySnapshot.forEach((docSnap) => {
      stockItems.push(StockItem.fromJson({
        id: docSnap.id,
        ...docSnap.data()
      }));
    });
    stockItems.sort((a, b) =>
      (a.medicineName || '').localeCompare(b.medicineName || '', undefined, { sensitivity: 'base' })
    );
    onUpdate(stockItems);
  }, (error) => {
    console.error('Error in stock items realtime subscription:', error);
    onUpdate([]);
  });
}

/**
 * Helper to group bill items by normalized composite key
 */
function groupBillItems(items = []) {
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
        quantity: qty,
        mrp: item.mrp || 0,
        nettRate: item.nettRate || item.purchaseRate || 0,
        doctorRate: item.doctorRate || 0,
        doctorDisc: item.doctorDisc || 0,
        discount: item.discount || 0,
        cgstPercent: item.cgstPercent || 0,
        sgstPercent: item.sgstPercent || 0
      });
    } else {
      const existing = grouped.get(key);
      existing.quantity += qty;
      existing.mrp = item.mrp;
      existing.nettRate = item.nettRate;
      existing.doctorRate = item.doctorRate;
      existing.doctorDisc = item.doctorDisc;
      existing.discount = item.discount;
      existing.cgstPercent = item.cgstPercent;
      existing.sgstPercent = item.sgstPercent;
    }
  }
  return grouped;
}

/**
 * Add a collection bill's items to stock concurrency-safe using Firestore runTransaction.
 * Idempotency check: if bill was already marked addedToStock, does not duplicate.
 * Accepts optional extraTxOps to bundle bill document creation/update into the exact same transaction.
 */
export async function addBillToStock(collectionBill, extraTxOps = null) {
  if (!collectionBill || !collectionBill.items || collectionBill.items.length === 0) {
    if (extraTxOps && typeof extraTxOps === 'function') {
      await runTransaction(db, async (tx) => { extraTxOps(tx); });
    }
    return;
  }

  const groupedItems = groupBillItems(collectionBill.items);
  if (groupedItems.size === 0) {
    if (extraTxOps && typeof extraTxOps === 'function') {
      await runTransaction(db, async (tx) => { extraTxOps(tx); });
    }
    return;
  }

  // Resolve target DocumentReference for each grouped item directly (no full collection scan)
  const itemRefMap = new Map();
  for (const [key, item] of groupedItems.entries()) {
    const docRef = await resolveStockDocRef(item.itemName, item.batchNo, item.expiryDate);
    itemRefMap.set(key, docRef);
  }

  const billDocRef = collectionBill.id ? doc(db, 'collection_bill', collectionBill.id) : null;

  await runTransaction(db, async (transaction) => {
    // If bill already exists and no extraTxOps is provided, verify idempotency inside the transaction
    if (billDocRef) {
      const billSnap = await transaction.get(billDocRef);
      if (billSnap.exists()) {
        const billData = billSnap.data();
        if (billData.addedToStock && !extraTxOps) {
          console.warn(`Collection bill ${collectionBill.billNo} is already marked addedToStock. Skipping to prevent duplicate stock.`);
          return;
        }
      }
    }

    // Read all target stock documents in parallel inside the transaction
    const targetDocSnapMap = new Map();
    for (const [key, docRef] of itemRefMap.entries()) {
      const snap = await transaction.get(docRef);
      targetDocSnapMap.set(key, snap);
    }

    // Execute atomic mutations for each item
    for (const [key, item] of groupedItems.entries()) {
      const docRef = itemRefMap.get(key);
      const snap = targetDocSnapMap.get(key);

      let currentReceived = 0;
      let currentAvailable = 0;
      let existingData = {};

      if (snap && snap.exists()) {
        existingData = snap.data();
        currentReceived = Number(existingData.receivedQuantity) || 0;
        currentAvailable = Number(existingData.availableQuantity) || 0;
      }

      const newReceivedQty = currentReceived + item.quantity;
      const newAvailableQty = currentAvailable + item.quantity;

      const updatedPayload = {
        medicineName: existingData.medicineName || item.itemName.trim().toUpperCase(),
        batchNo: existingData.batchNo || item.batchNo.trim().toUpperCase(),
        expiryDate: existingData.expiryDate || item.expiryDate.trim(),
        supplierName: collectionBill.supplierName || existingData.supplierName || '',
        mrp: Number(item.mrp) || existingData.mrp || 0,
        purchaseRate: Number(item.nettRate) || existingData.purchaseRate || 0,
        doctorRate: Number(item.doctorRate) || existingData.doctorRate || 0,
        doctorDisc: Number(item.doctorDisc) || existingData.doctorDisc || 0,
        discount: Number(item.discount) || existingData.discount || 0,
        cgstPercent: Number(item.cgstPercent) || existingData.cgstPercent || 0,
        sgstPercent: Number(item.sgstPercent) || existingData.sgstPercent || 0,
        receivedQuantity: newReceivedQty,
        availableQuantity: newAvailableQty,
        updatedAt: serverTimestamp(),
        lastModifiedBy: auth.currentUser?.email || 'System'
      };

      if (!snap || !snap.exists()) {
        updatedPayload.createdAt = serverTimestamp();
        transaction.set(docRef, updatedPayload);
      } else {
        transaction.update(docRef, updatedPayload);
      }

      // Record immutable ledger entry
      recordStockLedgerEntry(transaction, {
        stockDocId: docRef.id,
        medicineName: item.itemName,
        batchNo: item.batchNo,
        expiryDate: item.expiryDate,
        qtyDelta: item.quantity,
        balanceBefore: currentAvailable,
        balanceAfter: newAvailableQty,
        actionType: 'PURCHASE_ADD',
        billId: collectionBill.id || '',
        billNo: collectionBill.billNo || '',
        notes: `Supplier: ${collectionBill.supplierName || 'Unknown'}`
      });
    }

    // Execute extra operations (e.g. creating/updating the bill doc) in the exact same transaction
    if (extraTxOps && typeof extraTxOps === 'function') {
      extraTxOps(transaction);
    } else if (billDocRef) {
      // Mark bill as addedToStock inside the same transaction
      transaction.update(billDocRef, {
        addedToStock: true,
        updatedAt: serverTimestamp()
      });
    }
  });
}

/**
 * Remove a collection bill's items from stock atomically using runTransaction (used when deleting a bill or reverting to draft)
 * Accepts optional extraTxOps to bundle bill document deletion/update into the exact same transaction.
 */
export async function removeBillFromStock(collectionBill, extraTxOps = null) {
  if (!collectionBill || !collectionBill.items || collectionBill.items.length === 0) {
    if (extraTxOps && typeof extraTxOps === 'function') {
      await runTransaction(db, async (tx) => { extraTxOps(tx); });
    }
    return;
  }

  const groupedItems = groupBillItems(collectionBill.items);
  if (groupedItems.size === 0) {
    if (extraTxOps && typeof extraTxOps === 'function') {
      await runTransaction(db, async (tx) => { extraTxOps(tx); });
    }
    return;
  }

  // Resolve target DocumentReference for each grouped item directly (no full collection scan)
  const itemRefMap = new Map();
  for (const [key, item] of groupedItems.entries()) {
    const docRef = await resolveStockDocRef(item.itemName, item.batchNo, item.expiryDate);
    itemRefMap.set(key, docRef);
  }

  await runTransaction(db, async (transaction) => {
    const targetDocSnapMap = new Map();
    for (const [key, docRef] of itemRefMap.entries()) {
      const snap = await transaction.get(docRef);
      targetDocSnapMap.set(key, snap);
    }

    for (const [key, item] of groupedItems.entries()) {
      const docRef = itemRefMap.get(key);
      const snap = targetDocSnapMap.get(key);

      if (snap && snap.exists()) {
        const data = snap.data();
        const currentReceived = Number(data.receivedQuantity) || 0;
        const currentAvailable = Number(data.availableQuantity) || 0;

        const newReceivedQty = Math.max(0, currentReceived - item.quantity);
        const newAvailableQty = Math.max(0, currentAvailable - item.quantity);

        // Only delete the stock doc if both received and available are completely 0
        if (newReceivedQty <= 0 && newAvailableQty <= 0) {
          transaction.delete(docRef);
        } else {
          transaction.update(docRef, {
            receivedQuantity: newReceivedQty,
            availableQuantity: newAvailableQty,
            updatedAt: serverTimestamp(),
            lastModifiedBy: auth.currentUser?.email || 'System'
          });
        }

        recordStockLedgerEntry(transaction, {
          stockDocId: docRef.id,
          medicineName: item.itemName,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          qtyDelta: -item.quantity,
          balanceBefore: currentAvailable,
          balanceAfter: newAvailableQty,
          actionType: 'PURCHASE_DELETE',
          billId: collectionBill.id || '',
          billNo: collectionBill.billNo || '',
          notes: `Deleted Collection Bill: ${collectionBill.billNo || ''}`
        });
      }
    }

    if (extraTxOps && typeof extraTxOps === 'function') {
      extraTxOps(transaction);
    }
  });
}

/**
 * Apply the exact net difference (delta) when updating a collection bill.
 * CRITICAL FIX: Never deletes the stock document or erases existing sales!
 * If an item was unchanged, delta is 0 and stock is completely untouched.
 */
export async function applyCollectionBillDelta(oldBill, newBill, extraTxOps = null) {
  const oldGrouped = groupBillItems(oldBill?.items || []);
  const newGrouped = groupBillItems(newBill?.items || []);

  // Collect all unique item keys across old and new bill
  const allKeys = new Set([...oldGrouped.keys(), ...newGrouped.keys()]);

  // Compute quantity delta for each unique key: delta = newQty - oldQty
  const deltaMap = new Map();
  for (const key of allKeys) {
    const oldItem = oldGrouped.get(key);
    const newItem = newGrouped.get(key);

    const oldQty = oldItem ? oldItem.quantity : 0;
    const newQty = newItem ? newItem.quantity : 0;
    const delta = newQty - oldQty;

    const baseItem = newItem || oldItem;
    deltaMap.set(key, {
      ...baseItem,
      delta,
      oldQty,
      newQty
    });
  }

  // Resolve target DocumentReference for each grouped item directly (no full collection scan)
  const itemRefMap = new Map();
  for (const [key, item] of deltaMap.entries()) {
    const docRef = await resolveStockDocRef(item.itemName, item.batchNo, item.expiryDate);
    itemRefMap.set(key, docRef);
  }

  await runTransaction(db, async (transaction) => {
    // Read all target stock documents in transaction
    const targetDocSnapMap = new Map();
    for (const [key, docRef] of itemRefMap.entries()) {
      const snap = await transaction.get(docRef);
      targetDocSnapMap.set(key, snap);
    }

    for (const [key, itemInfo] of deltaMap.entries()) {
      const { delta, itemName, batchNo, expiryDate, mrp, nettRate, doctorRate, doctorDisc, discount, cgstPercent, sgstPercent } = itemInfo;
      const docRef = itemRefMap.get(key);
      const snap = targetDocSnapMap.get(key);

      let currentReceived = 0;
      let currentAvailable = 0;
      let existingData = {};

      if (snap && snap.exists()) {
        existingData = snap.data();
        currentReceived = Number(existingData.receivedQuantity) || 0;
        currentAvailable = Number(existingData.availableQuantity) || 0;
      }

      // If delta === 0, stock quantities do NOT change (prevents sales erasure!)
      // But we still update prices or metadata if provided
      const newReceivedQty = Math.max(0, currentReceived + delta);
      const newAvailableQty = Math.max(0, currentAvailable + delta);

      if (snap && snap.exists()) {
        // If received and available both reach 0 because items were removed, delete
        if (newReceivedQty <= 0 && newAvailableQty <= 0 && itemInfo.newQty === 0) {
          transaction.delete(docRef);
        } else {
          transaction.update(docRef, {
            receivedQuantity: newReceivedQty,
            availableQuantity: newAvailableQty,
            mrp: Number(mrp) || existingData.mrp || 0,
            purchaseRate: Number(nettRate) || existingData.purchaseRate || 0,
            doctorRate: Number(doctorRate) || existingData.doctorRate || 0,
            doctorDisc: Number(doctorDisc) || existingData.doctorDisc || 0,
            discount: Number(discount) || existingData.discount || 0,
            cgstPercent: Number(cgstPercent) || existingData.cgstPercent || 0,
            sgstPercent: Number(sgstPercent) || existingData.sgstPercent || 0,
            supplierName: newBill.supplierName || existingData.supplierName || '',
            updatedAt: serverTimestamp(),
            lastModifiedBy: auth.currentUser?.email || 'System'
          });
        }
      } else if (itemInfo.newQty > 0) {
        // New item added in updated bill
        transaction.set(docRef, {
          medicineName: itemName.trim().toUpperCase(),
          batchNo: batchNo.trim().toUpperCase(),
          expiryDate: expiryDate.trim(),
          supplierName: newBill.supplierName || '',
          mrp: Number(mrp) || 0,
          purchaseRate: Number(nettRate) || 0,
          doctorRate: Number(doctorRate) || 0,
          doctorDisc: Number(doctorDisc) || 0,
          discount: Number(discount) || 0,
          cgstPercent: Number(cgstPercent) || 0,
          sgstPercent: Number(sgstPercent) || 0,
          receivedQuantity: itemInfo.newQty,
          availableQuantity: itemInfo.newQty,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastModifiedBy: auth.currentUser?.email || 'System'
        });
      }

      // Record audit ledger if delta was applied
      if (delta !== 0) {
        recordStockLedgerEntry(transaction, {
          stockDocId: docRef.id,
          medicineName: itemName,
          batchNo: batchNo,
          expiryDate: expiryDate,
          qtyDelta: delta,
          balanceBefore: currentAvailable,
          balanceAfter: newAvailableQty,
          actionType: 'PURCHASE_EDIT',
          billId: newBill.id || oldBill.id || '',
          billNo: newBill.billNo || oldBill.billNo || '',
          notes: `Collection Bill Edit (delta: ${delta > 0 ? '+' + delta : delta})`
        });
      }
    }

    // Execute any additional operations (like updating the collection bill doc) within the same transaction
    if (extraTxOps && typeof extraTxOps === 'function') {
      extraTxOps(transaction);
    }
  });
}

/**
 * Delete a specific medicine stock batch document permanently from Firestore.
 * Concurrency-safe atomic transaction that records an immutable stock ledger entry.
 */
export async function deleteStockBatchFromFirestore(stockDocId, reason = '') {
  if (!stockDocId) {
    throw new Error('Stock Document ID is required to delete a batch.');
  }

  const stockDocRef = doc(db, COLLECTION_NAME, stockDocId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(stockDocRef);
    if (!snap.exists()) {
      throw new Error('Stock batch document not found or already deleted.');
    }

    const data = snap.data();
    const availableQty = Number(data.availableQuantity) || 0;

    // Record immutable ledger entry before deletion
    recordStockLedgerEntry(transaction, {
      stockDocId: stockDocId,
      medicineName: data.medicineName || '',
      batchNo: data.batchNo || '',
      expiryDate: data.expiryDate || '',
      qtyDelta: -availableQty,
      balanceBefore: availableQty,
      balanceAfter: 0,
      actionType: 'BATCH_DELETE',
      notes: reason ? `Batch manually deleted: ${reason}` : 'Batch manually deleted from stock'
    });

    transaction.delete(stockDocRef);
  });

  return true;
}
