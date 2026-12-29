import { useState, useMemo } from 'react';
import {
  IndianRupee,
  Tag,
  Sparkles,
  Eye,
  ArrowUpDown,
  X,
  ShoppingCart,
} from 'lucide-react';
import { formatCurrency, formatDate } from '../../utils/calculations';
import { usePeriodFilter } from '../../context/PeriodFilterContext';
import SellingBillDetailModal from '../SellingBillDetailModal';
import {
  ChartCard,
  KpiCard,
  CostSourceBadge,
} from './ChartCard';
import MonthlyTrendChart from './MonthlyTrendChart';
import { CHART_COLORS } from './chartColors';

function sortByConfig(rows, sortConfig) {
  return [...rows].sort((a, b) => {
    const av = a[sortConfig.key];
    const bv = b[sortConfig.key];
    if (typeof av === 'string' || typeof bv === 'string') {
      return sortConfig.dir === 'asc'
        ? String(av || '').localeCompare(String(bv || ''))
        : String(bv || '').localeCompare(String(av || ''));
    }
    const an = av === null || av === undefined ? -Infinity : Number(av);
    const bn = bv === null || bv === undefined ? -Infinity : Number(bv);
    return sortConfig.dir === 'asc' ? an - bn : bn - an;
  });
}

export default function ProfitAnalysisTab({ snapshot, isLoading, searchQuery = '' }) {
  const { month, setMonth, profitBasis, lowMarginThreshold, setLowMarginThreshold } = usePeriodFilter();
  const [viewMode, setViewMode] = useState('lineItem'); // 'lineItem' | 'bill' | 'doctor' | 'medicine'
  const [lineFilter, setLineFilter] = useState('all'); // 'all' | 'profit' | 'loss' | 'low' | 'unmatched'
  const [billFilterNo, setBillFilterNo] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'netProfit', dir: 'desc' });
  const [selectedBill, setSelectedBill] = useState(null);

  const { totals, comparison, costCoverage, monthly, activeDoctors, medicines, bills, lineItems = [], alerts, stockSnapshot } = snapshot;
  const q = (searchQuery || '').trim().toLowerCase();

  const handleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: 'desc' }
    );
  };

  const doctorRows = useMemo(() => {
    const filtered = activeDoctors.filter((d) => !q || d.name.toLowerCase().includes(q));
    return sortByConfig(filtered, sortConfig);
  }, [activeDoctors, q, sortConfig]);

  const medicineRows = useMemo(() => {
    const filtered = medicines.filter(
      (m) => m.outwardQty > 0 && (!q || m.displayName.toLowerCase().includes(q) || m.suppliers.some((s) => s.toLowerCase().includes(q)))
    );
    return sortByConfig(filtered, sortConfig);
  }, [medicines, q, sortConfig]);

  const billRows = useMemo(() => {
    const filtered = bills.filter(
      (b) => !q || b.billNo.toLowerCase().includes(q) || b.doctorName.toLowerCase().includes(q)
    );
    return sortByConfig(filtered, sortConfig);
  }, [bills, q, sortConfig]);

  const lineRows = useMemo(() => {
    const filtered = lineItems.filter((ln) => {
      if (billFilterNo && ln.billNo !== billFilterNo) return false;
      if (q) {
        const hit =
          ln.billNo.toLowerCase().includes(q) ||
          ln.doctorName.toLowerCase().includes(q) ||
          ln.medName.toLowerCase().includes(q) ||
          (ln.batchNo || '').toLowerCase().includes(q) ||
          (ln.supplierName || '').toLowerCase().includes(q) ||
          (ln.purchaseBillNos || []).some((pb) => pb.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (lineFilter === 'profit') return ln.matched && ln.netProfit >= 0;
      if (lineFilter === 'loss') return ln.matched && ln.netProfit < -0.01;
      if (lineFilter === 'low') return ln.matched && ln.marginPct !== null && ln.marginPct >= 0 && ln.marginPct < lowMarginThreshold;
      if (lineFilter === 'unmatched') return !ln.matched;
      return true;
    });
    return sortByConfig(filtered, sortConfig);
  }, [lineItems, billFilterNo, q, lineFilter, lowMarginThreshold, sortConfig]);

  const visibleLineTotals = useMemo(() => {
    const t = lineRows.reduce(
      (acc, ln) => {
        acc.qty += ln.qty;
        acc.grossSell += ln.lineGrossSellAmount;
        acc.fixedDisc += ln.allocatedFixedDisc;
        acc.netSell += ln.lineNetSellAmount;
        if (ln.matched) {
          acc.matchedCount += 1;
          acc.purchaseAmt += ln.linePurchaseAmount;
          acc.matchedNetSell += ln.lineNetSellAmount;
          acc.netProfit += ln.netProfit;
        }
        return acc;
      },
      { qty: 0, purchaseAmt: 0, grossSell: 0, fixedDisc: 0, netSell: 0, matchedNetSell: 0, netProfit: 0, matchedCount: 0 }
    );
    t.marginPct = t.matchedNetSell > 0 ? (t.netProfit / t.matchedNetSell) * 100 : null;
    return t;
  }, [lineRows]);

  const renderSortTh = (label, key, align = 'right') => (
    <th
      className={`py-3 px-3 cursor-pointer hover:text-zinc-100 select-none whitespace-nowrap ${
        align === 'left' ? 'text-left' : align === 'center' ? 'text-center' : 'text-right'
      }`}
      onClick={() => handleSort(key)}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <ArrowUpDown className={`h-3 w-3 ${sortConfig.key === key ? 'text-zinc-100' : 'text-zinc-600'}`} />
      </span>
    </th>
  );

  const hasUnmatched = (costCoverage?.unmatchedRevenue || 0) > 0;

  return (
    <div className="space-y-5">
      {/* Focused 4-Card KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Purchase Cost (Sold Units)"
          value={formatCurrency(totals.costMatched)}
          valueClassName="text-rose-300"
          sublabel={`${snapshot.lineItemsTotals?.matchedQty || 0} matched units sold`}
          icon={ShoppingCart}
          loading={isLoading}
        />
        <KpiCard
          label="Net Profit"
          value={totals.matchedRevenue > 0 ? formatCurrency(totals.netProfit) : '—'}
          valueClassName={totals.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}
          sublabel={
            totals.marginPct !== null
              ? `Margin ${totals.marginPct.toFixed(1)}% · Markup ${(totals.markupPct || 0).toFixed(1)}%`
              : 'No matched sales'
          }
          icon={IndianRupee}
          delta={comparison?.deltas?.netProfit}
          loading={isLoading}
        />
        <KpiCard
          label="Fixed Discounts Given"
          value={formatCurrency(totals.allocatedFixedDiscMatched)}
          valueClassName={totals.allocatedFixedDiscMatched > 0 ? 'text-amber-300' : 'text-zinc-300'}
          sublabel={`Deducted from line profit (${profitBasis === 'ex_gst' ? 'Ex-GST' : 'Incl-GST'})`}
          icon={Tag}
          loading={isLoading}
        />
        <KpiCard
          label="Unrealized Stock Profit"
          value={formatCurrency(stockSnapshot.unrealizedProfit)}
          valueClassName="text-cyan-300"
          sublabel={`Unsold stock · Expiry risk ${formatCurrency(stockSnapshot.expiryWriteOffRisk)}`}
          icon={Sparkles}
          loading={isLoading}
        />
      </div>

      {/* Show unmatched cost warning ONLY when unmatched items exist */}
      {hasUnmatched && (
        <div className="px-3.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>
            <strong className="font-mono">{snapshot.lineItemsTotals?.unmatchedCount || 0}</strong> line item(s) (<strong className="font-mono">{formatCurrency(costCoverage.unmatchedRevenue)}</strong>) have no purchase record and are excluded from profit.
          </span>
          <button
            type="button"
            onClick={() => {
              setViewMode('lineItem');
              setLineFilter('unmatched');
            }}
            className="text-[11px] font-bold text-rose-300 hover:text-white underline cursor-pointer shrink-0"
          >
            Inspect
          </button>
        </div>
      )}

      {/* Monthly Profit + Margin Chart */}
      <ChartCard
        title={`Monthly Revenue vs Cost & Net Profit (${profitBasis === 'ex_gst' ? 'Ex-GST' : 'Incl-GST'})`}
        subtitle="Click any month bar to drill down."
        action={
          <div className="flex items-center gap-2 text-[11px] text-zinc-400">
            <span className="hidden sm:inline">Low margin &lt;</span>
            <input
              type="number"
              min="0"
              max="100"
              value={lowMarginThreshold}
              onChange={(e) => setLowMarginThreshold(e.target.value)}
              className="w-12 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-0.5 text-center font-mono text-zinc-200 text-xs outline-none"
            />
            <span>%</span>
          </div>
        }
      >
        <MonthlyTrendChart
          data={monthly}
          height={265}
          showRightAxis
          selectedMonth={month}
          onSelectMonth={(calMonth) => setMonth(calMonth)}
          bars={[
            { dataKey: 'revenueMatched', name: 'Sell Net', color: CHART_COLORS.sales },
            { dataKey: 'costMatched', name: 'Purchase Cost', color: CHART_COLORS.cogs },
            { dataKey: 'netProfit', name: 'Net Profit', color: CHART_COLORS.profit },
          ]}
          lines={[
            { dataKey: 'marginPct', name: 'Margin %', color: CHART_COLORS.marginPct, yAxisId: 'right', strokeWidth: 2.5 },
          ]}
        />
      </ChartCard>

      {/* Focused 4-Tab Breakdown Table */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-3.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2.5 bg-zinc-900/80">
          <div className="flex flex-wrap items-center bg-zinc-950 border border-zinc-800 p-1 rounded-xl gap-0.5">
            {[
              { id: 'lineItem', label: `By Line Item (${lineItems.length})` },
              { id: 'bill', label: `By Bill (${bills.length})` },
              { id: 'doctor', label: `By Doctor (${activeDoctors.length})` },
              { id: 'medicine', label: `By Medicine (${medicineRows.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setViewMode(tab.id);
                  setSortConfig({ key: 'netProfit', dir: 'desc' });
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  viewMode === tab.id
                    ? 'bg-zinc-100 text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Line-item filter chips */}
        {viewMode === 'lineItem' && (
          <div className="px-3.5 py-2 border-b border-zinc-800/60 bg-zinc-950/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: `All (${lineItems.length})` },
                { id: 'profit', label: 'Profitable' },
                { id: 'loss', label: `Loss (${alerts.lossLines.length})` },
                { id: 'low', label: `Low < ${lowMarginThreshold}% (${alerts.lowMarginLines.length})` },
                ...(hasUnmatched
                  ? [{ id: 'unmatched', label: `Unmatched (${snapshot.lineItemsTotals?.unmatchedCount || 0})` }]
                  : []),
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setLineFilter(chip.id)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                    lineFilter === chip.id
                      ? chip.id === 'loss'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-zinc-800 text-zinc-100 border-zinc-600'
                      : 'text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              {billFilterNo && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  Bill #{billFilterNo}
                  <button
                    type="button"
                    onClick={() => setBillFilterNo('')}
                    className="hover:text-white cursor-pointer"
                    title="Clear bill filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
            <span className="text-[10px] font-mono text-zinc-500">
              Profit = Sell Net − Purchase Amt
            </span>
          </div>
        )}

        <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
          {viewMode === 'lineItem' && (
            <table className="w-full text-xs text-left min-w-[1160px]">
              <thead className="bg-zinc-950 sticky top-0 z-10 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  {renderSortTh('Date', 'dateIso', 'left')}
                  {renderSortTh('Bill', 'billNo', 'left')}
                  {renderSortTh('Doctor', 'doctorName', 'left')}
                  {renderSortTh('Medicine / Batch', 'medName', 'left')}
                  {renderSortTh('Supplier', 'supplierName', 'left')}
                  {renderSortTh('Qty', 'qty', 'center')}
                  {renderSortTh('Purchase Amt', 'linePurchaseAmount')}
                  {renderSortTh('Sell Gross', 'lineGrossSellAmount')}
                  {renderSortTh('Fixed Disc', 'allocatedFixedDisc')}
                  {renderSortTh('Sell Net', 'lineNetSellAmount')}
                  {renderSortTh('Profit', 'netProfit')}
                  {renderSortTh('Margin %', 'marginPct')}
                  <th className="py-3 px-3 text-center">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-mono">
                {lineRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-10 text-center text-zinc-500 font-sans">
                      No line items match the selected filter.
                    </td>
                  </tr>
                ) : (
                  lineRows.map((ln) => (
                    <tr
                      key={ln.lineId}
                      onClick={() => setSelectedBill(ln.rawBill)}
                      className={`hover:bg-zinc-800/40 cursor-pointer ${
                        ln.matched && ln.netProfit < -0.01 ? 'bg-rose-950/20' : !ln.matched ? 'bg-amber-950/10' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 text-zinc-400 whitespace-nowrap">{formatDate(ln.invoiceDate)}</td>
                      <td className="py-2.5 px-3 font-bold text-zinc-200 whitespace-nowrap">{ln.billNo}</td>
                      <td className="py-2.5 px-3 font-sans text-zinc-300 max-w-[140px] truncate">{ln.doctorName}</td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-semibold text-zinc-100 truncate max-w-[180px]">{ln.medName}</div>
                        <div className="text-[9px] text-zinc-500 font-mono">
                          {[ln.batchNo || '—', ln.expiryDate || ''].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-sans text-zinc-400 max-w-[120px] truncate">{ln.supplierName}</td>
                      <td className="py-2.5 px-3 text-center text-zinc-200 font-semibold">{ln.qty}</td>
                      <td className="py-2.5 px-3 text-right">
                        {ln.matched ? (
                          <div>
                            <div className="text-rose-300 font-semibold">{formatCurrency(ln.linePurchaseAmount)}</div>
                            <div className="text-[9px] text-zinc-500">@ {formatCurrency(ln.unitPurchaseCost)}</div>
                          </div>
                        ) : (
                          <span className="text-zinc-500">Unmatched</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="text-zinc-300">{formatCurrency(ln.lineGrossSellAmount)}</div>
                        <div className="text-[9px] text-zinc-500">@ {formatCurrency(ln.unitSellRate)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-300">
                        {ln.allocatedFixedDisc > 0.005 ? `−${formatCurrency(ln.allocatedFixedDisc)}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-blue-300 font-semibold">
                        {formatCurrency(ln.lineNetSellAmount)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-bold ${!ln.matched ? 'text-zinc-500' : ln.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {ln.matched ? formatCurrency(ln.netProfit) : '—'}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-semibold ${ln.marginPct === null ? 'text-zinc-500' : ln.marginPct >= lowMarginThreshold ? 'text-emerald-400' : ln.marginPct >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>
                        {ln.marginPct === null ? '—' : `${ln.marginPct.toFixed(1)}%`}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-0.5">
                          <CostSourceBadge source={ln.costSource} />
                          {ln.purchaseBillNos?.length > 0 && (
                            <span className="text-[9px] text-zinc-500 truncate max-w-[100px]" title={ln.purchaseBillNos.join(', ')}>
                              {ln.purchaseBillNos.join(', ')}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {lineRows.length > 0 && (
                <tfoot className="bg-zinc-950 sticky bottom-0 z-10 border-t-2 border-zinc-700 font-mono text-xs font-bold">
                  <tr>
                    <td colSpan={5} className="py-3 px-3 font-sans text-zinc-200 uppercase tracking-wider text-[10px]">
                      Total ({lineRows.length} lines)
                    </td>
                    <td className="py-3 px-3 text-center text-zinc-100">{visibleLineTotals.qty}</td>
                    <td className="py-3 px-3 text-right text-rose-300">{formatCurrency(visibleLineTotals.purchaseAmt)}</td>
                    <td className="py-3 px-3 text-right text-zinc-300">{formatCurrency(visibleLineTotals.grossSell)}</td>
                    <td className="py-3 px-3 text-right text-amber-300">
                      {visibleLineTotals.fixedDisc > 0.005 ? `−${formatCurrency(visibleLineTotals.fixedDisc)}` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right text-blue-300">
                      <div>{formatCurrency(visibleLineTotals.netSell)}</div>
                      {visibleLineTotals.matchedCount < lineRows.length && (
                        <div className="text-[9px] text-zinc-400 font-normal">
                          Matched: {formatCurrency(visibleLineTotals.matchedNetSell)}
                        </div>
                      )}
                    </td>
                    <td className={`py-3 px-3 text-right ${visibleLineTotals.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatCurrency(visibleLineTotals.netProfit)}
                    </td>
                    <td className={`py-3 px-3 text-right ${visibleLineTotals.marginPct === null ? 'text-zinc-500' : visibleLineTotals.marginPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {visibleLineTotals.marginPct === null ? '—' : `${visibleLineTotals.marginPct.toFixed(1)}%`}
                    </td>
                    <td className="py-3 px-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {viewMode === 'bill' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-950 sticky top-0 z-10 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  {renderSortTh('Bill No', 'billNo', 'left')}
                  {renderSortTh('Date', 'dateIso', 'left')}
                  {renderSortTh('Doctor', 'doctorName', 'left')}
                  {renderSortTh('Grand Total', 'netRevenue')}
                  {renderSortTh('Fixed Disc', 'fixedDiscount')}
                  {renderSortTh('Purchase Amt', 'totalCost')}
                  {renderSortTh('Net Profit', 'netProfit')}
                  {renderSortTh('Margin %', 'marginPct')}
                  <th className="py-3 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-mono">
                {billRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-zinc-500 font-sans">
                      No invoices in this period.
                    </td>
                  </tr>
                ) : (
                  billRows.map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => setSelectedBill(b.rawBill)}
                      className={`hover:bg-zinc-800/40 cursor-pointer ${b.fixedDiscWipeout ? 'bg-amber-950/15' : ''}`}
                    >
                      <td className="py-3 px-3 font-bold text-zinc-200">{b.billNo}</td>
                      <td className="py-3 px-3 text-zinc-400 whitespace-nowrap">{formatDate(b.invoiceDate)}</td>
                      <td className="py-3 px-3 font-sans text-zinc-200 max-w-[180px] truncate">{b.doctorName}</td>
                      <td className="py-3 px-3 text-right text-blue-300 font-semibold">{formatCurrency(b.netRevenue)}</td>
                      <td className="py-3 px-3 text-right text-amber-300">
                        {b.fixedDiscount > 0 ? formatCurrency(b.fixedDiscount) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right text-rose-300">
                        {b.matchedRevenue > 0 ? formatCurrency(b.totalCost) : '—'}
                      </td>
                      <td className={`py-3 px-3 text-right font-bold ${b.matchedRevenue === 0 ? 'text-zinc-500' : b.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {b.matchedRevenue > 0 ? formatCurrency(b.netProfit) : '—'}
                      </td>
                      <td className={`py-3 px-3 text-right font-semibold ${b.marginPct === null ? 'text-zinc-500' : b.marginPct >= lowMarginThreshold ? 'text-emerald-400' : b.marginPct >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>
                        {b.marginPct === null ? '—' : `${b.marginPct.toFixed(1)}%`}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBillFilterNo(b.billNo);
                              setLineFilter('all');
                              setViewMode('lineItem');
                              setSortConfig({ key: 'netProfit', dir: 'desc' });
                            }}
                            className="px-2 py-0.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-sans font-semibold border border-zinc-700 cursor-pointer"
                          >
                            Lines
                          </button>
                          <Eye className="h-3.5 w-3.5 text-zinc-400 inline" />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {viewMode === 'doctor' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-950 sticky top-0 z-10 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  {renderSortTh('Doctor Name', 'name', 'left')}
                  {renderSortTh('Deals', 'deals', 'center')}
                  {renderSortTh('Sell Net', 'matchedRevenue')}
                  {renderSortTh('Purchase Amt', 'costMatched')}
                  {renderSortTh('Fixed Disc', 'fixedDiscount')}
                  {renderSortTh('Net Profit', 'netProfit')}
                  {renderSortTh('Margin %', 'marginPct')}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-mono">
                {doctorRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-zinc-500 font-sans">
                      No doctors with deals in this period.
                    </td>
                  </tr>
                ) : (
                  doctorRows.map((d) => (
                    <tr key={d.key} className="hover:bg-zinc-800/40">
                      <td className="py-3 px-3 font-sans font-semibold text-zinc-100">{d.name}</td>
                      <td className="py-3 px-3 text-center text-zinc-300">{d.deals}</td>
                      <td className="py-3 px-3 text-right text-blue-300">{formatCurrency(d.matchedRevenue)}</td>
                      <td className="py-3 px-3 text-right text-rose-300">{formatCurrency(d.costMatched)}</td>
                      <td className="py-3 px-3 text-right text-amber-300">
                        {d.fixedDiscount > 0 ? formatCurrency(d.fixedDiscount) : '—'}
                      </td>
                      <td className={`py-3 px-3 text-right font-bold ${d.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {d.matchedRevenue > 0 ? formatCurrency(d.netProfit) : '—'}
                      </td>
                      <td className={`py-3 px-3 text-right font-semibold ${d.marginPct === null ? 'text-zinc-500' : d.marginPct >= lowMarginThreshold ? 'text-emerald-400' : d.marginPct >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>
                        {d.marginPct === null ? '—' : `${d.marginPct.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {viewMode === 'medicine' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-950 sticky top-0 z-10 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  {renderSortTh('Medicine', 'displayName', 'left')}
                  {renderSortTh('Qty Sold', 'outwardQty', 'center')}
                  {renderSortTh('Avg Purchase', 'avgCostRate')}
                  {renderSortTh('Avg Sell', 'avgSellRate')}
                  {renderSortTh('Purchase Amt', 'costMatched')}
                  {renderSortTh('Sell Net', 'matchedRevenue')}
                  {renderSortTh('Net Profit', 'netProfit')}
                  {renderSortTh('Margin %', 'marginPct')}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-mono">
                {medicineRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-zinc-500 font-sans">
                      No medicines sold in this period.
                    </td>
                  </tr>
                ) : (
                  medicineRows.map((m) => (
                    <tr key={m.key} className={`hover:bg-zinc-800/40 ${m.isLoss ? 'bg-rose-950/20' : ''}`}>
                      <td className="py-3 px-3 font-sans">
                        <div className="font-semibold text-zinc-100 flex items-center gap-1.5">
                          <span>{m.displayName}</span>
                          {m.isLoss && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold">
                              LOSS
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate max-w-[200px]">
                          {m.suppliers.join(', ') || 'Unknown Supplier'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center text-zinc-300">{m.outwardQty}</td>
                      <td className="py-3 px-3 text-right text-zinc-400">
                        {m.avgCostRate > 0 ? formatCurrency(m.avgCostRate) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right text-zinc-200">{formatCurrency(m.avgSellRate)}</td>
                      <td className="py-3 px-3 text-right text-rose-300">{formatCurrency(m.costMatched)}</td>
                      <td className="py-3 px-3 text-right text-blue-300">{formatCurrency(m.matchedRevenue)}</td>
                      <td className={`py-3 px-3 text-right font-bold ${m.matchedRevenue === 0 ? 'text-zinc-500' : m.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {m.matchedRevenue > 0 ? formatCurrency(m.netProfit) : '—'}
                      </td>
                      <td className={`py-3 px-3 text-right font-semibold ${m.marginPct === null ? 'text-zinc-500' : m.marginPct >= lowMarginThreshold ? 'text-emerald-400' : m.marginPct >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>
                        {m.marginPct === null ? '—' : `${m.marginPct.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <SellingBillDetailModal
        sellingBill={selectedBill}
        isOpen={!!selectedBill}
        onClose={() => setSelectedBill(null)}
      />
    </div>
  );
}
