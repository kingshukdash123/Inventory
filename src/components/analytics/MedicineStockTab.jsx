import { useState, useMemo } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Package,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { formatCurrency } from '../../utils/calculations';
import { usePeriodFilter } from '../../context/PeriodFilterContext';
import { ChartCard, KpiCard, DarkChartTooltip } from './ChartCard';
import MonthlyTrendChart from './MonthlyTrendChart';
import { CHART_COLORS, EXPIRY_COLORS, formatAxisCompact } from './chartColors';

export default function MedicineStockTab({ snapshot, isLoading, searchQuery = '' }) {
  const { month, setMonth, profitBasis } = usePeriodFilter();
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'fast' | 'dead' | 'low' | 'nearexpiry' | 'loss'

  const { totals, monthly, medicines, stockSnapshot } = snapshot;
  const q = (searchQuery || '').trim().toLowerCase();

  const filteredMedicines = useMemo(() => {
    return medicines
      .filter((m) => {
        if (q && !m.displayName.toLowerCase().includes(q) && !m.suppliers.some((s) => s.toLowerCase().includes(q))) {
          return false;
        }
        if (filterMode === 'fast') return m.outwardQty > 0;
        if (filterMode === 'dead') return m.isDeadStock;
        if (filterMode === 'low') return m.isLowStock;
        if (filterMode === 'nearexpiry') return m.isNearExpiry;
        if (filterMode === 'loss') return m.isLoss;
        return true;
      })
      .sort((a, b) => {
        if (filterMode === 'dead') return b.liveValueNett - a.liveValueNett;
        if (filterMode === 'fast') return b.outwardQty - a.outwardQty;
        if (filterMode === 'loss') return a.netProfit - b.netProfit;
        return b.revenue - a.revenue || b.liveValueNett - a.liveValueNett;
      });
  }, [medicines, q, filterMode]);

  const deadStockCount = useMemo(() => medicines.filter((m) => m.isDeadStock).length, [medicines]);
  const lossCount = useMemo(() => medicines.filter((m) => m.isLoss).length, [medicines]);

  return (
    <div className="space-y-5">
      {/* KPI Strip: Period Flow vs Current Snapshot clearly labeled */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Period Inward Qty"
          value={totals.stockInUnits.toLocaleString('en-IN')}
          sublabel={`From ${totals.purchaseBills} purchase bills`}
          icon={ArrowDownToLine}
          valueClassName="text-emerald-400"
          loading={isLoading}
        />
        <KpiCard
          label="Period Outward Qty"
          value={totals.stockOutUnits.toLocaleString('en-IN')}
          sublabel={`Net flow: ${totals.stockNetUnits >= 0 ? '+' : ''}${totals.stockNetUnits.toLocaleString('en-IN')} units`}
          icon={ArrowUpFromLine}
          valueClassName="text-cyan-300"
          loading={isLoading}
        />
        <KpiCard
          label="Live Stock Value (Snapshot)"
          value={formatCurrency(profitBasis === 'ex_gst' ? stockSnapshot.valueTaxable : stockSnapshot.valueNett)}
          sublabel={`${stockSnapshot.totalUnits.toLocaleString('en-IN')} units · MRP ${formatCurrency(stockSnapshot.valueMrp)}`}
          icon={Package}
          loading={isLoading}
        />
        <KpiCard
          label="Expiry Risk ≤6m (Snapshot)"
          value={formatCurrency(stockSnapshot.expiryWriteOffRisk)}
          valueClassName={stockSnapshot.expiryWriteOffRisk > 0 ? 'text-rose-400' : 'text-emerald-400'}
          sublabel={`${stockSnapshot.nearExpiryCount} batches (${stockSnapshot.expiredCount} expired)`}
          icon={AlertTriangle}
          loading={isLoading}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard
          title="Monthly Stock Movement (Units)"
          subtitle="Inward (purchased) vs Outward (sold) strictly by invoiceDate. Click bar to filter."
          className="lg:col-span-2"
        >
          <MonthlyTrendChart
            data={monthly}
            height={250}
            selectedMonth={month}
            onSelectMonth={(calMonth) => setMonth(calMonth)}
            yAxisFormatter={(v) => String(Math.round(v))}
            valueFormatter={(val) => `${Number(val || 0).toLocaleString('en-IN')} units`}
            bars={[
              { dataKey: 'stockInUnits', name: 'Inward Units', color: CHART_COLORS.inward },
              { dataKey: 'stockOutUnits', name: 'Outward Units', color: CHART_COLORS.outward },
            ]}
          />
        </ChartCard>

        <ChartCard
          title="Expiry Value Ladder (Snapshot)"
          subtitle={`Capital at cost (${profitBasis === 'ex_gst' ? 'Ex-GST' : 'Incl-GST'})`}
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stockSnapshot.expiryLadder.filter((b) => b.key !== 'unknown' || b.units > 0)}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 6, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#a1a1aa', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatAxisCompact}
                />
                <YAxis type="category" dataKey="label" tick={{ fill: '#e4e4e7', fontSize: 11 }} width={82} axisLine={false} tickLine={false} />
                <Tooltip content={<DarkChartTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar
                  dataKey={profitBasis === 'ex_gst' ? 'valueTaxable' : 'valueNett'}
                  name="Stock Cost"
                  radius={[0, 4, 4, 0]}
                  maxBarSize={22}
                >
                  {stockSnapshot.expiryLadder
                    .filter((b) => b.key !== 'unknown' || b.units > 0)
                    .map((entry) => (
                      <Cell key={entry.key} fill={EXPIRY_COLORS[entry.key] || '#71717a'} />
                    ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Manual Adjustments Note from stock_ledger */}
      {stockSnapshot.manualAdjustments.deletedBatchesCount > 0 && (
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-300">
          <Trash2 className="h-3.5 w-3.5 text-rose-400 shrink-0" />
          <span>
            Manual Adjustments in Period: <strong className="font-mono">{stockSnapshot.manualAdjustments.deletedBatchesCount}</strong> batch deletions (<strong className="font-mono">{stockSnapshot.manualAdjustments.deletedUnitsTotal}</strong> units removed via stock ledger).
          </span>
        </div>
      )}

      {/* Unified Medicine Table */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-3.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2.5 bg-zinc-900/80">
          <div className="flex flex-wrap items-center bg-zinc-950 border border-zinc-800 p-1 rounded-xl gap-0.5">
            {[
              { id: 'all', label: `All (${medicines.length})` },
              { id: 'fast', label: 'Fast Moving' },
              { id: 'dead', label: `Dead Stock (${deadStockCount})` },
              { id: 'low', label: `Low Stock (${stockSnapshot.lowStockCount})` },
              { id: 'nearexpiry', label: `Near Expiry (${stockSnapshot.nearExpiryCount})` },
              { id: 'loss', label: `Loss (${lossCount})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterMode(t.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  filterMode === t.id
                    ? 'bg-zinc-100 text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-xs text-left min-w-[1060px]">
            <thead className="bg-zinc-950 sticky top-0 z-10 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-3 px-3">Medicine</th>
                <th className="py-3 px-3 text-center">Inward</th>
                <th className="py-3 px-3 text-center">Outward</th>
                <th className="py-3 px-3 text-center">Net Flow</th>
                <th className="py-3 px-3 text-center">Live Stock</th>
                <th className="py-3 px-3 text-center">Doctors</th>
                <th className="py-3 px-3 text-right">Avg Cost</th>
                <th className="py-3 px-3 text-right">Avg Sell</th>
                <th className="py-3 px-3 text-right">Revenue</th>
                <th className="py-3 px-3 text-right">Profit</th>
                <th className="py-3 px-3 text-center">Expiry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 font-mono">
              {filteredMedicines.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-zinc-500 font-sans">
                    No medicines match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredMedicines.map((m) => (
                  <tr
                    key={m.key}
                    className={`hover:bg-zinc-800/40 ${m.isNearExpiry ? 'bg-rose-950/15' : ''}`}
                  >
                    <td className="py-3 px-3 font-sans">
                      <div className="font-semibold text-zinc-100 flex items-center gap-1.5">
                        <span className="truncate max-w-[200px]">{m.displayName}</span>
                        {m.isDeadStock && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">
                            DEAD
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate max-w-[220px]">
                        {m.suppliers.join(', ') || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center text-emerald-400">{m.inwardQty}</td>
                    <td className="py-3 px-3 text-center text-cyan-300">{m.outwardQty}</td>
                    <td className={`py-3 px-3 text-center font-semibold ${m.netFlow > 0 ? 'text-emerald-300' : m.netFlow < 0 ? 'text-amber-300' : 'text-zinc-500'}`}>
                      {m.netFlow > 0 ? `+${m.netFlow}` : m.netFlow}
                    </td>
                    <td className={`py-3 px-3 text-center font-bold ${m.liveStock === 0 ? 'text-zinc-500' : m.isLowStock ? 'text-amber-400' : 'text-zinc-100'}`}>
                      {m.liveStock}
                    </td>
                    <td className="py-3 px-3 text-center text-zinc-300">{m.doctorsBuyingCount}</td>
                    <td className="py-3 px-3 text-right text-zinc-400">
                      {m.avgCostRate > 0 ? formatCurrency(m.avgCostRate) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-200">
                      {m.avgSellRate > 0 ? formatCurrency(m.avgSellRate) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-zinc-100">
                      {formatCurrency(m.revenue)}
                    </td>
                    <td className={`py-3 px-3 text-right font-semibold ${m.matchedRevenue === 0 ? 'text-zinc-500' : m.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {m.matchedRevenue > 0 ? formatCurrency(m.netProfit) : '—'}
                    </td>
                    <td className={`py-3 px-3 text-center whitespace-nowrap ${m.isNearExpiry ? 'text-rose-400 font-bold' : 'text-zinc-400'}`}>
                      {m.nearestExpiry || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
