/**
 * Pure analytics & profit calculation engine.
 * Zero Firebase / React imports so it is deterministic, fast, and directly testable in Node.
 *
 * Strictly excludes draft bills (isDraft === true) from every metric.
 */

import {
  getPeriodInfo,
  getFyMonthSlots,
  matchesPeriod,
  isBeforePeriodStart,
  getPreviousPeriodFilter,
  computeDelta,
} from './fiscalYear.js';

export function normText(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

/**
 * Collect all unique pharmaceutical supplier company names across published collection bills and stock.
 */
export function getAvailableSuppliers({ collectionBills = [], stockItems = [] } = {}) {
  const set = new Set();
  for (const bill of collectionBills) {
    if (!bill || bill.isDraft) continue;
    const s = normText(bill.supplierName);
    if (s && s !== 'UNKNOWN SUPPLIER') set.add(s);
  }
  for (const item of stockItems) {
    if (!item) continue;
    const s = normText(item.supplierName);
    if (s && s !== 'UNKNOWN SUPPLIER') set.add(s);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/**
 * Parse expiry date string (MM/YY, MM/YYYY, YYYY-MM-DD, DD/MM/YYYY) into numeric YYYYMM.
 * Returns 0 if invalid or missing.
 */
export function parseExpiryYm(expiryStr) {
  if (!expiryStr || typeof expiryStr !== 'string') return 0;
  const str = expiryStr.trim();
  if (!str || str.toUpperCase() === 'N/A' || str === '-') return 0;

  const mmyy = str.match(/^(\d{1,2})[/-](\d{2}|\d{4})$/);
  if (mmyy) {
    const month = parseInt(mmyy[1], 10);
    let year = parseInt(mmyy[2], 10);
    if (year < 100) year += year < 70 ? 2000 : 1900;
    if (month >= 1 && month <= 12) return year * 100 + month;
  }

  const ymd = str.match(/^(\d{4})[/-](\d{1,2})/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10);
    if (month >= 1 && month <= 12) return year * 100 + month;
  }

  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const month = parseInt(dmy[2], 10);
    const year = parseInt(dmy[3], 10);
    if (month >= 1 && month <= 12) return year * 100 + month;
  }

  return 0;
}

function getExpiryEndDate(expiryStr) {
  const ym = parseExpiryYm(expiryStr);
  if (!ym) return null;
  const year = Math.floor(ym / 100);
  const month = ym % 100;
  return new Date(year, month, 0, 23, 59, 59, 999);
}

export function isValidTaxId(val) {
  if (!val) return false;
  const str = String(val).trim().toUpperCase();
  return str !== '' && str !== 'N/A' && str !== 'NA' && str !== 'NONE' && str !== '-' && str !== 'NULL' && str !== 'UNDEFINED';
}

function makeBatchKey(medName, batchNo, expiryDate) {
  return `${normText(medName)}__${normText(batchNo)}__${parseExpiryYm(expiryDate) || normText(expiryDate)}`;
}

function makeMedBatchKey(medName, batchNo) {
  return `${normText(medName)}__${normText(batchNo)}`;
}

/**
 * Derive exact collection line metrics (handles legacy records cleanly).
 */
export function getCollectionLineMetrics(item) {
  const qty = Number(item?.quantity) || 0;
  const mrp = Number(item?.mrp) || 0;
  const doctorDisc = Number(item?.doctorDisc) || 0;
  const doctorRate = Number(item?.doctorRate) || (mrp * (100 - doctorDisc) / 100);
  const discount = Number(item?.discount) || 0;

  const cgstPercent = Number(item?.cgstPercent) || 0;
  const sgstPercent = Number(item?.sgstPercent) || 0;
  const gstRate = Number((cgstPercent + sgstPercent).toFixed(2));

  let unitTaxable = Number(item?.taxableBase) || 0;
  let unitCgst = Number(item?.cgstAmount) || 0;
  let unitSgst = Number(item?.sgstAmount) || 0;
  let unitNett = Number(item?.nettRate) || 0;

  const storedLineCgst = Number(item?.totalCgst) || 0;
  const storedLineSgst = Number(item?.totalSgst) || 0;
  const storedAmount = Number(item?.amount) || 0;

  if (unitTaxable <= 0 && doctorRate > 0) {
    unitTaxable = Math.max(0, doctorRate * (1 - discount / 100));
  }
  if (unitCgst <= 0 && unitTaxable > 0) {
    unitCgst = unitTaxable * (cgstPercent / 100);
  }
  if (unitSgst <= 0 && unitTaxable > 0) {
    unitSgst = unitTaxable * (sgstPercent / 100);
  }
  if (unitNett <= 0 && unitTaxable > 0) {
    unitNett = unitTaxable + unitCgst + unitSgst;
  }

  const lineCgst = storedLineCgst > 0 ? storedLineCgst : qty * unitCgst;
  const lineSgst = storedLineSgst > 0 ? storedLineSgst : qty * unitSgst;
  let lineTaxable = qty * unitTaxable;
  const lineAmount = storedAmount > 0 ? storedAmount : (lineTaxable + lineCgst + lineSgst);

  if (lineTaxable <= 0 && lineAmount > 0) {
    lineTaxable = Math.max(0, lineAmount - lineCgst - lineSgst);
    if (qty > 0) unitTaxable = lineTaxable / qty;
  }
  if (unitNett <= 0 && qty > 0 && lineAmount > 0) {
    unitNett = lineAmount / qty;
  }

  // Effective discount off MRP to purchase taxable base
  const effDiscountPct = mrp > 0 && unitTaxable > 0
    ? ((mrp - unitTaxable) / mrp) * 100
    : null;

  return {
    medName: normText(item?.itemName) || 'UNNAMED MEDICINE',
    displayName: (item?.itemName || '').trim() || 'Unnamed Medicine',
    batchNo: normText(item?.batchNo),
    expiryDate: (item?.expiryDate || '').trim(),
    qty,
    mrp,
    doctorDisc,
    doctorRate,
    discount,
    cgstPercent,
    sgstPercent,
    gstRate,
    unitTaxable,
    unitCgst,
    unitSgst,
    unitNett,
    lineTaxable,
    lineCgst,
    lineSgst,
    lineAmount,
    effDiscountPct,
  };
}

/**
 * Derive exact collection bill totals (computes taxable value from lines since CollectionBillSummary lacks totalTaxable).
 */
export function getCollectionBillMetrics(bill) {
  const items = Array.isArray(bill?.items) ? bill.items : [];
  let totalItems = 0;
  let totalQty = 0;
  let totalTaxable = 0;
  let totalDoctorRate = 0;
  let totalDiscount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let lineGrandTotal = 0;

  const lines = items.map((raw) => {
    const lm = getCollectionLineMetrics(raw);
    totalItems += 1;
    totalQty += lm.qty;
    totalTaxable += lm.lineTaxable;
    totalDoctorRate += Number(raw?.totalDoctorRate) || (lm.qty * lm.doctorRate);
    totalDiscount += Number(raw?.totalDiscount) || (lm.qty * lm.doctorRate * (lm.discount / 100));
    totalCgst += lm.lineCgst;
    totalSgst += lm.lineSgst;
    lineGrandTotal += lm.lineAmount;
    return lm;
  });

  const summary = bill?.summary || {};
  const grandTotal = Number(summary.grandTotal) || lineGrandTotal;
  const cgst = Number(summary.totalCgst) || totalCgst;
  const sgst = Number(summary.totalSgst) || totalSgst;
  const taxable = totalTaxable > 0 ? totalTaxable : Math.max(0, grandTotal - cgst - sgst);

  return {
    totalItems: totalItems || Number(summary.totalItems) || 0,
    totalQty: totalQty || Number(summary.totalQuantity) || 0,
    totalTaxable: taxable,
    totalDoctorRate: Number(summary.totalDoctorRate) || totalDoctorRate,
    totalDiscount: Number(summary.totalDiscount) || totalDiscount,
    totalCgst: cgst,
    totalSgst: sgst,
    totalGst: cgst + sgst,
    grandTotal,
    lines,
  };
}

/**
 * Helper to create weighted cost accumulator.
 */
function addCostSample(map, key, qty, taxableUnit, nettUnit, supplierName, mrp, gstRate, billNo = '', invoiceDate = '') {
  if (!key || !(taxableUnit > 0 || nettUnit > 0)) return;
  const weight = qty > 0 ? qty : 1;
  const existing = map.get(key);
  if (!existing) {
    map.set(key, {
      totalWeight: weight,
      sumTaxable: weight * taxableUnit,
      sumNett: weight * nettUnit,
      sumMrp: mrp > 0 ? weight * mrp : 0,
      mrpWeight: mrp > 0 ? weight : 0,
      gstRate,
      suppliers: supplierName ? new Set([supplierName]) : new Set(),
      primarySupplier: supplierName || 'Unknown',
      purchaseBillNos: billNo ? new Set([billNo]) : new Set(),
      purchaseDates: invoiceDate ? new Set([invoiceDate]) : new Set(),
    });
  } else {
    existing.totalWeight += weight;
    existing.sumTaxable += weight * taxableUnit;
    existing.sumNett += weight * nettUnit;
    if (mrp > 0) {
      existing.sumMrp += weight * mrp;
      existing.mrpWeight += weight;
    }
    if (supplierName) {
      existing.suppliers.add(supplierName);
      existing.primarySupplier = supplierName;
    }
    if (billNo) existing.purchaseBillNos.add(billNo);
    if (invoiceDate) existing.purchaseDates.add(invoiceDate);
  }
}

function finalizeCostEntry(entry, source) {
  const taxableBase = entry.totalWeight > 0 ? entry.sumTaxable / entry.totalWeight : 0;
  const nettRate = entry.totalWeight > 0 ? entry.sumNett / entry.totalWeight : 0;
  const avgMrp = entry.mrpWeight > 0 ? entry.sumMrp / entry.mrpWeight : 0;
  const effDiscountPct = avgMrp > 0 && taxableBase > 0 ? ((avgMrp - taxableBase) / avgMrp) * 100 : null;
  return {
    taxableBase,
    nettRate,
    source,
    supplierName: entry.primarySupplier || 'Unknown',
    suppliers: Array.from(entry.suppliers || []),
    effDiscountPct,
    purchaseBillNos: Array.from(entry.purchaseBillNos || []),
    purchaseDates: Array.from(entry.purchaseDates || []).sort(),
  };
}

/**
 * Build purchase cost lookup maps from ALL published collection bills + current stock items.
 * Priority: SNAPSHOT (on selling line) -> EXACT_BATCH (collection) -> EXACT_BATCH (stock) -> MED_AVG (collection) -> MED_AVG (stock) -> UNMATCHED.
 */
export function buildPurchaseCostMap(collectionBills = [], stockItems = []) {
  const cbExact = new Map();
  const cbMedBatch = new Map();
  const cbMed = new Map();

  for (const bill of collectionBills) {
    if (!bill || bill.isDraft) continue;
    const supplierName = normText(bill.supplierName) || 'UNKNOWN SUPPLIER';
    const items = Array.isArray(bill.items) ? bill.items : [];
    for (const raw of items) {
      const lm = getCollectionLineMetrics(raw);
      if (!lm.medName) continue;
      const bKey = makeBatchKey(lm.medName, lm.batchNo, lm.expiryDate);
      const mbKey = lm.batchNo ? makeMedBatchKey(lm.medName, lm.batchNo) : null;

      addCostSample(cbExact, bKey, lm.qty, lm.unitTaxable, lm.unitNett, supplierName, lm.mrp, lm.gstRate, bill.billNo || '', bill.invoiceDate || '');
      if (mbKey) {
        addCostSample(cbMedBatch, mbKey, lm.qty, lm.unitTaxable, lm.unitNett, supplierName, lm.mrp, lm.gstRate, bill.billNo || '', bill.invoiceDate || '');
      }
      addCostSample(cbMed, lm.medName, lm.qty, lm.unitTaxable, lm.unitNett, supplierName, lm.mrp, lm.gstRate, bill.billNo || '', bill.invoiceDate || '');
    }
  }

  const stkExact = new Map();
  const stkMedBatch = new Map();
  const stkMed = new Map();

  for (const stk of stockItems) {
    if (!stk) continue;
    const medName = normText(stk.medicineName);
    if (!medName) continue;
    const batchNo = normText(stk.batchNo);
    const expiryDate = (stk.expiryDate || '').trim();
    const supplierName = normText(stk.supplierName) || 'UNKNOWN SUPPLIER';
    const mrp = Number(stk.mrp) || 0;
    const nettRate = Number(stk.purchaseRate) || 0;
    const cgst = Number(stk.cgstPercent) || 0;
    const sgst = Number(stk.sgstPercent) || 0;
    const gstRate = Number((cgst + sgst).toFixed(2));
    const taxableBase = nettRate > 0 ? nettRate / (1 + gstRate / 100) : 0;
    const weight = Math.max(Number(stk.receivedQuantity) || 0, Number(stk.availableQuantity) || 0, 1);

    const bKey = makeBatchKey(medName, batchNo, expiryDate);
    const mbKey = batchNo ? makeMedBatchKey(medName, batchNo) : null;

    addCostSample(stkExact, bKey, weight, taxableBase, nettRate, supplierName, mrp, gstRate);
    if (mbKey) {
      addCostSample(stkMedBatch, mbKey, weight, taxableBase, nettRate, supplierName, mrp, gstRate);
    }
    addCostSample(stkMed, medName, weight, taxableBase, nettRate, supplierName, mrp, gstRate);
  }

  return { cbExact, cbMedBatch, cbMed, stkExact, stkMedBatch, stkMed };
}

/**
 * Resolve unit cost (taxableBase & nettRate) for a SellingBillItem using strict zero-cost safeguard.
 */
export function resolveItemCost(item, costMap) {
  // 1. Explicit cost snapshot stored on the selling bill item (new bills)
  const snapTaxable = Number(item?.costTaxableBase);
  const snapNett = Number(item?.costNettRate);
  if (
    item?.costSource === 'SNAPSHOT' &&
    ((Number.isFinite(snapTaxable) && snapTaxable > 0) || (Number.isFinite(snapNett) && snapNett > 0))
  ) {
    const cgst = Number(item?.cgstPercent) || 0;
    const sgst = Number(item?.sgstPercent) || 0;
    const gstFactor = 1 + (cgst + sgst) / 100;
    const resolvedTaxable = snapTaxable > 0 ? snapTaxable : snapNett / gstFactor;
    const resolvedNett = snapNett > 0 ? snapNett : snapTaxable * gstFactor;
    const mrp = Number(item?.mrp) || 0;
    return {
      taxableBase: resolvedTaxable,
      nettRate: resolvedNett,
      source: 'SNAPSHOT',
      supplierName: normText(item?.supplierName) || 'UNKNOWN SUPPLIER',
      suppliers: item?.supplierName ? [normText(item.supplierName)] : [],
      effDiscountPct: mrp > 0 ? ((mrp - resolvedTaxable) / mrp) * 100 : null,
      purchaseBillNos: [],
      purchaseDates: [],
    };
  }

  const medName = normText(item?.itemName);
  const batchNo = normText(item?.batchNo);
  const expiryDate = (item?.expiryDate || '').trim();
  const bKey = makeBatchKey(medName, batchNo, expiryDate);
  const mbKey = batchNo ? makeMedBatchKey(medName, batchNo) : null;

  // 2. Exact batch from collection bills
  if (costMap.cbExact.has(bKey)) return finalizeCostEntry(costMap.cbExact.get(bKey), 'EXACT_BATCH');
  if (mbKey && costMap.cbMedBatch.has(mbKey)) return finalizeCostEntry(costMap.cbMedBatch.get(mbKey), 'EXACT_BATCH');

  // 3. Exact batch from live stock
  if (costMap.stkExact.has(bKey)) return finalizeCostEntry(costMap.stkExact.get(bKey), 'EXACT_BATCH');
  if (mbKey && costMap.stkMedBatch.has(mbKey)) return finalizeCostEntry(costMap.stkMedBatch.get(mbKey), 'EXACT_BATCH');

  // 4. Medicine weighted average from collection bills
  if (costMap.cbMed.has(medName)) return finalizeCostEntry(costMap.cbMed.get(medName), 'MED_AVG');

  // 5. Medicine weighted average from live stock
  if (costMap.stkMed.has(medName)) return finalizeCostEntry(costMap.stkMed.get(medName), 'MED_AVG');

  // 6. Unmatched — NEVER fake 0 cost!
  return {
    taxableBase: null,
    nettRate: null,
    source: 'UNMATCHED',
    supplierName: 'UNKNOWN SUPPLIER',
    suppliers: [],
    effDiscountPct: null,
    purchaseBillNos: [],
    purchaseDates: [],
  };
}

/**
 * Resolve supplier info for a batch (also used by stock snapshot).
 */
function buildDoctorLookup(doctors = []) {
  const byId = new Map();
  const byName = new Map();
  for (const d of doctors) {
    if (!d) continue;
    if (d.id) byId.set(d.id, d);
    const nName = normText(d.name);
    if (nName && !byName.has(nName)) byName.set(nName, d);
  }
  return { byId, byName };
}

function resolveDoctorIdentity(record, doctorLookup) {
  const directId = (record?.doctorId || '').trim();
  const rawName = (record?.doctorName || '').trim();
  const nName = normText(rawName);

  if (directId && doctorLookup.byId.has(directId)) {
    const doc = doctorLookup.byId.get(directId);
    return {
      key: doc.id,
      doctorId: doc.id,
      name: normText(doc.name) || nName || 'UNKNOWN DOCTOR',
      doctorObj: doc,
    };
  }

  if (nName && doctorLookup.byName.has(nName)) {
    const doc = doctorLookup.byName.get(nName);
    return {
      key: doc.id,
      doctorId: doc.id,
      name: normText(doc.name) || nName,
      doctorObj: doc,
    };
  }

  if (directId) {
    return {
      key: directId,
      doctorId: directId,
      name: nName || 'UNKNOWN DOCTOR',
      doctorObj: null,
    };
  }

  return {
    key: `NAME::${nName || 'UNKNOWN DOCTOR'}`,
    doctorId: '',
    name: nName || 'UNKNOWN DOCTOR',
    doctorObj: null,
  };
}

/**
 * Compute detailed selling bill metrics + line-level profit.
 */
function evaluateSellingBill(bill, costMap, profitBasis, targetSupplier = null) {
  const items = Array.isArray(bill?.items) ? bill.items : [];
  let sumLineTaxable = 0;
  let sumLineCgst = 0;
  let sumLineSgst = 0;
  let sumLineAmount = 0;
  let sumQty = 0;

  const rawLines = items.map((raw) => {
    const qty = Number(raw?.quantity) || 0;
    const mrp = Number(raw?.mrp) || 0;
    const discount = Number(raw?.discount) || 0;
    const rate = Number(raw?.rate) || (mrp * (100 - discount) / 100);
    const cgstPercent = Number(raw?.cgstPercent) || 0;
    const sgstPercent = Number(raw?.sgstPercent) || 0;
    const gstRate = Number((cgstPercent + sgstPercent).toFixed(2));
    const unitCgst = Number(raw?.cgstAmount) || (rate * (cgstPercent / 100));
    const unitSgst = Number(raw?.sgstAmount) || (rate * (sgstPercent / 100));
    const nettRate = Number(raw?.nettRate) || (rate + unitCgst + unitSgst);

    const lineTaxable = qty * rate;
    const lineCgst = qty * unitCgst;
    const lineSgst = qty * unitSgst;
    const lineAmount = Number(raw?.amount) || (qty * nettRate);

    sumLineTaxable += lineTaxable;
    sumLineCgst += lineCgst;
    sumLineSgst += lineSgst;
    sumLineAmount += lineAmount;
    sumQty += qty;

    return {
      raw,
      medName: normText(raw?.itemName) || 'UNNAMED MEDICINE',
      displayName: (raw?.itemName || '').trim() || 'Unnamed Medicine',
      batchNo: normText(raw?.batchNo),
      expiryDate: (raw?.expiryDate || '').trim(),
      qty,
      mrp,
      discount,
      rate,
      cgstPercent,
      sgstPercent,
      gstRate,
      nettRate,
      lineTaxable,
      lineCgst,
      lineSgst,
      lineAmount,
    };
  });

  const summary = bill?.summary || {};
  const grossAmount = Number(summary.totalAmount) || sumLineAmount;
  const fixedDiscount = Math.max(0, Number(summary.fixedDiscount ?? bill?.fixedDiscount) || 0);
  const grandTotal = Math.max(0, grossAmount - fixedDiscount);
  const outputCgst = Number(summary.totalCgst) || sumLineCgst;
  const outputSgst = Number(summary.totalSgst) || sumLineSgst;
  const outputGst = Number(summary.totalGst) || (outputCgst + outputSgst);
  const outputTaxable = Number(summary.totalTaxable) || sumLineTaxable;

  // Effective GST factor converts post-GST fixedDiscount to ex-GST revenue reduction cleanly
  const gstRatio = outputTaxable > 0 && grossAmount > 0 ? grossAmount / outputTaxable : 1;
  const fixedDiscountExGst = fixedDiscount / (gstRatio || 1);

  const isExGst = profitBasis === 'ex_gst';
  let matchedRevenue = 0;
  let unmatchedRevenue = 0;
  let totalCost = 0;
  let grossProfitBeforeFixed = 0;
  let allocatedFixedDiscMatched = 0;
  let netProfit = 0;
  let hasUnmatched = false;
  let snapshotLines = 0;
  let exactLines = 0;
  let avgLines = 0;
  let unmatchedLines = 0;

  const lines = rawLines.map((rl) => {
    const costInfo = resolveItemCost(rl.raw, costMap);
    const share = sumLineAmount > 0 ? rl.lineAmount / sumLineAmount : 0;
    const allocatedFixedIncl = Math.min(rl.lineAmount, fixedDiscount * share);
    const allocatedFixedEx = Math.min(rl.lineTaxable, fixedDiscountExGst * share);

    const revBeforeFixed = isExGst ? rl.lineTaxable : rl.lineAmount;
    const allocatedFixed = isExGst ? allocatedFixedEx : allocatedFixedIncl;
    const lineNetRevenue = Math.max(0, revBeforeFixed - allocatedFixed);
    const unitCost = isExGst ? costInfo.taxableBase : costInfo.nettRate;
    const matched = costInfo.source !== 'UNMATCHED' && unitCost !== null && unitCost > 0;

    if (costInfo.source === 'SNAPSHOT') snapshotLines += 1;
    else if (costInfo.source === 'EXACT_BATCH') exactLines += 1;
    else if (costInfo.source === 'MED_AVG') avgLines += 1;
    else unmatchedLines += 1;

    let lineCost = null;
    let lineGrossProfitBeforeFixed = null;
    let lineNetProfit = null;
    let lineMarginPct = null;

    if (matched) {
      lineCost = rl.qty * unitCost;
      lineGrossProfitBeforeFixed = revBeforeFixed - lineCost;
      lineNetProfit = lineNetRevenue - lineCost;
      lineMarginPct = lineNetRevenue > 0 ? (lineNetProfit / lineNetRevenue) * 100 : null;

      matchedRevenue += lineNetRevenue;
      totalCost += lineCost;
      grossProfitBeforeFixed += lineGrossProfitBeforeFixed;
      allocatedFixedDiscMatched += allocatedFixed;
      netProfit += lineNetProfit;
    } else {
      hasUnmatched = true;
      unmatchedRevenue += lineNetRevenue;
    }

    const marginSpread = costInfo.effDiscountPct !== null && rl.mrp > 0
      ? costInfo.effDiscountPct - rl.discount
      : null;

    return {
      ...rl,
      costSource: costInfo.source,
      supplierName: costInfo.supplierName,
      purchaseBillNos: costInfo.purchaseBillNos || [],
      purchaseDates: costInfo.purchaseDates || [],
      unitCost,
      supplierEffDisc: costInfo.effDiscountPct,
      marginSpread,
      revBeforeFixed,
      allocatedFixed,
      allocatedFixedIncl,
      allocatedFixedEx,
      lineNetRevenue,
      lineNetSalesInclGst: Math.max(0, rl.lineAmount - allocatedFixedIncl),
      matched,
      lineCost,
      lineGrossProfitBeforeFixed,
      lineNetProfit,
      lineMarginPct,
    };
  });

  // Optional supplier-company line-item filter (recomputes bill contribution cleanly)
  const scopedLines = targetSupplier
    ? lines.filter((ln) => normText(ln.supplierName) === targetSupplier)
    : lines;

  if (targetSupplier) {
    if (scopedLines.length === 0) {
      return {
        billNo: bill?.billNo || '',
        invoiceDate: bill?.invoiceDate || '',
        doctorTaxId: bill?.doctorTaxId || '',
        itemCount: 0,
        totalQty: 0,
        grossAmount: 0,
        fixedDiscount: 0,
        fixedDiscountExGst: 0,
        billFixedDiscBasis: 0,
        grandTotal: 0,
        outputTaxable: 0,
        outputCgst: 0,
        outputSgst: 0,
        outputGst: 0,
        billBasisRevenue: 0,
        matchedRevenue: 0,
        unmatchedRevenue: 0,
        totalCost: 0,
        grossProfitBeforeFixed: 0,
        allocatedFixedDiscMatched: 0,
        netProfit: 0,
        billMarginPct: null,
        hasUnmatched: false,
        billCostSource: 'UNMATCHED',
        fixedDiscWipeout: false,
        lines: [],
      };
    }

    let sQty = 0;
    let sGross = 0;
    let sFixedIncl = 0;
    let sFixedEx = 0;
    let sTaxable = 0;
    let sCgst = 0;
    let sSgst = 0;
    let sMatchedRev = 0;
    let sUnmatchedRev = 0;
    let sCost = 0;
    let sGrossProfitBefore = 0;
    let sAllocFixedMatched = 0;
    let sNetProfit = 0;
    let sSnap = 0;
    let sExact = 0;
    let sAvg = 0;
    let sUnm = 0;

    for (const ln of scopedLines) {
      sQty += ln.qty;
      sGross += ln.lineAmount;
      sFixedIncl += ln.allocatedFixedIncl;
      sFixedEx += ln.allocatedFixedEx;
      sTaxable += ln.lineTaxable;
      sCgst += ln.lineCgst;
      sSgst += ln.lineSgst;
      if (ln.costSource === 'SNAPSHOT') sSnap += 1;
      else if (ln.costSource === 'EXACT_BATCH') sExact += 1;
      else if (ln.costSource === 'MED_AVG') sAvg += 1;
      else sUnm += 1;

      if (ln.matched) {
        sMatchedRev += ln.lineNetRevenue;
        sCost += ln.lineCost;
        sGrossProfitBefore += ln.lineGrossProfitBeforeFixed;
        sAllocFixedMatched += ln.allocatedFixed;
        sNetProfit += ln.lineNetProfit;
      } else {
        sUnmatchedRev += ln.lineNetRevenue;
      }
    }

    const sGrand = Math.max(0, sGross - sFixedIncl);
    const sBasisRev = isExGst ? Math.max(0, sTaxable - sFixedEx) : sGrand;
    const sFixedBasis = isExGst ? sFixedEx : sFixedIncl;
    const sMarginPct = sMatchedRev > 0 ? (sNetProfit / sMatchedRev) * 100 : null;
    const sWipeout = sGrossProfitBefore > 0 && sAllocFixedMatched > sGrossProfitBefore * 0.5;
    let sCostSrc = 'UNMATCHED';
    if (sUnm === 0) {
      if (sSnap === scopedLines.length) sCostSrc = 'SNAPSHOT';
      else if (sAvg === 0) sCostSrc = 'EXACT_BATCH';
      else sCostSrc = 'MIXED';
    } else if (sSnap + sExact + sAvg > 0) {
      sCostSrc = 'PARTIAL';
    }

    return {
      billNo: bill?.billNo || '',
      invoiceDate: bill?.invoiceDate || '',
      doctorTaxId: bill?.doctorTaxId || '',
      itemCount: scopedLines.length,
      totalQty: sQty,
      grossAmount: sGross,
      fixedDiscount: sFixedIncl,
      fixedDiscountExGst: sFixedEx,
      billFixedDiscBasis: sFixedBasis,
      grandTotal: sGrand,
      outputTaxable: sTaxable,
      outputCgst: sCgst,
      outputSgst: sSgst,
      outputGst: sCgst + sSgst,
      billBasisRevenue: sBasisRev,
      matchedRevenue: sMatchedRev,
      unmatchedRevenue: sUnmatchedRev,
      totalCost: sCost,
      grossProfitBeforeFixed: sGrossProfitBefore,
      allocatedFixedDiscMatched: sAllocFixedMatched,
      netProfit: sNetProfit,
      billMarginPct: sMarginPct,
      hasUnmatched: sUnm > 0,
      billCostSource: sCostSrc,
      fixedDiscWipeout: sWipeout,
      lines: scopedLines,
    };
  }

  // Dominant bill-level cost source badge
  let billCostSource = 'UNMATCHED';
  if (unmatchedLines === 0 && rawLines.length > 0) {
    if (snapshotLines === rawLines.length) billCostSource = 'SNAPSHOT';
    else if (avgLines === 0) billCostSource = 'EXACT_BATCH';
    else billCostSource = 'MIXED';
  } else if (snapshotLines + exactLines + avgLines > 0) {
    billCostSource = 'PARTIAL';
  }

  const billBasisRevenue = isExGst
    ? Math.max(0, outputTaxable - fixedDiscountExGst)
    : grandTotal;
  const billFixedDiscBasis = isExGst ? fixedDiscountExGst : fixedDiscount;
  const billMarginPct = matchedRevenue > 0 ? (netProfit / matchedRevenue) * 100 : null;
  const fixedDiscWipeout = grossProfitBeforeFixed > 0 && allocatedFixedDiscMatched > grossProfitBeforeFixed * 0.5;

  return {
    billNo: bill?.billNo || '',
    invoiceDate: bill?.invoiceDate || '',
    doctorTaxId: bill?.doctorTaxId || '',
    itemCount: rawLines.length || Number(summary.totalItems) || 0,
    totalQty: sumQty || Number(summary.totalQuantity) || 0,
    grossAmount,
    fixedDiscount,
    fixedDiscountExGst,
    billFixedDiscBasis,
    grandTotal,
    outputTaxable,
    outputCgst,
    outputSgst,
    outputGst,
    billBasisRevenue,
    matchedRevenue,
    unmatchedRevenue,
    totalCost,
    grossProfitBeforeFixed,
    allocatedFixedDiscMatched,
    netProfit,
    billMarginPct,
    hasUnmatched,
    billCostSource,
    fixedDiscWipeout,
    lines,
  };
}

function createEmptyMonthSlot(meta) {
  return {
    ...meta,
    purchases: 0,
    purchaseTaxable: 0,
    purchaseBills: 0,
    purchaseUnits: 0,
    inputGst: 0,
    inputCgst: 0,
    inputSgst: 0,
    salesGross: 0,
    fixedDiscount: 0,
    salesNet: 0,
    salesTaxable: 0,
    salesDeals: 0,
    salesUnits: 0,
    outputGst: 0,
    outputCgst: 0,
    outputSgst: 0,
    netGst: 0,
    collected: 0,
    paymentCount: 0,
    revenueMatched: 0,
    revenueUnmatched: 0,
    costMatched: 0,
    grossProfitBeforeFixed: 0,
    allocatedFixedDiscMatched: 0,
    netProfit: 0,
    marginPct: null,
    stockInUnits: 0,
    stockOutUnits: 0,
    stockNetUnits: 0,
  };
}

function emptyTotals() {
  return {
    purchaseBills: 0,
    purchaseItems: 0,
    purchaseUnits: 0,
    purchaseTaxable: 0,
    purchaseDoctorRate: 0,
    purchaseDiscount: 0,
    inputCgst: 0,
    inputSgst: 0,
    inputGst: 0,
    purchasesGrandTotal: 0,

    salesDeals: 0,
    salesItems: 0,
    salesUnits: 0,
    salesGross: 0,
    fixedDiscount: 0,
    fixedDiscountExGst: 0,
    salesNet: 0, // grandTotal (after fixedDiscount)
    salesTaxable: 0,
    outputCgst: 0,
    outputSgst: 0,
    outputGst: 0,
    avgDealValue: 0,

    netGstPayable: 0,

    paymentCount: 0,
    collected: 0,
    collectionEfficiencyPct: null,

    activeDoctorsCount: 0,
    activeSuppliersCount: 0,

    revenueBasis: 0,
    matchedRevenue: 0,
    unmatchedRevenue: 0,
    costMatched: 0,
    grossProfitBeforeFixed: 0,
    allocatedFixedDiscMatched: 0,
    netProfit: 0,
    marginPct: null,
    markupPct: null,
    costCoveragePct: null,

    stockInUnits: 0,
    stockOutUnits: 0,
    stockNetUnits: 0,
  };
}

/**
 * Helper to compute compact period totals for comparison periods (prev FY / prev month / prev quarter).
 */
function computePeriodTotalsOnly({
  collectionBills,
  sellingBills,
  payments,
  doctorLookup,
  costMap,
  targetFilter,
  targetSupplier = null,
  profitBasis,
}) {
  const totals = emptyTotals();
  const activeDocs = new Set();
  const activeSups = new Set();
  const doctorDealsMap = new Map();

  for (const bill of collectionBills) {
    if (!bill || bill.isDraft) continue;
    if (targetSupplier && normText(bill.supplierName) !== targetSupplier) continue;
    const p = getPeriodInfo(bill.invoiceDate, bill.createdAt);
    if (!matchesPeriod(p, targetFilter)) continue;
    const bm = getCollectionBillMetrics(bill);
    totals.purchaseBills += 1;
    totals.purchaseItems += bm.totalItems;
    totals.purchaseUnits += bm.totalQty;
    totals.purchaseTaxable += bm.totalTaxable;
    totals.purchaseDoctorRate += bm.totalDoctorRate;
    totals.purchaseDiscount += bm.totalDiscount;
    totals.inputCgst += bm.totalCgst;
    totals.inputSgst += bm.totalSgst;
    totals.inputGst += bm.totalGst;
    totals.purchasesGrandTotal += bm.grandTotal;
    totals.stockInUnits += bm.totalQty;
    activeSups.add(normText(bill.supplierName) || 'UNKNOWN SUPPLIER');
  }

  for (const bill of sellingBills) {
    if (!bill || bill.isDraft) continue;
    const p = getPeriodInfo(bill.invoiceDate, bill.createdAt);
    if (!matchesPeriod(p, targetFilter)) continue;
    const ev = evaluateSellingBill(bill, costMap, profitBasis, targetSupplier);
    if (targetSupplier && ev.lines.length === 0) continue;
    const dId = resolveDoctorIdentity(bill, doctorLookup);

    totals.salesDeals += 1;
    totals.salesItems += ev.itemCount;
    totals.salesUnits += ev.totalQty;
    totals.salesGross += ev.grossAmount;
    totals.fixedDiscount += ev.fixedDiscount;
    totals.fixedDiscountExGst += ev.fixedDiscountExGst;
    totals.salesNet += ev.grandTotal;
    totals.salesTaxable += ev.outputTaxable;
    totals.outputCgst += ev.outputCgst;
    totals.outputSgst += ev.outputSgst;
    totals.outputGst += ev.outputGst;
    totals.stockOutUnits += ev.totalQty;

    totals.revenueBasis += ev.billBasisRevenue;
    totals.matchedRevenue += ev.matchedRevenue;
    totals.unmatchedRevenue += ev.unmatchedRevenue;
    totals.costMatched += ev.totalCost;
    totals.grossProfitBeforeFixed += ev.grossProfitBeforeFixed;
    totals.allocatedFixedDiscMatched += ev.allocatedFixedDiscMatched;
    totals.netProfit += ev.netProfit;

    activeDocs.add(dId.key);
    const prevDoc = doctorDealsMap.get(dId.key) || {
      key: dId.key,
      doctorId: dId.doctorId,
      name: dId.name,
      phone: dId.doctorObj?.phone || bill.doctorPhone || '',
      deals: 0,
      salesNet: 0,
      lastDealDate: '',
    };
    prevDoc.deals += 1;
    prevDoc.salesNet += ev.grandTotal;
    if (p && (!prevDoc.lastDealDate || p.iso > prevDoc.lastDealDate)) {
      prevDoc.lastDealDate = p.iso;
    }
    doctorDealsMap.set(dId.key, prevDoc);
  }

  if (!targetSupplier) {
    for (const pay of payments) {
      if (!pay) continue;
      const p = getPeriodInfo(pay.paymentDate, pay.createdAt);
      if (!matchesPeriod(p, targetFilter)) continue;
      totals.paymentCount += 1;
      totals.collected += Number(pay.amount) || 0;
    }
  }

  totals.netGstPayable = totals.outputGst - totals.inputGst;
  totals.avgDealValue = totals.salesDeals > 0 ? totals.salesNet / totals.salesDeals : 0;
  totals.collectionEfficiencyPct = totals.salesNet > 0 ? (totals.collected / totals.salesNet) * 100 : null;
  totals.activeDoctorsCount = activeDocs.size;
  totals.activeSuppliersCount = activeSups.size;
  totals.stockNetUnits = totals.stockInUnits - totals.stockOutUnits;
  totals.marginPct = totals.matchedRevenue > 0 ? (totals.netProfit / totals.matchedRevenue) * 100 : null;
  totals.markupPct = totals.costMatched > 0 ? (totals.netProfit / totals.costMatched) * 100 : null;
  totals.costCoveragePct = totals.revenueBasis > 0 ? (totals.matchedRevenue / totals.revenueBasis) * 100 : null;

  return { totals, doctorDealsMap };
}

/**
 * Compute full unified analytics snapshot for the entire application.
 */
export function buildAnalyticsSnapshot({
  collectionBills = [],
  sellingBills = [],
  payments = [],
  doctors = [],
  stockItems = [],
  batchDeletes = [],
  filter = { fy: 'ALL', month: 'ALL', quarter: 'ALL' },
  supplier = 'ALL',
  profitBasis = 'ex_gst', // 'ex_gst' | 'incl_gst'
  lowMarginThreshold = 5,
  compare = true,
  now = new Date(),
}) {
  const doctorLookup = buildDoctorLookup(doctors);
  const costMap = buildPurchaseCostMap(collectionBills, stockItems);
  const targetSupplier = supplier && supplier !== 'ALL' ? normText(supplier) : null;

  const draftCounts = {
    collection: collectionBills.filter((b) => b?.isDraft).length,
    selling: sellingBills.filter((b) => b?.isDraft).length,
  };

  const undatedCounts = {
    collection: 0,
    selling: 0,
    payments: 0,
  };

  // Monthly buckets: strictly Apr -> Mar for a selected FY; chronological YYYY-MM for All FY
  const monthSlotMap = new Map();
  let orderedMonthlySlots = [];
  if (filter.fy !== 'ALL' && Number.isFinite(Number(filter.fy))) {
    orderedMonthlySlots = getFyMonthSlots(Number(filter.fy)).map(createEmptyMonthSlot);
    for (const slot of orderedMonthlySlots) {
      monthSlotMap.set(slot.monthKey, slot);
    }
  }

  const getOrCreateMonthSlot = (periodInfo) => {
    if (!periodInfo) return null;
    if (monthSlotMap.has(periodInfo.monthKey)) {
      return monthSlotMap.get(periodInfo.monthKey);
    }
    if (filter.fy === 'ALL') {
      const slot = createEmptyMonthSlot({
        fyIndex: periodInfo.fyMonthIndex,
        calMonth: periodInfo.month,
        calYear: periodInfo.year,
        short: periodInfo.monthShort,
        label: periodInfo.monthLabel,
        quarter: periodInfo.quarter,
        monthKey: periodInfo.monthKey,
        axisLabel: `${periodInfo.monthShort} ${String(periodInfo.year).slice(-2)}`,
        fullLabel: `${periodInfo.monthLabel} ${periodInfo.year}`,
      });
      monthSlotMap.set(periodInfo.monthKey, slot);
      return slot;
    }
    return null;
  };

  const totals = emptyTotals();
  const costCoverageBySource = {
    SNAPSHOT: 0,
    EXACT_BATCH: 0,
    MED_AVG: 0,
    UNMATCHED: 0,
  };

  // Collections & Suppliers
  const supplierMap = new Map();
  const medicineMap = new Map();
  const doctorMap = new Map();
  const paymentModeMap = new Map();
  const inputSlabMap = new Map();
  const outputSlabMap = new Map();
  const periodBillRecords = [];
  const periodLineItems = [];
  const filteredCollectionBills = [];
  const filteredSellingBills = [];
  const filteredPayments = [];

  const alerts = {
    lossLines: [],
    lowMarginLines: [],
    highFixedDiscBills: [],
    missingTaxIdBills: [],
  };

  // Receivables roll-forward (strictly computed from all historical published selling_bill + payments)
  let openingBilledAll = 0;
  let openingPaidAll = 0;

  const ensureSupplier = (rawName) => {
    const name = normText(rawName) || 'UNKNOWN SUPPLIER';
    if (!supplierMap.has(name)) {
      supplierMap.set(name, {
        name,
        purchaseBills: 0,
        purchaseUnits: 0,
        purchaseTaxable: 0,
        inputGst: 0,
        purchaseTotal: 0,
        soldUnits: 0,
        soldRevenue: 0,
        soldMatchedRevenue: 0,
        soldCost: 0,
        realizedProfit: 0,
        liveStockUnits: 0,
        liveStockValueNett: 0,
        liveStockValueTaxable: 0,
        liveBatches: 0,
        medicinesSet: new Set(),
      });
    }
    return supplierMap.get(name);
  };

  const ensureMedicine = (medName, displayName) => {
    const key = normText(medName) || 'UNNAMED MEDICINE';
    if (!medicineMap.has(key)) {
      medicineMap.set(key, {
        key,
        name: key,
        displayName: displayName || key,
        suppliersSet: new Set(),
        inwardQty: 0,
        inwardValue: 0,
        inwardTaxable: 0,
        inwardGst: 0,
        outwardQty: 0,
        revenue: 0, // net sales incl GST after fixed disc
        revenueBasis: 0, // active profit basis revenue
        matchedRevenue: 0,
        unmatchedRevenue: 0,
        costMatched: 0,
        netProfit: 0,
        dealsSet: new Set(),
        doctorsMap: new Map(), // reverse lookup: doctorKey -> buyer stats
        sellRateSum: 0,
        sellRateQty: 0,
        sellDiscSum: 0,
        sellDiscQty: 0,
        costRateSum: 0,
        costRateQty: 0,
        supplierEffDiscSum: 0,
        supplierEffDiscQty: 0,
        liveStock: 0,
        receivedStock: 0,
        liveValueNett: 0,
        liveValueTaxable: 0,
        liveValueDocRate: 0,
        liveValueMrp: 0,
        unrealizedProfit: 0,
        nearestExpiry: '',
        nearestExpiryYm: 0,
        batchesCount: 0,
        isLowStock: false,
        isNearExpiry: false,
        isExpired: false,
      });
    }
    return medicineMap.get(key);
  };

  const ensureDoctor = (identity) => {
    if (!doctorMap.has(identity.key)) {
      const dObj = identity.doctorObj;
      doctorMap.set(identity.key, {
        key: identity.key,
        doctorId: identity.doctorId || dObj?.id || '',
        name: identity.name,
        phone: dObj?.phone || '',
        address: dObj?.address || '',
        taxId: dObj?.taxId || '',
        dlNo: dObj?.dlNo || '',
        allTimeDue: Number(dObj?.dueAmount) || 0,
        allTimePurchased: Number(dObj?.purchasedAmount) || 0,
        allTimePaid: Number(dObj?.paidAmount) || 0,
        openingDue: 0,
        deals: 0,
        totalUnits: 0,
        grossAmount: 0,
        fixedDiscount: 0,
        netSales: 0,
        outputGst: 0,
        paidInPeriod: 0,
        paymentCount: 0,
        periodBalance: 0,
        closingDue: 0,
        discSum: 0,
        discQty: 0,
        revenueBasis: 0,
        matchedRevenue: 0,
        unmatchedRevenue: 0,
        costMatched: 0,
        grossProfitBeforeFixed: 0,
        netProfit: 0,
        marginPct: null,
        avgDealValue: 0,
        revenueSharePct: 0,
        lastDealDate: '',
        firstDealDate: '',
        dealDates: [],
        avgDaysBetweenDeals: null,
        medicinesMap: new Map(),
        bills: [],
        payments: [],
        monthlyMap: new Map(),
      });
    }
    return doctorMap.get(identity.key);
  };

  const ensureSlab = (map, gstRate) => {
    const key = Number(gstRate || 0).toFixed(2);
    if (!map.has(key)) {
      map.set(key, {
        rate: Number(key),
        label: `${Number(key) % 1 === 0 ? Number(key).toFixed(0) : Number(key).toFixed(1)}% GST`,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        totalGst: 0,
        totalAmount: 0,
        lineCount: 0,
      });
    }
    return map.get(key);
  };

  // Seed all registered doctors so opening dues / all-time dues reconcile even if 0 deals in selected period
  for (const d of doctors) {
    if (!d) continue;
    const identity = {
      key: d.id || `NAME::${normText(d.name)}`,
      doctorId: d.id || '',
      name: normText(d.name) || 'UNKNOWN DOCTOR',
      doctorObj: d,
    };
    ensureDoctor(identity);
  }

  // ---------------------------------------------------------------------------
  // 1. PROCESS COLLECTION BILLS (Published only)
  // ---------------------------------------------------------------------------
  for (const bill of collectionBills) {
    if (!bill || bill.isDraft) continue;
    if (targetSupplier && normText(bill.supplierName) !== targetSupplier) continue;
    const p = getPeriodInfo(bill.invoiceDate, bill.createdAt);
    if (!p) undatedCounts.collection += 1;

    // For full-FY monthly chart, populate every month in that FY even if a single month filter is selected?
    // Keep monthly chart showing FULL FY (when FY selected) for easy click-to-drill-down across Apr->Mar!
    const fyOnlyMatch = filter.fy === 'ALL' ? true : (p && p.fyStartYear === Number(filter.fy));
    if (fyOnlyMatch && p) {
      const slot = getOrCreateMonthSlot(p);
      if (slot) {
        const bm = getCollectionBillMetrics(bill);
        slot.purchases += bm.grandTotal;
        slot.purchaseTaxable += bm.totalTaxable;
        slot.purchaseBills += 1;
        slot.purchaseUnits += bm.totalQty;
        slot.inputGst += bm.totalGst;
        slot.inputCgst += bm.totalCgst;
        slot.inputSgst += bm.totalSgst;
        slot.stockInUnits += bm.totalQty;
        slot.stockNetUnits = slot.stockInUnits - slot.stockOutUnits;
        slot.netGst = slot.outputGst - slot.inputGst;
      }
    }

    if (!matchesPeriod(p, filter)) continue;
    filteredCollectionBills.push(bill);

    const bm = getCollectionBillMetrics(bill);
    totals.purchaseBills += 1;
    totals.purchaseItems += bm.totalItems;
    totals.purchaseUnits += bm.totalQty;
    totals.purchaseTaxable += bm.totalTaxable;
    totals.purchaseDoctorRate += bm.totalDoctorRate;
    totals.purchaseDiscount += bm.totalDiscount;
    totals.inputCgst += bm.totalCgst;
    totals.inputSgst += bm.totalSgst;
    totals.inputGst += bm.totalGst;
    totals.purchasesGrandTotal += bm.grandTotal;
    totals.stockInUnits += bm.totalQty;

    const sup = ensureSupplier(bill.supplierName);
    sup.purchaseBills += 1;
    sup.purchaseUnits += bm.totalQty;
    sup.purchaseTaxable += bm.totalTaxable;
    sup.inputGst += bm.totalGst;
    sup.purchaseTotal += bm.grandTotal;

    for (const lm of bm.lines) {
      const med = ensureMedicine(lm.medName, lm.displayName);
      med.inwardQty += lm.qty;
      med.inwardValue += lm.lineAmount;
      med.inwardTaxable += lm.lineTaxable;
      med.inwardGst += lm.lineCgst + lm.lineSgst;
      med.suppliersSet.add(sup.name);
      sup.medicinesSet.add(med.key);

      const slab = ensureSlab(inputSlabMap, lm.gstRate);
      slab.taxable += lm.lineTaxable;
      slab.cgst += lm.lineCgst;
      slab.sgst += lm.lineSgst;
      slab.totalGst += lm.lineCgst + lm.lineSgst;
      slab.totalAmount += lm.lineAmount;
      slab.lineCount += 1;
    }
  }

  // ---------------------------------------------------------------------------
  // 2. PROCESS SELLING BILLS (Published only)
  // ---------------------------------------------------------------------------
  const activeSuppliersSet = new Set();
  for (const s of supplierMap.keys()) activeSuppliersSet.add(s);

  for (const bill of sellingBills) {
    if (!bill || bill.isDraft) continue;
    const p = getPeriodInfo(bill.invoiceDate, bill.createdAt);
    if (!p) undatedCounts.selling += 1;

    const docIdentity = resolveDoctorIdentity(bill, doctorLookup);
    const docEntry = ensureDoctor(docIdentity);
    if (!docEntry.phone && bill.doctorPhone) docEntry.phone = bill.doctorPhone;
    if (!docEntry.taxId && bill.doctorTaxId) docEntry.taxId = bill.doctorTaxId;
    if (!docEntry.dlNo && bill.doctorDlNo) docEntry.dlNo = bill.doctorDlNo;
    if (!docEntry.address && bill.doctorAddress) docEntry.address = bill.doctorAddress;

    const ev = evaluateSellingBill(bill, costMap, profitBasis, targetSupplier);
    if (targetSupplier && ev.lines.length === 0) continue;

    // Track Opening Due (strictly before period start; account-level only when no supplier filter)
    if (!targetSupplier && isBeforePeriodStart(p, filter)) {
      openingBilledAll += ev.grandTotal;
      docEntry.openingDue += ev.grandTotal;
    }

    // Populate FY-wide monthly chart slots for drill-down continuity
    const fyOnlyMatch = filter.fy === 'ALL' ? true : (p && p.fyStartYear === Number(filter.fy));
    if (fyOnlyMatch && p) {
      const slot = getOrCreateMonthSlot(p);
      if (slot) {
        slot.salesGross += ev.grossAmount;
        slot.fixedDiscount += ev.fixedDiscount;
        slot.salesNet += ev.grandTotal;
        slot.salesTaxable += ev.outputTaxable;
        slot.salesDeals += 1;
        slot.salesUnits += ev.totalQty;
        slot.outputGst += ev.outputGst;
        slot.outputCgst += ev.outputCgst;
        slot.outputSgst += ev.outputSgst;
        slot.netGst = slot.outputGst - slot.inputGst;
        slot.revenueMatched += ev.matchedRevenue;
        slot.revenueUnmatched += ev.unmatchedRevenue;
        slot.costMatched += ev.totalCost;
        slot.grossProfitBeforeFixed += ev.grossProfitBeforeFixed;
        slot.allocatedFixedDiscMatched += ev.allocatedFixedDiscMatched;
        slot.netProfit += ev.netProfit;
        slot.marginPct = slot.revenueMatched > 0 ? (slot.netProfit / slot.revenueMatched) * 100 : null;
        slot.stockOutUnits += ev.totalQty;
        slot.stockNetUnits = slot.stockInUnits - slot.stockOutUnits;
      }

      // Per-doctor FY monthly trend (supports Doctor Analysis drawer chart)
      const docSlot = docEntry.monthlyMap.get(p.monthKey) || {
        monthKey: p.monthKey,
        fyIndex: p.fyMonthIndex,
        deals: 0,
        salesNet: 0,
        units: 0,
        netProfit: 0,
        paid: 0,
      };
      docSlot.deals += 1;
      docSlot.salesNet += ev.grandTotal;
      docSlot.units += ev.totalQty;
      docSlot.netProfit += ev.netProfit;
      docEntry.monthlyMap.set(p.monthKey, docSlot);
    }

    if (!matchesPeriod(p, filter)) continue;
    filteredSellingBills.push(bill);

    totals.salesDeals += 1;
    totals.salesItems += ev.itemCount;
    totals.salesUnits += ev.totalQty;
    totals.salesGross += ev.grossAmount;
    totals.fixedDiscount += ev.fixedDiscount;
    totals.fixedDiscountExGst += ev.fixedDiscountExGst;
    totals.salesNet += ev.grandTotal;
    totals.salesTaxable += ev.outputTaxable;
    totals.outputCgst += ev.outputCgst;
    totals.outputSgst += ev.outputSgst;
    totals.outputGst += ev.outputGst;
    totals.stockOutUnits += ev.totalQty;

    totals.revenueBasis += ev.billBasisRevenue;
    totals.matchedRevenue += ev.matchedRevenue;
    totals.unmatchedRevenue += ev.unmatchedRevenue;
    totals.costMatched += ev.totalCost;
    totals.grossProfitBeforeFixed += ev.grossProfitBeforeFixed;
    totals.allocatedFixedDiscMatched += ev.allocatedFixedDiscMatched;
    totals.netProfit += ev.netProfit;

    // Doctor aggregates
    docEntry.deals += 1;
    docEntry.totalUnits += ev.totalQty;
    docEntry.grossAmount += ev.grossAmount;
    docEntry.fixedDiscount += ev.fixedDiscount;
    docEntry.netSales += ev.grandTotal;
    docEntry.outputGst += ev.outputGst;
    docEntry.revenueBasis += ev.billBasisRevenue;
    docEntry.matchedRevenue += ev.matchedRevenue;
    docEntry.unmatchedRevenue += ev.unmatchedRevenue;
    docEntry.costMatched += ev.totalCost;
    docEntry.grossProfitBeforeFixed += ev.grossProfitBeforeFixed;
    docEntry.netProfit += ev.netProfit;
    docEntry.bills.push({
      ...ev,
      id: bill.id,
      doctorKey: docEntry.key,
      doctorName: docEntry.name,
      dateIso: p?.iso || '',
      rawBill: bill,
    });

    if (p) {
      docEntry.dealDates.push(p.iso);
      if (!docEntry.lastDealDate || p.iso > docEntry.lastDealDate) docEntry.lastDealDate = p.iso;
      if (!docEntry.firstDealDate || p.iso < docEntry.firstDealDate) docEntry.firstDealDate = p.iso;
    }

    // Check missing Tax ID warning (B2B readiness)
    const effectiveTaxId = isValidTaxId(bill.doctorTaxId) ? bill.doctorTaxId : (isValidTaxId(docEntry.taxId) ? docEntry.taxId : '');
    if (!effectiveTaxId) {
      alerts.missingTaxIdBills.push({
        id: bill.id,
        billNo: bill.billNo,
        doctorName: docEntry.name,
        invoiceDate: bill.invoiceDate,
        grandTotal: ev.grandTotal,
      });
    }

    // Check high fixed discount wipeout
    if (ev.fixedDiscWipeout) {
      alerts.highFixedDiscBills.push({
        id: bill.id,
        billNo: bill.billNo,
        doctorName: docEntry.name,
        invoiceDate: bill.invoiceDate,
        fixedDiscount: ev.fixedDiscount,
        grossProfitBeforeFixed: ev.grossProfitBeforeFixed,
        netProfit: ev.netProfit,
        marginPct: ev.billMarginPct,
      });
    }

    periodBillRecords.push({
      id: bill.id,
      billNo: bill.billNo,
      doctorKey: docEntry.key,
      doctorName: docEntry.name,
      doctorTaxId: effectiveTaxId,
      invoiceDate: bill.invoiceDate,
      dateIso: p?.iso || '',
      itemCount: ev.itemCount,
      units: ev.totalQty,
      grossAmount: ev.grossAmount,
      fixedDiscount: ev.fixedDiscount,
      netRevenue: ev.grandTotal,
      basisRevenue: ev.billBasisRevenue,
      outputGst: ev.outputGst,
      costSource: ev.billCostSource,
      matchedRevenue: ev.matchedRevenue,
      unmatchedRevenue: ev.unmatchedRevenue,
      totalCost: ev.totalCost,
      grossProfitBeforeFixed: ev.grossProfitBeforeFixed,
      netProfit: ev.netProfit,
      marginPct: ev.billMarginPct,
      fixedDiscWipeout: ev.fixedDiscWipeout,
      rawBill: bill,
    });

    // Track lines per bill for doctor + medicine + supplier + GST slabs + alerts
    const seenMedsInBill = new Set();
    let lineIdxInBill = 0;
    for (const ln of ev.lines) {
      lineIdxInBill += 1;
      // Flat per-line-item profit ledger record (100% auditable back to selling & purchase bills)
      periodLineItems.push({
        lineId: `${bill.id || bill.billNo}_${lineIdxInBill}`,
        billId: bill.id,
        billNo: bill.billNo,
        invoiceDate: bill.invoiceDate,
        dateIso: p?.iso || '',
        doctorKey: docEntry.key,
        doctorName: docEntry.name,
        supplierName: ln.supplierName || 'UNKNOWN SUPPLIER',
        medKey: ln.medName,
        medName: ln.displayName,
        batchNo: ln.batchNo,
        expiryDate: ln.expiryDate,
        qty: ln.qty,
        mrp: ln.mrp,
        discount: ln.discount,
        unitPurchaseCost: ln.matched ? ln.unitCost : null,
        linePurchaseAmount: ln.matched ? ln.lineCost : null,
        unitSellRate: profitBasis === 'ex_gst' ? ln.rate : ln.nettRate,
        lineGrossSellAmount: ln.revBeforeFixed,
        allocatedFixedDisc: ln.allocatedFixed,
        lineNetSellAmount: ln.lineNetRevenue,
        lineNetSalesInclGst: ln.lineNetSalesInclGst,
        grossProfitBeforeFixed: ln.matched ? ln.lineGrossProfitBeforeFixed : null,
        netProfit: ln.matched ? ln.lineNetProfit : null,
        marginPct: ln.matched ? ln.lineMarginPct : null,
        matched: ln.matched,
        costSource: ln.costSource,
        purchaseBillNos: ln.purchaseBillNos || [],
        purchaseDates: ln.purchaseDates || [],
        rawBill: bill,
      });

      // Cost coverage tracker
      costCoverageBySource[ln.costSource] = (costCoverageBySource[ln.costSource] || 0) + ln.lineNetRevenue;

      docEntry.discSum += ln.discount * (ln.qty || 1);
      docEntry.discQty += ln.qty || 1;

      // GST Output slab
      const slab = ensureSlab(outputSlabMap, ln.gstRate);
      slab.taxable += ln.lineTaxable;
      slab.cgst += ln.lineCgst;
      slab.sgst += ln.lineSgst;
      slab.totalGst += ln.lineCgst + ln.lineSgst;
      slab.totalAmount += ln.lineAmount;
      slab.lineCount += 1;

      // Medicine global stats
      const med = ensureMedicine(ln.medName, ln.displayName);
      med.outwardQty += ln.qty;
      med.revenue += ln.lineNetSalesInclGst;
      med.revenueBasis += ln.lineNetRevenue;
      med.sellRateSum += (profitBasis === 'ex_gst' ? ln.rate : ln.nettRate) * (ln.qty || 1);
      med.sellRateQty += ln.qty || 1;
      med.sellDiscSum += ln.discount * (ln.qty || 1);
      med.sellDiscQty += ln.qty || 1;
      med.dealsSet.add(bill.id || bill.billNo);
      if (ln.supplierName && ln.supplierName !== 'UNKNOWN SUPPLIER') {
        med.suppliersSet.add(ln.supplierName);
      }
      if (ln.matched) {
        med.matchedRevenue += ln.lineNetRevenue;
        med.costMatched += ln.lineCost;
        med.netProfit += ln.lineNetProfit;
        med.costRateSum += ln.unitCost * (ln.qty || 1);
        med.costRateQty += ln.qty || 1;
        if (ln.supplierEffDisc !== null) {
          med.supplierEffDiscSum += ln.supplierEffDisc * (ln.qty || 1);
          med.supplierEffDiscQty += ln.qty || 1;
        }
      } else {
        med.unmatchedRevenue += ln.lineNetRevenue;
      }

      // Reverse lookup: Medicine -> Doctor buyers
      let buyer = med.doctorsMap.get(docEntry.key);
      if (!buyer) {
        buyer = {
          doctorKey: docEntry.key,
          doctorName: docEntry.name,
          dealsSet: new Set(),
          qty: 0,
          spend: 0,
          rateSum: 0,
          discSum: 0,
          weight: 0,
          matchedRevenue: 0,
          netProfit: 0,
          lastBoughtDate: '',
          batchesSet: new Set(),
        };
        med.doctorsMap.set(docEntry.key, buyer);
      }
      buyer.dealsSet.add(bill.id || bill.billNo);
      buyer.qty += ln.qty;
      buyer.spend += ln.lineNetSalesInclGst;
      buyer.rateSum += (profitBasis === 'ex_gst' ? ln.rate : ln.nettRate) * (ln.qty || 1);
      buyer.discSum += ln.discount * (ln.qty || 1);
      buyer.weight += ln.qty || 1;
      if (ln.matched) {
        buyer.matchedRevenue += ln.lineNetRevenue;
        buyer.netProfit += ln.lineNetProfit;
      }
      if (p && (!buyer.lastBoughtDate || p.iso > buyer.lastBoughtDate)) {
        buyer.lastBoughtDate = p.iso;
      }
      if (ln.batchNo) buyer.batchesSet.add(ln.batchNo);

      // Forward lookup: Doctor -> Medicines Bought
      let dMed = docEntry.medicinesMap.get(med.key);
      if (!dMed) {
        dMed = {
          medKey: med.key,
          medName: med.displayName,
          dealsSet: new Set(),
          qty: 0,
          spend: 0,
          revenueBasis: 0,
          matchedRevenue: 0,
          netProfit: 0,
          rateSum: 0,
          discSum: 0,
          weight: 0,
          lastBoughtDate: '',
          batchesSet: new Set(),
        };
        docEntry.medicinesMap.set(med.key, dMed);
      }
      if (!seenMedsInBill.has(med.key) || dMed.dealsSet.size === 0) {
        dMed.dealsSet.add(bill.id || bill.billNo);
        seenMedsInBill.add(med.key);
      }
      dMed.qty += ln.qty;
      dMed.spend += ln.lineNetSalesInclGst;
      dMed.revenueBasis += ln.lineNetRevenue;
      dMed.rateSum += (profitBasis === 'ex_gst' ? ln.rate : ln.nettRate) * (ln.qty || 1);
      dMed.discSum += ln.discount * (ln.qty || 1);
      dMed.weight += ln.qty || 1;
      if (ln.matched) {
        dMed.matchedRevenue += ln.lineNetRevenue;
        dMed.netProfit += ln.lineNetProfit;
      }
      if (p && (!dMed.lastBoughtDate || p.iso > dMed.lastBoughtDate)) {
        dMed.lastBoughtDate = p.iso;
      }
      if (ln.batchNo) dMed.batchesSet.add(ln.batchNo);

      // Supplier realized profit attribution
      if (ln.supplierName && ln.supplierName !== 'UNKNOWN SUPPLIER') {
        const sup = ensureSupplier(ln.supplierName);
        sup.soldUnits += ln.qty;
        sup.soldRevenue += ln.lineNetRevenue;
        if (ln.matched) {
          sup.soldMatchedRevenue += ln.lineNetRevenue;
          sup.soldCost += ln.lineCost;
          sup.realizedProfit += ln.lineNetProfit;
        }
      }

      // Loss / low-margin line alerts
      if (ln.matched) {
        if (ln.lineNetProfit < -0.01) {
          alerts.lossLines.push({
            billId: bill.id,
            billNo: bill.billNo,
            invoiceDate: bill.invoiceDate,
            doctorName: docEntry.name,
            medName: ln.displayName,
            batchNo: ln.batchNo,
            qty: ln.qty,
            unitCost: ln.unitCost,
            unitSell: profitBasis === 'ex_gst' ? ln.rate : ln.nettRate,
            discount: ln.discount,
            netProfit: ln.lineNetProfit,
            marginPct: ln.lineMarginPct,
          });
        } else if (ln.lineMarginPct !== null && ln.lineMarginPct < lowMarginThreshold) {
          alerts.lowMarginLines.push({
            billId: bill.id,
            billNo: bill.billNo,
            invoiceDate: bill.invoiceDate,
            doctorName: docEntry.name,
            medName: ln.displayName,
            batchNo: ln.batchNo,
            qty: ln.qty,
            unitCost: ln.unitCost,
            unitSell: profitBasis === 'ex_gst' ? ln.rate : ln.nettRate,
            discount: ln.discount,
            netProfit: ln.lineNetProfit,
            marginPct: ln.lineMarginPct,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. PROCESS PAYMENTS (account-level; skipped when filtered by a single supplier company)
  // ---------------------------------------------------------------------------
  if (!targetSupplier) {
    for (const pay of payments) {
      if (!pay) continue;
      const p = getPeriodInfo(pay.paymentDate, pay.createdAt);
      if (!p) undatedCounts.payments += 1;

      const amount = Number(pay.amount) || 0;
      const docIdentity = resolveDoctorIdentity(pay, doctorLookup);
      const docEntry = ensureDoctor(docIdentity);

      if (isBeforePeriodStart(p, filter)) {
        openingPaidAll += amount;
        docEntry.openingDue -= amount;
      }

      const fyOnlyMatch = filter.fy === 'ALL' ? true : (p && p.fyStartYear === Number(filter.fy));
      if (fyOnlyMatch && p) {
        const slot = getOrCreateMonthSlot(p);
        if (slot) {
          slot.collected += amount;
          slot.paymentCount += 1;
        }
        const docSlot = docEntry.monthlyMap.get(p.monthKey) || {
          monthKey: p.monthKey,
          fyIndex: p.fyMonthIndex,
          deals: 0,
          salesNet: 0,
          units: 0,
          netProfit: 0,
          paid: 0,
        };
        docSlot.paid += amount;
        docEntry.monthlyMap.set(p.monthKey, docSlot);
      }

      if (!matchesPeriod(p, filter)) continue;
      filteredPayments.push(pay);

      totals.paymentCount += 1;
      totals.collected += amount;

      docEntry.paidInPeriod += amount;
      docEntry.paymentCount += 1;
      docEntry.payments.push(pay);

      const mode = (pay.paymentMode || 'Other').trim() || 'Other';
      const existingMode = paymentModeMap.get(mode) || { mode, amount: 0, count: 0, sharePct: 0 };
      existingMode.amount += amount;
      existingMode.count += 1;
      paymentModeMap.set(mode, existingMode);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. PROCESS LIVE STOCK SNAPSHOT (point-in-time inventory + unrealized profit + expiry ladder)
  // ---------------------------------------------------------------------------
  const nowMs = now.getTime();
  const nearExpiryThresholdDate = new Date(now.getFullYear(), now.getMonth() + 7, 0, 23, 59, 59, 999);
  const m3Date = new Date(now.getFullYear(), now.getMonth() + 4, 0, 23, 59, 59, 999);
  const m12Date = new Date(now.getFullYear(), now.getMonth() + 13, 0, 23, 59, 59, 999);

  const expiryBuckets = {
    expired: { key: 'expired', label: 'Expired', batches: 0, units: 0, valueNett: 0, valueTaxable: 0 },
    m0_3: { key: 'm0_3', label: '≤ 3 Months', batches: 0, units: 0, valueNett: 0, valueTaxable: 0 },
    m3_6: { key: 'm3_6', label: '3–6 Months', batches: 0, units: 0, valueNett: 0, valueTaxable: 0 },
    m6_12: { key: 'm6_12', label: '6–12 Months', batches: 0, units: 0, valueNett: 0, valueTaxable: 0 },
    gt12: { key: 'gt12', label: '> 12 Months', batches: 0, units: 0, valueNett: 0, valueTaxable: 0 },
    unknown: { key: 'unknown', label: 'No Expiry', batches: 0, units: 0, valueNett: 0, valueTaxable: 0 },
  };

  let stockTotalBatches = 0;
  let stockTotalUnits = 0;
  let stockTotalReceived = 0;
  let stockValueNett = 0;
  let stockValueTaxable = 0;
  let stockValueDocRate = 0;
  let stockValueMrp = 0;
  let stockUnrealizedExGst = 0;
  let stockUnrealizedInclGst = 0;
  let stockLowCount = 0;
  let stockOutCount = 0;
  let stockNearExpiryCount = 0;
  let stockExpiredCount = 0;
  const stockUniqueMeds = new Set();
  const supValMap = new Map();

  for (const item of stockItems) {
    if (!item) continue;
    if (targetSupplier && normText(item.supplierName) !== targetSupplier) continue;
    const medName = normText(item.medicineName) || 'UNNAMED MEDICINE';
    const qty = Number(item.availableQuantity) || 0;
    const recvQty = Number(item.receivedQuantity) || 0;
    const mrp = Number(item.mrp) || 0;
    const purchaseNett = Number(item.purchaseRate) || 0;
    const docRate = Number(item.doctorRate) || 0;
    const gstRate = (Number(item.cgstPercent) || 0) + (Number(item.sgstPercent) || 0);
    const gstFactor = 1 + gstRate / 100;
    const purchaseTaxable = purchaseNett > 0 ? purchaseNett / gstFactor : 0;
    const supName = normText(item.supplierName) || 'UNKNOWN SUPPLIER';

    stockTotalBatches += 1;
    stockTotalReceived += recvQty;
    stockUniqueMeds.add(medName);

    const med = ensureMedicine(medName, (item.medicineName || '').trim() || medName);
    med.liveStock += qty;
    med.receivedStock += recvQty;
    med.batchesCount += 1;
    if (item.supplierName) med.suppliersSet.add(supName);

    if (qty <= 0) {
      stockOutCount += 1;
      continue;
    }

    stockTotalUnits += qty;
    const valNett = qty * purchaseNett;
    const valTaxable = qty * purchaseTaxable;
    const valDoc = qty * docRate;
    const valMrp = qty * mrp;

    stockValueNett += valNett;
    stockValueTaxable += valTaxable;
    stockValueDocRate += valDoc;
    stockValueMrp += valMrp;

    // Unrealized potential profit (using doctorRate as expected selling basis when available)
    const expSellExGst = docRate > 0 ? docRate : (mrp > 0 ? mrp : purchaseTaxable);
    const expSellInclGst = expSellExGst * gstFactor;
    stockUnrealizedExGst += qty * (expSellExGst - purchaseTaxable);
    stockUnrealizedInclGst += qty * (expSellInclGst - purchaseNett);

    med.liveValueNett += valNett;
    med.liveValueTaxable += valTaxable;
    med.liveValueDocRate += valDoc;
    med.liveValueMrp += valMrp;
    med.unrealizedProfit += qty * (profitBasis === 'ex_gst'
      ? (expSellExGst - purchaseTaxable)
      : (expSellInclGst - purchaseNett));

    if (qty < 10) {
      stockLowCount += 1;
      med.isLowStock = true;
    }

    const supEntry = ensureSupplier(supName);
    supEntry.liveStockUnits += qty;
    supEntry.liveStockValueNett += valNett;
    supEntry.liveStockValueTaxable += valTaxable;
    supEntry.liveBatches += 1;

    const sv = supValMap.get(supName) || { name: supName, batches: 0, units: 0, valueNett: 0, valueTaxable: 0, valueDocRate: 0 };
    sv.batches += 1;
    sv.units += qty;
    sv.valueNett += valNett;
    sv.valueTaxable += valTaxable;
    sv.valueDocRate += valDoc;
    supValMap.set(supName, sv);

    const ym = parseExpiryYm(item.expiryDate);
    if (ym && (med.nearestExpiryYm === 0 || ym < med.nearestExpiryYm)) {
      med.nearestExpiryYm = ym;
      med.nearestExpiry = (item.expiryDate || '').trim();
    }

    const expDate = getExpiryEndDate(item.expiryDate);
    if (!expDate) {
      expiryBuckets.unknown.batches += 1;
      expiryBuckets.unknown.units += qty;
      expiryBuckets.unknown.valueNett += valNett;
      expiryBuckets.unknown.valueTaxable += valTaxable;
    } else if (expDate.getTime() < nowMs) {
      stockExpiredCount += 1;
      stockNearExpiryCount += 1;
      med.isExpired = true;
      med.isNearExpiry = true;
      expiryBuckets.expired.batches += 1;
      expiryBuckets.expired.units += qty;
      expiryBuckets.expired.valueNett += valNett;
      expiryBuckets.expired.valueTaxable += valTaxable;
    } else if (expDate.getTime() <= m3Date.getTime()) {
      stockNearExpiryCount += 1;
      med.isNearExpiry = true;
      expiryBuckets.m0_3.batches += 1;
      expiryBuckets.m0_3.units += qty;
      expiryBuckets.m0_3.valueNett += valNett;
      expiryBuckets.m0_3.valueTaxable += valTaxable;
    } else if (expDate.getTime() <= nearExpiryThresholdDate.getTime()) {
      stockNearExpiryCount += 1;
      med.isNearExpiry = true;
      expiryBuckets.m3_6.batches += 1;
      expiryBuckets.m3_6.units += qty;
      expiryBuckets.m3_6.valueNett += valNett;
      expiryBuckets.m3_6.valueTaxable += valTaxable;
    } else if (expDate.getTime() <= m12Date.getTime()) {
      expiryBuckets.m6_12.batches += 1;
      expiryBuckets.m6_12.units += qty;
      expiryBuckets.m6_12.valueNett += valNett;
      expiryBuckets.m6_12.valueTaxable += valTaxable;
    } else {
      expiryBuckets.gt12.batches += 1;
      expiryBuckets.gt12.units += qty;
      expiryBuckets.gt12.valueNett += valNett;
      expiryBuckets.gt12.valueTaxable += valTaxable;
    }
  }

  // Manual batch deletions from stock_ledger (omitted under single-supplier filter since ledger lacks supplierName)
  let deletedBatchesCount = 0;
  let deletedUnitsTotal = 0;
  const filteredBatchDeletes = [];
  if (!targetSupplier) {
    for (const entry of batchDeletes) {
      if (!entry) continue;
      const p = getPeriodInfo(entry.timestamp);
      if (!matchesPeriod(p, filter)) continue;
      deletedBatchesCount += 1;
      deletedUnitsTotal += Math.abs(Number(entry.qtyDelta) || 0);
      filteredBatchDeletes.push(entry);
    }
  }

  const expiryWriteOffRisk = profitBasis === 'ex_gst'
    ? (expiryBuckets.expired.valueTaxable + expiryBuckets.m0_3.valueTaxable + expiryBuckets.m3_6.valueTaxable)
    : (expiryBuckets.expired.valueNett + expiryBuckets.m0_3.valueNett + expiryBuckets.m3_6.valueNett);

  // ---------------------------------------------------------------------------
  // 5. FINALIZE TOTALS, LISTS, MARGINS, CHURN & MATRIX
  // ---------------------------------------------------------------------------
  const activeDocsInPeriod = Array.from(doctorMap.values()).filter((d) => d.deals > 0);
  totals.activeDoctorsCount = activeDocsInPeriod.length;
  totals.activeSuppliersCount = activeSuppliersSet.size;
  totals.netGstPayable = totals.outputGst - totals.inputGst;
  totals.avgDealValue = totals.salesDeals > 0 ? totals.salesNet / totals.salesDeals : 0;
  totals.collectionEfficiencyPct = totals.salesNet > 0 ? (totals.collected / totals.salesNet) * 100 : null;
  totals.stockNetUnits = totals.stockInUnits - totals.stockOutUnits;
  totals.marginPct = totals.matchedRevenue > 0 ? (totals.netProfit / totals.matchedRevenue) * 100 : null;
  totals.markupPct = totals.costMatched > 0 ? (totals.netProfit / totals.costMatched) * 100 : null;
  totals.costCoveragePct = totals.revenueBasis > 0 ? (totals.matchedRevenue / totals.revenueBasis) * 100 : null;

  const monthly = filter.fy === 'ALL'
    ? Array.from(monthSlotMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    : orderedMonthlySlots;

  const finalizedDoctors = Array.from(doctorMap.values()).map((d) => {
    d.periodBalance = d.netSales - d.paidInPeriod;
    d.closingDue = d.openingDue + d.netSales - d.paidInPeriod;
    d.avgDealValue = d.deals > 0 ? d.netSales / d.deals : 0;
    d.revenueSharePct = totals.salesNet > 0 ? (d.netSales / totals.salesNet) * 100 : 0;
    d.marginPct = d.matchedRevenue > 0 ? (d.netProfit / d.matchedRevenue) * 100 : null;
    d.avgDiscountPct = d.discQty > 0 ? d.discSum / d.discQty : 0;

    // Deal frequency: average days between distinct deal dates
    const uniqueDates = Array.from(new Set(d.dealDates)).sort();
    if (uniqueDates.length >= 2) {
      const firstTs = getPeriodInfo(uniqueDates[0])?.timestamp || 0;
      const lastTs = getPeriodInfo(uniqueDates[uniqueDates.length - 1])?.timestamp || 0;
      if (lastTs > firstTs) {
        d.avgDaysBetweenDeals = Math.round(((lastTs - firstTs) / (1000 * 60 * 60 * 24)) / (uniqueDates.length - 1));
      }
    }

    const medicines = Array.from(d.medicinesMap.values())
      .map((m) => ({
        medKey: m.medKey,
        medName: m.medName,
        dealsCount: m.dealsSet.size,
        qty: m.qty,
        spend: m.spend,
        spendSharePct: d.netSales > 0 ? (m.spend / d.netSales) * 100 : 0,
        avgRate: m.weight > 0 ? m.rateSum / m.weight : 0,
        avgDisc: m.weight > 0 ? m.discSum / m.weight : 0,
        matchedRevenue: m.matchedRevenue,
        netProfit: m.netProfit,
        marginPct: m.matchedRevenue > 0 ? (m.netProfit / m.matchedRevenue) * 100 : null,
        lastBoughtDate: m.lastBoughtDate,
        batches: Array.from(m.batchesSet),
      }))
      .sort((a, b) => b.spend - a.spend);

    const monthlyTrend = filter.fy !== 'ALL' && Number.isFinite(Number(filter.fy))
      ? getFyMonthSlots(Number(filter.fy)).map((slot) => {
          const hit = d.monthlyMap.get(slot.monthKey);
          return {
            axisLabel: slot.axisLabel,
            short: slot.short,
            calMonth: slot.calMonth,
            monthKey: slot.monthKey,
            deals: hit?.deals || 0,
            salesNet: hit?.salesNet || 0,
            units: hit?.units || 0,
            netProfit: hit?.netProfit || 0,
            paid: hit?.paid || 0,
          };
        })
      : Array.from(d.monthlyMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));

    d.bills.sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));
    d.payments.sort((a, b) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')));

    return {
      key: d.key,
      doctorId: d.doctorId,
      name: d.name,
      phone: d.phone,
      address: d.address,
      taxId: d.taxId,
      dlNo: d.dlNo,
      openingDue: d.openingDue,
      deals: d.deals,
      uniqueMedicines: medicines.length,
      totalUnits: d.totalUnits,
      grossAmount: d.grossAmount,
      fixedDiscount: d.fixedDiscount,
      netSales: d.netSales,
      outputGst: d.outputGst,
      avgDealValue: d.avgDealValue,
      revenueSharePct: d.revenueSharePct,
      paidInPeriod: d.paidInPeriod,
      paymentCount: d.paymentCount,
      periodBalance: d.periodBalance,
      closingDue: d.closingDue,
      allTimeDue: d.allTimeDue,
      allTimePurchased: d.allTimePurchased,
      allTimePaid: d.allTimePaid,
      avgDiscountPct: d.avgDiscountPct,
      revenueBasis: d.revenueBasis,
      matchedRevenue: d.matchedRevenue,
      unmatchedRevenue: d.unmatchedRevenue,
      costMatched: d.costMatched,
      grossProfitBeforeFixed: d.grossProfitBeforeFixed,
      netProfit: d.netProfit,
      marginPct: d.marginPct,
      firstDealDate: d.firstDealDate,
      lastDealDate: d.lastDealDate,
      avgDaysBetweenDeals: d.avgDaysBetweenDeals,
      medicines,
      bills: d.bills,
      payments: d.payments,
      monthlyTrend,
    };
  }).sort((a, b) => b.netSales - a.netSales);

  const finalizedMedicines = Array.from(medicineMap.values()).map((m) => {
    const buyers = Array.from(m.doctorsMap.values())
      .map((b) => ({
        doctorKey: b.doctorKey,
        doctorName: b.doctorName,
        dealsCount: b.dealsSet.size,
        qty: b.qty,
        spend: b.spend,
        avgRate: b.weight > 0 ? b.rateSum / b.weight : 0,
        avgDisc: b.weight > 0 ? b.discSum / b.weight : 0,
        matchedRevenue: b.matchedRevenue,
        netProfit: b.netProfit,
        marginPct: b.matchedRevenue > 0 ? (b.netProfit / b.matchedRevenue) * 100 : null,
        lastBoughtDate: b.lastBoughtDate,
        batches: Array.from(b.batchesSet),
      }))
      .sort((a, b) => b.spend - a.spend);

    const avgSellRate = m.sellRateQty > 0 ? m.sellRateSum / m.sellRateQty : 0;
    const avgCostRate = m.costRateQty > 0 ? m.costRateSum / m.costRateQty : 0;
    const avgDoctorDisc = m.sellDiscQty > 0 ? m.sellDiscSum / m.sellDiscQty : 0;
    const avgSupplierEffDisc = m.supplierEffDiscQty > 0 ? m.supplierEffDiscSum / m.supplierEffDiscQty : null;
    const marginSpread = avgSupplierEffDisc !== null && m.sellDiscQty > 0
      ? avgSupplierEffDisc - avgDoctorDisc
      : null;

    return {
      key: m.key,
      name: m.name,
      displayName: m.displayName,
      suppliers: Array.from(m.suppliersSet),
      inwardQty: m.inwardQty,
      inwardValue: m.inwardValue,
      inwardTaxable: m.inwardTaxable,
      inwardGst: m.inwardGst,
      outwardQty: m.outwardQty,
      netFlow: m.inwardQty - m.outwardQty,
      liveStock: m.liveStock,
      receivedStock: m.receivedStock,
      liveValueNett: m.liveValueNett,
      liveValueTaxable: m.liveValueTaxable,
      liveValueDocRate: m.liveValueDocRate,
      liveValueMrp: m.liveValueMrp,
      unrealizedProfit: m.unrealizedProfit,
      doctorsBuyingCount: buyers.length,
      dealsCount: m.dealsSet.size,
      avgSellRate,
      avgCostRate,
      avgDoctorDisc,
      avgSupplierEffDisc,
      marginSpread,
      revenue: m.revenue,
      revenueBasis: m.revenueBasis,
      matchedRevenue: m.matchedRevenue,
      unmatchedRevenue: m.unmatchedRevenue,
      costMatched: m.costMatched,
      netProfit: m.netProfit,
      marginPct: m.matchedRevenue > 0 ? (m.netProfit / m.matchedRevenue) * 100 : null,
      buyers,
      nearestExpiry: m.nearestExpiry,
      nearestExpiryYm: m.nearestExpiryYm,
      batchesCount: m.batchesCount,
      isLowStock: m.isLowStock,
      isNearExpiry: m.isNearExpiry,
      isExpired: m.isExpired,
      isDeadStock: m.liveStock > 0 && m.outwardQty === 0,
      isLoss: m.matchedRevenue > 0 && m.netProfit < -0.01,
    };
  }).sort((a, b) => b.revenue - a.revenue);

  const finalizedSuppliers = Array.from(supplierMap.values()).map((s) => ({
    name: s.name,
    purchaseBills: s.purchaseBills,
    purchaseUnits: s.purchaseUnits,
    purchaseTaxable: s.purchaseTaxable,
    inputGst: s.inputGst,
    purchaseTotal: s.purchaseTotal,
    sharePct: totals.purchasesGrandTotal > 0 ? (s.purchaseTotal / totals.purchasesGrandTotal) * 100 : 0,
    soldUnits: s.soldUnits,
    soldRevenue: s.soldRevenue,
    soldMatchedRevenue: s.soldMatchedRevenue,
    soldCost: s.soldCost,
    realizedProfit: s.realizedProfit,
    marginPct: s.soldMatchedRevenue > 0 ? (s.realizedProfit / s.soldMatchedRevenue) * 100 : null,
    liveStockUnits: s.liveStockUnits,
    liveStockValueNett: s.liveStockValueNett,
    liveStockValueTaxable: s.liveStockValueTaxable,
    liveBatches: s.liveBatches,
    medicinesCount: s.medicinesSet.size,
  })).sort((a, b) => b.purchaseTotal - a.purchaseTotal);

  const paymentModes = Array.from(paymentModeMap.values())
    .map((m) => ({
      ...m,
      sharePct: totals.collected > 0 ? (m.amount / totals.collected) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const totalAllTimeDue = doctors.reduce((acc, d) => acc + (Number(d?.dueAmount) || 0), 0);
  const openingDue = openingBilledAll - openingPaidAll;
  const closingDue = openingDue + totals.salesNet - totals.collected;
  // When viewing All FY or current end, compare computed lifetime balance vs doctors collection sum
  const allTimeComputedDue = finalizedDoctors.reduce((acc, d) => acc + d.closingDue, 0);
  const receivables = {
    openingDue,
    periodBilled: totals.salesNet,
    periodCollected: totals.collected,
    closingDue,
    allTimeDueFromDoctors: totalAllTimeDue,
    reconciliationDiff: filter.fy === 'ALL' ? (totalAllTimeDue - allTimeComputedDue) : null,
  };

  // Comparison period + inactive/churned doctors
  const prevFilter = compare ? getPreviousPeriodFilter(filter) : null;
  let comparison = null;
  let inactiveDoctors = [];

  if (prevFilter) {
    const prev = computePeriodTotalsOnly({
      collectionBills,
      sellingBills,
      payments,
      doctorLookup,
      costMap,
      targetFilter: prevFilter,
      targetSupplier,
      profitBasis,
    });
    const pt = prev.totals;
    comparison = {
      prevFilter,
      prevTotals: pt,
      deltas: {
        purchasesGrandTotal: computeDelta(totals.purchasesGrandTotal, pt.purchasesGrandTotal),
        salesNet: computeDelta(totals.salesNet, pt.salesNet),
        salesDeals: computeDelta(totals.salesDeals, pt.salesDeals),
        collected: computeDelta(totals.collected, pt.collected),
        netProfit: computeDelta(totals.netProfit, pt.netProfit),
        marginPct: computeDelta(totals.marginPct || 0, pt.marginPct || 0),
        activeDoctorsCount: computeDelta(totals.activeDoctorsCount, pt.activeDoctorsCount),
        netGstPayable: computeDelta(totals.netGstPayable, pt.netGstPayable),
      },
    };

    const currentActiveKeys = new Set(activeDocsInPeriod.map((d) => d.key));
    inactiveDoctors = Array.from(prev.doctorDealsMap.values())
      .filter((pd) => pd.deals > 0 && !currentActiveKeys.has(pd.key))
      .sort((a, b) => b.salesNet - a.salesNet);
  }

  // Doctor × Medicine Matrix (Top 15 active doctors × Top 15 selling medicines)
  const topMatrixDocs = finalizedDoctors.filter((d) => d.deals > 0).slice(0, 15);
  const topMatrixMeds = finalizedMedicines.filter((m) => m.outwardQty > 0).slice(0, 15);
  const matrixRows = topMatrixDocs.map((doc) => {
    const docMedByKey = new Map(doc.medicines.map((m) => [m.medKey, m]));
    return {
      doctorKey: doc.key,
      doctorName: doc.name,
      deals: doc.deals,
      netSales: doc.netSales,
      cells: topMatrixMeds.map((med) => {
        const hit = docMedByKey.get(med.key);
        return hit ? { qty: hit.qty, spend: hit.spend, deals: hit.dealsCount } : null;
      }),
    };
  });

  // Sort alerts & bills
  alerts.lossLines.sort((a, b) => a.netProfit - b.netProfit);
  alerts.lowMarginLines.sort((a, b) => (a.marginPct ?? 0) - (b.marginPct ?? 0));
  alerts.highFixedDiscBills.sort((a, b) => b.fixedDiscount - a.fixedDiscount);
  periodBillRecords.sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));
  periodLineItems.sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || '') || String(b.billNo).localeCompare(String(a.billNo)));

  const lineItemsTotals = periodLineItems.reduce(
    (acc, ln) => {
      acc.qty += ln.qty;
      acc.sellGrossAll += ln.lineGrossSellAmount;
      acc.fixedDiscAll += ln.allocatedFixedDisc;
      acc.sellNetAll += ln.lineNetSellAmount;
      if (ln.matched) {
        acc.matchedCount += 1;
        acc.matchedQty += ln.qty;
        acc.purchaseAmount += ln.linePurchaseAmount;
        acc.sellGrossMatched += ln.lineGrossSellAmount;
        acc.fixedDiscMatched += ln.allocatedFixedDisc;
        acc.sellNetMatched += ln.lineNetSellAmount;
        acc.grossProfitBeforeFixed += ln.grossProfitBeforeFixed;
        acc.netProfit += ln.netProfit;
      } else {
        acc.unmatchedCount += 1;
        acc.unmatchedSellNet += ln.lineNetSellAmount;
      }
      return acc;
    },
    {
      totalCount: periodLineItems.length,
      matchedCount: 0,
      unmatchedCount: 0,
      qty: 0,
      matchedQty: 0,
      purchaseAmount: 0,
      sellGrossAll: 0,
      fixedDiscAll: 0,
      sellNetAll: 0,
      sellGrossMatched: 0,
      fixedDiscMatched: 0,
      sellNetMatched: 0,
      grossProfitBeforeFixed: 0,
      netProfit: 0,
      unmatchedSellNet: 0,
      marginPct: null,
    }
  );
  lineItemsTotals.marginPct =
    lineItemsTotals.sellNetMatched > 0
      ? (lineItemsTotals.netProfit / lineItemsTotals.sellNetMatched) * 100
      : null;

  const totalCostRev =
    costCoverageBySource.SNAPSHOT +
    costCoverageBySource.EXACT_BATCH +
    costCoverageBySource.MED_AVG +
    costCoverageBySource.UNMATCHED;

  const costCoverage = {
    totalRevenue: totalCostRev,
    matchedRevenue: totals.matchedRevenue,
    unmatchedRevenue: totals.unmatchedRevenue,
    bySource: costCoverageBySource,
    snapshotPct: totalCostRev > 0 ? (costCoverageBySource.SNAPSHOT / totalCostRev) * 100 : 0,
    exactPct: totalCostRev > 0 ? (costCoverageBySource.EXACT_BATCH / totalCostRev) * 100 : 0,
    avgPct: totalCostRev > 0 ? (costCoverageBySource.MED_AVG / totalCostRev) * 100 : 0,
    unmatchedPct: totalCostRev > 0 ? (costCoverageBySource.UNMATCHED / totalCostRev) * 100 : 0,
  };

  return {
    filter,
    prevFilter,
    supplier: targetSupplier || 'ALL',
    isSupplierFiltered: Boolean(targetSupplier),
    profitBasis,
    draftCounts,
    undatedCounts,
    totals,
    comparison,
    costCoverage,
    monthly,
    receivables,
    filteredCollectionBills,
    filteredSellingBills,
    filteredSellingBillIds: new Set(filteredSellingBills.map((b) => b.id)),
    filteredPayments,
    suppliers: finalizedSuppliers,
    doctors: finalizedDoctors,
    activeDoctors: finalizedDoctors.filter((d) => d.deals > 0),
    inactiveDoctors,
    medicines: finalizedMedicines,
    bills: periodBillRecords,
    lineItems: periodLineItems,
    lineItemsTotals,
    alerts,
    paymentModes,
    doctorMedMatrix: {
      medicines: topMatrixMeds.map((m) => ({ key: m.key, name: m.displayName, outwardQty: m.outwardQty, revenue: m.revenue })),
      rows: matrixRows,
    },
    stockSnapshot: {
      totalBatches: stockTotalBatches,
      uniqueMedicines: stockUniqueMeds.size,
      totalUnits: stockTotalUnits,
      totalReceived: stockTotalReceived,
      valueNett: stockValueNett,
      valueTaxable: stockValueTaxable,
      valueDocRate: stockValueDocRate,
      valueMrp: stockValueMrp,
      unrealizedProfitExGst: stockUnrealizedExGst,
      unrealizedProfitInclGst: stockUnrealizedInclGst,
      unrealizedProfit: profitBasis === 'ex_gst' ? stockUnrealizedExGst : stockUnrealizedInclGst,
      expiryWriteOffRisk,
      lowStockCount: stockLowCount,
      outOfStockCount: stockOutCount,
      nearExpiryCount: stockNearExpiryCount,
      expiredCount: stockExpiredCount,
      expiryLadder: Object.values(expiryBuckets),
      supplierValuation: Array.from(supValMap.values()).sort((a, b) => b.valueNett - a.valueNett),
      manualAdjustments: {
        deletedBatchesCount,
        deletedUnitsTotal,
        entries: filteredBatchDeletes,
      },
    },
    gst: {
      inputTaxable: totals.purchaseTaxable,
      inputCgst: totals.inputCgst,
      inputSgst: totals.inputSgst,
      inputTotal: totals.inputGst,
      outputTaxable: totals.salesTaxable,
      outputCgst: totals.outputCgst,
      outputSgst: totals.outputSgst,
      outputTotal: totals.outputGst,
      netCgst: totals.outputCgst - totals.inputCgst,
      netSgst: totals.outputSgst - totals.inputSgst,
      netTotal: totals.netGstPayable,
      inputSlabs: Array.from(inputSlabMap.values()).sort((a, b) => a.rate - b.rate),
      outputSlabs: Array.from(outputSlabMap.values()).sort((a, b) => a.rate - b.rate),
      monthlyGst: monthly.map((m) => ({
        axisLabel: m.axisLabel,
        fullLabel: m.fullLabel,
        calMonth: m.calMonth,
        monthKey: m.monthKey,
        inputTaxable: m.purchaseTaxable,
        inputCgst: m.inputCgst,
        inputSgst: m.inputSgst,
        inputGst: m.inputGst,
        outputTaxable: m.salesTaxable,
        outputCgst: m.outputCgst,
        outputSgst: m.outputSgst,
        outputGst: m.outputGst,
        netGst: m.outputGst - m.inputGst,
      })),
    },
  };
}
