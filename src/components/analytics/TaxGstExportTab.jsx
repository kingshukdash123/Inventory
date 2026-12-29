import { Receipt, TrendingUp, Scale, AlertCircle } from 'lucide-react';
import { formatCurrency, formatDate } from '../../utils/calculations';
import { usePeriodFilter } from '../../context/PeriodFilterContext';
import { ChartCard, KpiCard } from './ChartCard';
import MonthlyTrendChart from './MonthlyTrendChart';
import { CHART_COLORS } from './chartColors';

export default function TaxGstExportTab({ snapshot, isLoading }) {
  const { month, setMonth } = usePeriodFilter();
  const { gst, alerts } = snapshot;

  return (
    <div className="space-y-5">
      {/* GST Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <KpiCard
          label="Input GST Credit (Purchases)"
          value={formatCurrency(gst.inputTotal)}
          sublabel={`Taxable ${formatCurrency(gst.inputTaxable)} · C: ${formatCurrency(gst.inputCgst)} | S: ${formatCurrency(gst.inputSgst)}`}
          icon={Receipt}
          valueClassName="text-cyan-300"
          loading={isLoading}
        />
        <KpiCard
          label="Output GST Liability (Sales)"
          value={formatCurrency(gst.outputTotal)}
          sublabel={`Taxable ${formatCurrency(gst.outputTaxable)} · C: ${formatCurrency(gst.outputCgst)} | S: ${formatCurrency(gst.outputSgst)}`}
          icon={TrendingUp}
          valueClassName="text-zinc-100"
          loading={isLoading}
        />
        <KpiCard
          label={gst.netTotal >= 0 ? 'Net GST Payable' : 'Net ITC Carry-Forward'}
          value={formatCurrency(Math.abs(gst.netTotal))}
          sublabel={`C: ${formatCurrency(gst.netCgst)} | S: ${formatCurrency(gst.netSgst)}`}
          icon={Scale}
          valueClassName={gst.netTotal >= 0 ? 'text-amber-300' : 'text-emerald-400'}
          loading={isLoading}
        />
      </div>

      {/* Monthly GST Chart */}
      <ChartCard
        title="Monthly Input vs Output GST (Apr → Mar)"
        subtitle="Click any month to filter tax tables."
      >
        <MonthlyTrendChart
          data={gst.monthlyGst}
          height={250}
          selectedMonth={month}
          onSelectMonth={(calMonth) => setMonth(calMonth)}
          bars={[
            { dataKey: 'inputGst', name: 'Input GST', color: CHART_COLORS.inputGst },
            { dataKey: 'outputGst', name: 'Output GST', color: CHART_COLORS.outputGst },
          ]}
          lines={[
            { dataKey: 'netGst', name: 'Net Payable', color: CHART_COLORS.netGst, yAxisId: 'left', strokeWidth: 2.5 },
          ]}
        />
      </ChartCard>

      {/* GST Slab Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Input GST by Rate Slab" subtitle="From published collection bills">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left font-mono">
              <thead className="bg-zinc-950 text-[10px] uppercase text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2 px-3">Slab</th>
                  <th className="py-2 px-3 text-right">Taxable</th>
                  <th className="py-2 px-3 text-right">CGST</th>
                  <th className="py-2 px-3 text-right">SGST</th>
                  <th className="py-2 px-3 text-right">Total GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {gst.inputSlabs.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-zinc-500 font-sans">No purchases in period.</td></tr>
                ) : (
                  gst.inputSlabs.map((s) => (
                    <tr key={s.label}>
                      <td className="py-2 px-3 text-zinc-200 font-semibold">{s.label}</td>
                      <td className="py-2 px-3 text-right text-zinc-300">{formatCurrency(s.taxable)}</td>
                      <td className="py-2 px-3 text-right text-zinc-400">{formatCurrency(s.cgst)}</td>
                      <td className="py-2 px-3 text-right text-zinc-400">{formatCurrency(s.sgst)}</td>
                      <td className="py-2 px-3 text-right text-cyan-300 font-bold">{formatCurrency(s.totalGst)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </ChartCard>

        <ChartCard title="Output GST by Rate Slab" subtitle="From published doctor selling bills">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left font-mono">
              <thead className="bg-zinc-950 text-[10px] uppercase text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2 px-3">Slab</th>
                  <th className="py-2 px-3 text-right">Taxable</th>
                  <th className="py-2 px-3 text-right">CGST</th>
                  <th className="py-2 px-3 text-right">SGST</th>
                  <th className="py-2 px-3 text-right">Total GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {gst.outputSlabs.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-zinc-500 font-sans">No sales in period.</td></tr>
                ) : (
                  gst.outputSlabs.map((s) => (
                    <tr key={s.label}>
                      <td className="py-2 px-3 text-zinc-200 font-semibold">{s.label}</td>
                      <td className="py-2 px-3 text-right text-zinc-300">{formatCurrency(s.taxable)}</td>
                      <td className="py-2 px-3 text-right text-zinc-400">{formatCurrency(s.cgst)}</td>
                      <td className="py-2 px-3 text-right text-zinc-400">{formatCurrency(s.sgst)}</td>
                      <td className="py-2 px-3 text-right text-zinc-100 font-bold">{formatCurrency(s.totalGst)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>

      {/* Missing Doctor Tax ID B2B Readiness Check */}
      {alerts.missingTaxIdBills.length > 0 && (
        <ChartCard
          title={`Invoices Missing Doctor Tax ID (${alerts.missingTaxIdBills.length})`}
          subtitle="Flagged for B2B GST filing readiness"
          action={<AlertCircle className="h-4 w-4 text-rose-400" />}
        >
          <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
            <table className="w-full text-xs text-left font-mono">
              <thead className="bg-zinc-950 sticky top-0 text-[10px] uppercase text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2 px-3">Bill No</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Doctor</th>
                  <th className="py-2 px-3 text-right">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {alerts.missingTaxIdBills.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 px-3 text-zinc-200">{b.billNo}</td>
                    <td className="py-2 px-3 text-zinc-400">{formatDate(b.invoiceDate)}</td>
                    <td className="py-2 px-3 font-sans text-zinc-300">{b.doctorName}</td>
                    <td className="py-2 px-3 text-right text-zinc-100">{formatCurrency(b.grandTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      )}
    </div>
  );
}
