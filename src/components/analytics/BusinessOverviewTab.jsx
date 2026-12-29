import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  Receipt,
  IndianRupee,
  Wallet,
  ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import { formatCurrency } from '../../utils/calculations';
import { usePeriodFilter } from '../../context/PeriodFilterContext';
import { ChartCard, KpiCard, DarkChartTooltip } from './ChartCard';
import MonthlyTrendChart from './MonthlyTrendChart';
import { CHART_COLORS, PAYMENT_MODE_COLORS } from './chartColors';

export default function BusinessOverviewTab({ snapshot, isLoading }) {
  const { month, setMonth, profitBasis, isSupplierFiltered, supplier } = usePeriodFilter();
  const [showProfitLine, setShowProfitLine] = useState(true);

  const { totals, comparison, monthly, receivables, activeDoctors, suppliers, medicines, paymentModes } = snapshot;
  const deltas = comparison?.deltas;

  const topDoctors = activeDoctors.slice(0, 5);
  const topMedicines = [...medicines].filter((m) => m.outwardQty > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const topSuppliers = [...suppliers].filter((s) => s.purchaseTotal > 0).slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Focused 4-Card Executive KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Net Doctor Sales"
          value={formatCurrency(totals.salesNet)}
          sublabel={`${totals.salesDeals} deals · ${totals.activeDoctorsCount} doctors`}
          icon={TrendingUp}
          delta={deltas?.salesNet}
          loading={isLoading}
        />
        <KpiCard
          label="Total Purchases"
          value={formatCurrency(totals.purchasesGrandTotal)}
          sublabel={`${totals.purchaseBills} bills · ${totals.purchaseUnits.toLocaleString('en-IN')} units`}
          icon={Receipt}
          delta={deltas?.purchasesGrandTotal}
          invertDelta
          loading={isLoading}
        />
        <KpiCard
          label={`Net Profit (${profitBasis === 'ex_gst' ? 'Ex-GST' : 'Incl-GST'})`}
          value={totals.matchedRevenue > 0 ? formatCurrency(totals.netProfit) : '—'}
          valueClassName={totals.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}
          sublabel={totals.marginPct !== null ? `${totals.marginPct.toFixed(1)}% margin` : 'No matched sales'}
          icon={IndianRupee}
          delta={deltas?.netProfit}
          loading={isLoading}
        />
        <KpiCard
          label="Payments Collected"
          value={isSupplierFiltered ? 'N/A' : formatCurrency(totals.collected)}
          valueClassName={isSupplierFiltered ? 'text-zinc-500' : 'text-purple-400'}
          sublabel={
            isSupplierFiltered
              ? `Account-level (clear ${supplier})`
              : `${totals.paymentCount} receipts${totals.collectionEfficiencyPct !== null ? ` · ${totals.collectionEfficiencyPct.toFixed(0)}% efficiency` : ''}`
          }
          icon={Wallet}
          delta={isSupplierFiltered ? null : deltas?.collected}
          loading={isLoading}
        />
      </div>

      {/* Main 12-Month Trend Chart */}
      <ChartCard
        title="Monthly Business Performance (Apr → Mar)"
        subtitle="Click any month bar to filter."
        action={
          <button
            type="button"
            onClick={() => setShowProfitLine((p) => !p)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              showProfitLine
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200'
            }`}
          >
            {showProfitLine ? 'Profit On' : 'Profit Off'}
          </button>
        }
      >
        <MonthlyTrendChart
          data={monthly}
          height={290}
          selectedMonth={month}
          onSelectMonth={(calMonth) => setMonth(calMonth)}
          bars={[
            { dataKey: 'purchases', name: 'Purchases', color: CHART_COLORS.purchases },
            { dataKey: 'salesNet', name: 'Net Sales', color: CHART_COLORS.sales },
            ...(isSupplierFiltered ? [] : [{ dataKey: 'collected', name: 'Collected', color: CHART_COLORS.collected }]),
          ]}
          lines={
            showProfitLine
              ? [{ dataKey: 'netProfit', name: 'Net Profit', color: CHART_COLORS.profit, yAxisId: 'left', strokeWidth: 2.5 }]
              : []
          }
        />
      </ChartCard>

      {/* Receivables Roll-Forward + Payment Mode Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard
          title="Receivables Roll-Forward"
          subtitle={
            isSupplierFiltered
              ? `Account-level ledger (payments are not split by ${supplier}).`
              : 'Opening Due + Period Billed − Collected = Closing Due'
          }
          className="lg:col-span-2"
        >
          {isSupplierFiltered ? (
            <div className="h-28 flex items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 text-xs text-zinc-400 text-center px-4">
              Doctor receivables are tracked per doctor account. Clear the <strong className="mx-1 text-orange-300">{supplier}</strong> filter to view Opening &amp; Closing Dues.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Opening Due</span>
                <div className="text-base font-bold font-mono text-zinc-200 mt-1">{formatCurrency(receivables.openingDue)}</div>
              </div>
              <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">+ Billed</span>
                <div className="text-base font-bold font-mono text-blue-300 mt-1">{formatCurrency(receivables.periodBilled)}</div>
              </div>
              <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">− Collected</span>
                <div className="text-base font-bold font-mono text-purple-300 mt-1">{formatCurrency(receivables.periodCollected)}</div>
              </div>
              <div className="bg-amber-500/5 border border-amber-500/25 rounded-xl p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">= Closing Due</span>
                <div className="text-base font-bold font-mono text-amber-300 mt-1">{formatCurrency(receivables.closingDue)}</div>
              </div>
            </div>
          )}
        </ChartCard>

        <ChartCard title="Payment Mode Split" subtitle={`${totals.paymentCount} receipts`}>
          {paymentModes.length === 0 ? (
            <div className="h-32 flex items-center justify-center text-xs text-zinc-500 text-center px-4">
              {isSupplierFiltered
                ? 'Payments are account-level (not per supplier).'
                : 'No payments in this period.'}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="w-28 h-28 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentModes}
                      dataKey="amount"
                      nameKey="mode"
                      innerRadius={28}
                      outerRadius={48}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {paymentModes.map((entry, idx) => (
                        <Cell key={entry.mode} fill={PAYMENT_MODE_COLORS[idx % PAYMENT_MODE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<DarkChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                {paymentModes.map((m, idx) => (
                  <div key={m.mode} className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-1.5 text-zinc-300 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: PAYMENT_MODE_COLORS[idx % PAYMENT_MODE_COLORS.length] }}
                      />
                      <span className="truncate">{m.mode}</span>
                    </span>
                    <span className="font-mono font-semibold text-zinc-100 shrink-0">
                      {formatCurrency(m.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartCard>
      </div>

      {/* Top 5 Scorecards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard
          title="Top 5 Doctors"
          action={
            <Link to="/analytics/doctors" className="text-[11px] font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1">
              All <ArrowRight className="h-3 w-3" />
            </Link>
          }
        >
          {topDoctors.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">No sales in this period.</p>
          ) : (
            <div className="space-y-2">
              {topDoctors.map((d, i) => (
                <div key={d.key} className="flex items-center justify-between text-xs gap-2">
                  <span className="text-zinc-200 truncate">
                    <span className="text-zinc-500 font-mono mr-1.5">{i + 1}.</span>
                    {d.name}
                    <span className="text-[10px] text-zinc-500 font-mono ml-1.5">({d.deals})</span>
                  </span>
                  <span className="font-mono text-blue-300 font-bold shrink-0">{formatCurrency(d.netSales)}</span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="Top 5 Medicines"
          action={
            <Link to="/analytics/stock" className="text-[11px] font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1">
              All <ArrowRight className="h-3 w-3" />
            </Link>
          }
        >
          {topMedicines.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">No medicines sold in this period.</p>
          ) : (
            <div className="space-y-2">
              {topMedicines.map((m, i) => (
                <div key={m.key} className="flex items-center justify-between text-xs gap-2">
                  <span className="text-zinc-200 truncate">
                    <span className="text-zinc-500 font-mono mr-1.5">{i + 1}.</span>
                    {m.displayName}
                    <span className="text-[10px] text-zinc-500 font-mono ml-1.5">({m.outwardQty}u)</span>
                  </span>
                  <span className="font-mono text-zinc-100 font-bold shrink-0">{formatCurrency(m.revenue)}</span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="Top 5 Suppliers"
          action={
            <Link to="/collection_bill" className="text-[11px] font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1">
              Bills <ArrowRight className="h-3 w-3" />
            </Link>
          }
        >
          {topSuppliers.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">No purchases in this period.</p>
          ) : (
            <div className="space-y-2">
              {topSuppliers.map((s, i) => (
                <div key={s.name} className="flex items-center justify-between text-xs gap-2">
                  <span className="text-zinc-200 truncate">
                    <span className="text-zinc-500 font-mono mr-1.5">{i + 1}.</span>
                    {s.name}
                    <span className="text-[10px] text-zinc-500 font-mono ml-1.5">({s.purchaseBills})</span>
                  </span>
                  <span className="font-mono text-orange-300 font-bold shrink-0">{formatCurrency(s.purchaseTotal)}</span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
