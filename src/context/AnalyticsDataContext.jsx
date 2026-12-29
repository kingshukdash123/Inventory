import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { subscribeCollectionBills } from '../services/collectionBillService';
import { subscribeSellingBills } from '../services/sellingBillService';
import { subscribePayments } from '../services/paymentService';
import { subscribeDoctors } from '../services/doctorService';
import { subscribeStockItems } from '../services/stockService';
import { buildAnalyticsSnapshot, getAvailableSuppliers } from '../utils/analyticsEngine';
import { getAvailableFinancialYears } from '../utils/fiscalYear';
import { usePeriodFilter } from './PeriodFilterContext';
import { useAuth } from './AuthContext';

const AnalyticsDataContext = createContext(null);

async function fetchBatchDeleteLedger() {
  try {
    const q = query(
      collection(db, 'stock_ledger'),
      where('actionType', '==', 'BATCH_DELETE')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      timestamp: d.data().timestamp?.toDate?.() || d.data().timestamp || null,
    }));
  } catch (err) {
    console.warn('Unable to fetch BATCH_DELETE ledger entries:', err);
    return [];
  }
}

export function AnalyticsDataProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const { filter, supplier, compare, profitBasis, lowMarginThreshold } = usePeriodFilter();

  const [collectionBills, setCollectionBills] = useState([]);
  const [sellingBills, setSellingBills] = useState([]);
  const [payments, setPayments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [batchDeletes, setBatchDeletes] = useState([]);
  const [loadedFlags, setLoadedFlags] = useState({
    collection: false,
    selling: false,
    payments: false,
    doctors: false,
    stock: false,
  });

  const refreshBatchDeletes = useCallback(async () => {
    const entries = await fetchBatchDeleteLedger();
    setBatchDeletes(entries);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return undefined;

    let active = true;

    const unsubCollection = subscribeCollectionBills((bills) => {
      if (!active) return;
      setCollectionBills(bills || []);
      setLoadedFlags((prev) => (prev.collection ? prev : { ...prev, collection: true }));
    });

    const unsubSelling = subscribeSellingBills((bills) => {
      if (!active) return;
      setSellingBills(bills || []);
      setLoadedFlags((prev) => (prev.selling ? prev : { ...prev, selling: true }));
    });

    const unsubPayments = subscribePayments((pays) => {
      if (!active) return;
      setPayments(pays || []);
      setLoadedFlags((prev) => (prev.payments ? prev : { ...prev, payments: true }));
    });

    const unsubDoctors = subscribeDoctors((docs) => {
      if (!active) return;
      setDoctors(docs || []);
      setLoadedFlags((prev) => (prev.doctors ? prev : { ...prev, doctors: true }));
    });

    const unsubStock = subscribeStockItems((items) => {
      if (!active) return;
      setStockItems(items || []);
      setLoadedFlags((prev) => (prev.stock ? prev : { ...prev, stock: true }));
    });

    fetchBatchDeleteLedger().then((entries) => {
      if (active) setBatchDeletes(entries);
    });

    return () => {
      active = false;
      unsubCollection();
      unsubSelling();
      unsubPayments();
      unsubDoctors();
      unsubStock();
    };
  }, [isAuthenticated]);

  const isLoading = !(
    loadedFlags.collection &&
    loadedFlags.selling &&
    loadedFlags.payments &&
    loadedFlags.doctors &&
    loadedFlags.stock
  );

  const availableFys = useMemo(
    () => getAvailableFinancialYears({ collectionBills, sellingBills, payments }),
    [collectionBills, sellingBills, payments]
  );

  const availableSuppliers = useMemo(
    () => getAvailableSuppliers({ collectionBills, stockItems }),
    [collectionBills, stockItems]
  );

  const snapshot = useMemo(
    () =>
      buildAnalyticsSnapshot({
        collectionBills,
        sellingBills,
        payments,
        doctors,
        stockItems,
        batchDeletes,
        filter,
        supplier,
        profitBasis,
        lowMarginThreshold,
        compare,
      }),
    [
      collectionBills,
      sellingBills,
      payments,
      doctors,
      stockItems,
      batchDeletes,
      filter,
      supplier,
      profitBasis,
      lowMarginThreshold,
      compare,
    ]
  );

  const value = useMemo(
    () => ({
      collectionBills,
      sellingBills,
      payments,
      doctors,
      stockItems,
      batchDeletes,
      isLoading,
      availableFys,
      availableSuppliers,
      snapshot,
      refreshBatchDeletes,
    }),
    [
      collectionBills,
      sellingBills,
      payments,
      doctors,
      stockItems,
      batchDeletes,
      isLoading,
      availableFys,
      availableSuppliers,
      snapshot,
      refreshBatchDeletes,
    ]
  );

  return (
    <AnalyticsDataContext.Provider value={value}>
      {children}
    </AnalyticsDataContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAnalyticsData() {
  const ctx = useContext(AnalyticsDataContext);
  if (!ctx) {
    throw new Error('useAnalyticsData must be used inside an AnalyticsDataProvider');
  }
  return ctx;
}
