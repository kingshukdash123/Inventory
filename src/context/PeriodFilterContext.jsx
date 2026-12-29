import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  getCurrentFyStartYear,
  formatPeriodLabel,
  getPeriodFileStamp,
  getPreviousPeriodFilter,
} from '../utils/fiscalYear';

const STORAGE_KEY = 'inventory_analytics_period_v1';

const DEFAULT_STATE = () => ({
  fy: String(getCurrentFyStartYear()), // 'ALL' | '2026' | '2025' ...
  month: 'ALL', // 'ALL' | 1..12
  quarter: 'ALL', // 'ALL' | 1..4
  supplier: 'ALL', // 'ALL' | normalized supplier name
  compare: true,
  profitBasis: 'ex_gst', // 'ex_gst' | 'incl_gst'
  lowMarginThreshold: 5,
});

function loadInitialState() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE();
    const parsed = JSON.parse(raw);
    return {
      fy: parsed.fy !== undefined ? String(parsed.fy) : String(getCurrentFyStartYear()),
      month: parsed.month !== undefined && parsed.month !== 'ALL' ? Number(parsed.month) : 'ALL',
      quarter: parsed.quarter !== undefined && parsed.quarter !== 'ALL' ? Number(parsed.quarter) : 'ALL',
      supplier: parsed.supplier && parsed.supplier !== 'ALL' ? String(parsed.supplier).trim().toUpperCase() : 'ALL',
      compare: true,
      profitBasis: parsed.profitBasis === 'incl_gst' ? 'incl_gst' : 'ex_gst',
      lowMarginThreshold: Number.isFinite(Number(parsed.lowMarginThreshold))
        ? Math.max(0, Math.min(100, Number(parsed.lowMarginThreshold)))
        : 5,
    };
  } catch {
    return DEFAULT_STATE();
  }
}

const PeriodFilterContext = createContext(null);

export function PeriodFilterProvider({ children }) {
  const [state, setState] = useState(loadInitialState);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }, [state]);

  const setFy = useCallback((nextFy) => {
    const val = nextFy === 'ALL' ? 'ALL' : String(nextFy);
    setState((prev) => ({
      ...prev,
      fy: val,
      month: val === 'ALL' ? 'ALL' : prev.month,
      quarter: val === 'ALL' ? 'ALL' : prev.quarter,
    }));
  }, []);

  const setMonth = useCallback((nextMonth) => {
    setState((prev) => {
      if (nextMonth === 'ALL' || nextMonth === null || nextMonth === undefined) {
        return { ...prev, month: 'ALL' };
      }
      const m = Number(nextMonth);
      // Selecting a specific month clears quarter filter (and ensures a valid FY)
      const fy = prev.fy === 'ALL' ? String(getCurrentFyStartYear()) : prev.fy;
      return { ...prev, fy, month: m, quarter: 'ALL' };
    });
  }, []);

  const setQuarter = useCallback((nextQuarter) => {
    setState((prev) => {
      if (nextQuarter === 'ALL' || nextQuarter === null || nextQuarter === undefined) {
        return { ...prev, quarter: 'ALL' };
      }
      const q = Number(nextQuarter);
      const fy = prev.fy === 'ALL' ? String(getCurrentFyStartYear()) : prev.fy;
      return { ...prev, fy, quarter: q, month: 'ALL' };
    });
  }, []);

  const setCompare = useCallback((val) => {
    setState((prev) => ({
      ...prev,
      compare: typeof val === 'function' ? Boolean(val(prev.compare)) : Boolean(val),
    }));
  }, []);

  const setProfitBasis = useCallback((basis) => {
    setState((prev) => ({
      ...prev,
      profitBasis: basis === 'incl_gst' ? 'incl_gst' : 'ex_gst',
    }));
  }, []);

  const setLowMarginThreshold = useCallback((threshold) => {
    const n = Number(threshold);
    if (!Number.isFinite(n)) return;
    setState((prev) => ({
      ...prev,
      lowMarginThreshold: Math.max(0, Math.min(100, n)),
    }));
  }, []);

  const setSupplier = useCallback((nextSupplier) => {
    const trimmed = String(nextSupplier || 'ALL').trim().toUpperCase().replace(/\s+/g, ' ');
    setState((prev) => ({
      ...prev,
      supplier: !trimmed || trimmed === 'ALL' ? 'ALL' : trimmed,
    }));
  }, []);

  const resetToCurrentFy = useCallback(() => {
    setState((prev) => ({
      ...prev,
      fy: String(getCurrentFyStartYear()),
      month: 'ALL',
      quarter: 'ALL',
      supplier: 'ALL',
    }));
  }, []);

  const value = useMemo(() => {
    const filter = {
      fy: state.fy === 'ALL' ? 'ALL' : Number(state.fy),
      month: state.month,
      quarter: state.quarter,
    };
    const prevFilter = getPreviousPeriodFilter(filter);
    const isSupplierFiltered = state.supplier !== 'ALL';
    const baseStamp = getPeriodFileStamp(filter);
    const supplierSlug = isSupplierFiltered
      ? `_${state.supplier.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`
      : '';
    return {
      ...state,
      filter,
      prevFilter,
      isSupplierFiltered,
      periodLabel: formatPeriodLabel(filter),
      prevPeriodLabel: prevFilter ? formatPeriodLabel(prevFilter) : null,
      fileStamp: `${baseStamp}${supplierSlug}`,
      setFy,
      setMonth,
      setQuarter,
      setSupplier,
      setCompare,
      setProfitBasis,
      setLowMarginThreshold,
      resetToCurrentFy,
    };
  }, [
    state,
    setFy,
    setMonth,
    setQuarter,
    setSupplier,
    setCompare,
    setProfitBasis,
    setLowMarginThreshold,
    resetToCurrentFy,
  ]);

  return (
    <PeriodFilterContext.Provider value={value}>
      {children}
    </PeriodFilterContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePeriodFilter() {
  const ctx = useContext(PeriodFilterContext);
  if (!ctx) {
    throw new Error('usePeriodFilter must be used inside a PeriodFilterProvider');
  }
  return ctx;
}
