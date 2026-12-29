import { Calendar, ChevronDown, RotateCcw, Building2, X } from 'lucide-react';
import { FY_MONTHS, FY_QUARTERS, formatFyLabel, getCurrentFyStartYear } from '../../utils/fiscalYear';
import { usePeriodFilter } from '../../context/PeriodFilterContext';
import { useAnalyticsData } from '../../context/AnalyticsDataContext';

export default function PeriodFilterBar({
  availableFys = [],
  availableSuppliers = null,
  showMonths = true,
  showQuarters = true,
  showSupplier = true,
  showProfitBasis = false,
  rightSlot = null,
  compact = false,
}) {
  const {
    fy,
    month,
    quarter,
    supplier,
    isSupplierFiltered,
    profitBasis,
    periodLabel,
    setFy,
    setMonth,
    setQuarter,
    setSupplier,
    setProfitBasis,
    resetToCurrentFy,
  } = usePeriodFilter();

  const analyticsCtx = useAnalyticsData();
  const supplierOptions = Array.isArray(availableSuppliers)
    ? availableSuppliers
    : analyticsCtx?.availableSuppliers || [];

  const currentFy = String(getCurrentFyStartYear());
  const isDefault = fy === currentFy && month === 'ALL' && quarter === 'ALL' && !isSupplierFiltered;
  const isAllFy = fy === 'ALL';

  const fyOptions =
    availableFys && availableFys.length > 0
      ? availableFys
      : [getCurrentFyStartYear()];

  return (
    <div
      className={`bg-zinc-900/70 border border-zinc-800/80 rounded-2xl ${
        compact ? 'p-2.5 space-y-2' : 'p-3 sm:p-3.5 space-y-2.5'
      }`}
    >
      {/* Top Row: FY Select + Quarters + Toggles + Right Slot */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* FY Dropdown */}
          <div className="relative flex items-center bg-zinc-950 border border-zinc-700/80 rounded-xl pl-2.5 pr-2 py-1.5">
            <Calendar className="h-3.5 w-3.5 text-zinc-400 mr-1.5 shrink-0" />
            <select
              value={fy}
              onChange={(e) => setFy(e.target.value)}
              className="bg-transparent text-xs font-bold text-zinc-100 focus:outline-none cursor-pointer pr-5 appearance-none"
              aria-label="Select Financial Year"
            >
              <option value="ALL" className="bg-zinc-900 text-zinc-100">
                All FY (Lifetime)
              </option>
              {fyOptions.map((startYear) => (
                <option
                  key={startYear}
                  value={String(startYear)}
                  className="bg-zinc-900 text-zinc-100"
                >
                  {formatFyLabel(startYear)}
                </option>
              ))}
            </select>
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400 pointer-events-none absolute right-2" />
          </div>

          {/* Supplier Company Filter Dropdown */}
          {showSupplier && (
            <div className="flex items-center gap-1">
              <div
                className={`relative flex items-center border rounded-xl pl-2.5 pr-2 py-1.5 transition-all ${
                  isSupplierFiltered
                    ? 'bg-orange-500/15 border-orange-500/50 text-orange-100'
                    : 'bg-zinc-950 border-zinc-700/80 hover:border-zinc-600'
                }`}
              >
                <Building2
                  className={`h-3.5 w-3.5 mr-1.5 shrink-0 ${
                    isSupplierFiltered ? 'text-orange-400' : 'text-zinc-400'
                  }`}
                />
                <select
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="bg-transparent text-xs font-bold text-zinc-100 focus:outline-none cursor-pointer pr-5 appearance-none max-w-[180px] truncate"
                  aria-label="Filter by Supplier Company"
                >
                  <option value="ALL" className="bg-zinc-900 text-zinc-100">
                    All Suppliers ({supplierOptions.length})
                  </option>
                  {supplierOptions.map((supName) => (
                    <option
                      key={supName}
                      value={supName}
                      className="bg-zinc-900 text-zinc-100"
                    >
                      {supName}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className={`h-3.5 w-3.5 pointer-events-none absolute right-2 ${
                    isSupplierFiltered ? 'text-orange-300' : 'text-zinc-400'
                  }`}
                />
              </div>
              {isSupplierFiltered && (
                <button
                  type="button"
                  onClick={() => setSupplier('ALL')}
                  className="p-1.5 rounded-lg text-orange-300 hover:text-white bg-orange-500/10 hover:bg-orange-500/25 border border-orange-500/30 transition-colors cursor-pointer"
                  title="Clear supplier filter"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Quarter Pills */}
          {showQuarters && (
            <div className="flex items-center bg-zinc-950 border border-zinc-800 p-0.5 rounded-xl">
              <button
                type="button"
                disabled={isAllFy}
                onClick={() => {
                  setQuarter('ALL');
                  setMonth('ALL');
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  !isAllFy && quarter === 'ALL' && month === 'ALL'
                    ? 'bg-zinc-100 text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Full FY
              </button>
              {FY_QUARTERS.map((q) => (
                <button
                  key={q.quarter}
                  type="button"
                  disabled={isAllFy}
                  onClick={() => setQuarter(q.quarter)}
                  title={q.label}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    !isAllFy && quarter === q.quarter
                      ? 'bg-zinc-100 text-zinc-950 font-bold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {q.short}
                </button>
              ))}
            </div>
          )}

          {/* Reset button when away from default current FY */}
          {!isDefault && (
            <button
              type="button"
              onClick={resetToCurrentFy}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 border border-zinc-800 transition-colors cursor-pointer"
              title="Reset to Current FY"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Current FY</span>
            </button>
          )}
        </div>

        {/* Right controls: Profit Basis, Compare, Custom Slot */}
        <div className="flex flex-wrap items-center gap-2">
          {showProfitBasis && (
            <div
              className="flex items-center bg-zinc-950 border border-zinc-800 p-0.5 rounded-xl"
              title="Ex-GST = accounting trading profit; Incl-GST = cash margin"
            >
              <button
                type="button"
                onClick={() => setProfitBasis('ex_gst')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  profitBasis === 'ex_gst'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                Ex-GST
              </button>
              <button
                type="button"
                onClick={() => setProfitBasis('incl_gst')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  profitBasis === 'incl_gst'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                Incl-GST
              </button>
            </div>
          )}

          {rightSlot}
        </div>
      </div>

      {/* Bottom Row: FY Month Strip (strict Apr -> Mar order) */}
      {showMonths && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            disabled={isAllFy}
            onClick={() => setMonth('ALL')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              !isAllFy && month === 'ALL' && quarter === 'ALL'
                ? 'bg-zinc-800 text-zinc-100 border border-zinc-600'
                : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/60 border border-transparent'
            }`}
          >
            All Months
          </button>
          <div className="h-4 w-px bg-zinc-800 shrink-0" />
          {FY_MONTHS.map((m) => {
            const isSelected = !isAllFy && Number(month) === m.calMonth;
            const inSelectedQuarter =
              !isAllFy && month === 'ALL' && quarter !== 'ALL' && Number(quarter) === m.quarter;
            return (
              <button
                key={m.calMonth}
                type="button"
                disabled={isAllFy}
                onClick={() => setMonth(isSelected ? 'ALL' : m.calMonth)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isSelected
                    ? 'bg-zinc-100 text-zinc-950 font-bold shadow-sm'
                    : inSelectedQuarter
                    ? 'bg-zinc-800/80 text-zinc-200 border border-zinc-700/70'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60 border border-transparent'
                }`}
              >
                {m.short}
              </button>
            );
          })}
          <span className="ml-auto hidden xl:inline text-[10px] font-mono text-zinc-500 shrink-0 pl-2">
            {periodLabel}
            {isSupplierFiltered ? ` · ${supplier}` : ''}
          </span>
        </div>
      )}

      {/* Honest scope notice when a specific supplier company is selected */}
      {isSupplierFiltered && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/25 text-[11px] text-orange-200">
          <span>
            Showing data strictly for supplier <strong>{supplier}</strong> — Purchases, Sales (line-level), Profit, GST &amp; Stock. Doctor payments &amp; all-time dues remain account-level.
          </span>
          <button
            type="button"
            onClick={() => setSupplier('ALL')}
            className="text-[10px] font-bold uppercase tracking-wider text-orange-300 hover:text-white underline cursor-pointer shrink-0"
          >
            Show All
          </button>
        </div>
      )}
    </div>
  );
}
