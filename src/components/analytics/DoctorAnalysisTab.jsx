import { useState, useMemo } from 'react';
import {
  Users,
  FileText,
  Repeat,
  UserMinus,
  Search,
  X,
  ArrowUpDown,
  Eye,
  Pill,
  Grid3X3,
} from 'lucide-react';
import { formatCurrency, formatDate } from '../../utils/calculations';
import { formatPeriodLabel } from '../../utils/fiscalYear';
import { usePeriodFilter } from '../../context/PeriodFilterContext';
import SellingBillDetailModal from '../SellingBillDetailModal';
import { ChartCard, KpiCard } from './ChartCard';
import MonthlyTrendChart from './MonthlyTrendChart';
import { CHART_COLORS } from './chartColors';

export default function DoctorAnalysisTab({ snapshot, isLoading, searchQuery = '' }) {
  const { month, setMonth } = usePeriodFilter();
  const [viewMode, setViewMode] = useState('leaderboard'); // 'leaderboard' | 'byMedicine' | 'matrix' | 'inactive'
  const [localSearch, setLocalSearch] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'netSales', dir: 'desc' });
  const [selectedDoctorKey, setSelectedDoctorKey] = useState(null);
  const [drawerTab, setDrawerTab] = useState('medicines'); // 'medicines' | 'bills' | 'payments'
  const [selectedMedicineKey, setSelectedMedicineKey] = useState('');
  const [matrixMetric, setMatrixMetric] = useState('qty'); // 'qty' | 'spend'
  const [selectedBillModal, setSelectedBillModal] = useState(null);

  const { totals, activeDoctors, doctors, inactiveDoctors, medicines, doctorMedMatrix, comparison } = snapshot;

  const q = (localSearch || searchQuery || '').trim().toLowerCase();

  // KPIs
  const repeatDoctorsCount = useMemo(
    () => activeDoctors.filter((d) => d.deals >= 2).length,
    [activeDoctors]
  );
  const avgDealsPerDoctor = activeDoctors.length > 0 ? totals.salesDeals / activeDoctors.length : 0;

  const handleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: 'desc' }
    );
  };

  const leaderboardRows = useMemo(() => {
    const filtered = activeDoctors.filter((d) => {
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        (d.phone || '').toLowerCase().includes(q) ||
        (d.taxId || '').toLowerCase().includes(q) ||
        d.medicines.some((m) => m.medName.toLowerCase().includes(q))
      );
    });
    return [...filtered].sort((a, b) => {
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
  }, [activeDoctors, q, sortConfig]);

  const sellingMedicines = useMemo(
    () =>
      medicines
        .filter((m) => m.outwardQty > 0)
        .sort((a, b) => b.revenue - a.revenue),
    [medicines]
  );

  const filteredMedicineChoices = useMemo(
    () =>
      sellingMedicines.filter(
        (m) => !q || m.displayName.toLowerCase().includes(q)
      ),
    [sellingMedicines, q]
  );

  const activeMedicine = useMemo(() => {
    if (selectedMedicineKey) {
      return sellingMedicines.find((m) => m.key === selectedMedicineKey) || null;
    }
    return filteredMedicineChoices[0] || sellingMedicines[0] || null;
  }, [selectedMedicineKey, sellingMedicines, filteredMedicineChoices]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.key === selectedDoctorKey) || null,
    [doctors, selectedDoctorKey]
  );

  // Max value in matrix for visual heat intensity
  const matrixMax = useMemo(() => {
    let max = 0;
    for (const row of doctorMedMatrix.rows) {
      for (const cell of row.cells) {
        if (!cell) continue;
        const val = matrixMetric === 'qty' ? cell.qty : cell.spend;
        if (val > max) max = val;
      }
    }
    return max || 1;
  }, [doctorMedMatrix, matrixMetric]);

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

  return (
    <div className="space-y-5">
      {/* Focused 4-Card Doctor KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Active Doctors"
          value={activeDoctors.length}
          sublabel={`${doctors.length} registered total`}
          icon={Users}
          delta={comparison?.deltas?.activeDoctorsCount}
          loading={isLoading}
        />
        <KpiCard
          label="Total Deals"
          value={totals.salesDeals}
          sublabel={`Avg ${avgDealsPerDoctor.toFixed(1)} deals / doctor`}
          icon={FileText}
          delta={comparison?.deltas?.salesDeals}
          loading={isLoading}
        />
        <KpiCard
          label="Repeat Doctors"
          value={repeatDoctorsCount}
          sublabel={activeDoctors.length > 0 ? `${((repeatDoctorsCount / activeDoctors.length) * 100).toFixed(0)}% ordered 2+ deals` : 'No active doctors'}
          icon={Repeat}
          loading={isLoading}
        />
        <KpiCard
          label="Inactive Doctors"
          value={comparison ? inactiveDoctors.length : '—'}
          valueClassName={inactiveDoctors.length > 0 ? 'text-amber-300' : 'text-zinc-300'}
          sublabel={
            comparison?.prevFilter
              ? `vs ${formatPeriodLabel(comparison.prevFilter)}`
              : 'Select a specific FY'
          }
          icon={UserMinus}
          onClick={comparison ? () => setViewMode('inactive') : undefined}
          loading={isLoading}
        />
      </div>

      {/* View Mode Toolbar + Search + Exports */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="p-3.5 border-b border-zinc-800/80 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-zinc-900/80">
          <div className="flex flex-wrap items-center bg-zinc-950 border border-zinc-800 p-1 rounded-xl gap-0.5">
            {[
              { id: 'leaderboard', label: 'By Doctor', icon: Users },
              { id: 'byMedicine', label: 'By Medicine (Who Buys)', icon: Pill },
              { id: 'matrix', label: 'Doctor × Medicine Matrix', icon: Grid3X3 },
              { id: 'inactive', label: `Inactive (${inactiveDoctors.length})`, icon: UserMinus },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    viewMode === tab.id
                      ? 'bg-zinc-100 text-zinc-950 font-bold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(viewMode === 'leaderboard' || viewMode === 'byMedicine') && (
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={viewMode === 'byMedicine' ? 'Search medicine...' : 'Search doctor or medicine...'}
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-600 rounded-xl pl-8 pr-3 py-1.5 text-xs text-zinc-200 outline-none placeholder:text-zinc-600"
                />
              </div>
            )}
          </div>
        </div>

        {/* VIEW 1: BY DOCTOR LEADERBOARD */}
        {viewMode === 'leaderboard' && (
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs text-left min-w-[1100px]">
              <thead className="bg-zinc-950 sticky top-0 z-10 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  {renderSortTh('Doctor Name', 'name', 'left')}
                  {renderSortTh('Deals', 'deals', 'center')}
                  {renderSortTh('Unique Meds', 'uniqueMedicines', 'center')}
                  {renderSortTh('Units', 'totalUnits', 'center')}
                  {renderSortTh('Net Sales', 'netSales')}
                  {renderSortTh('Avg Deal', 'avgDealValue')}
                  {renderSortTh('Share %', 'revenueSharePct')}
                  {renderSortTh('Paid (Period)', 'paidInPeriod')}
                  {renderSortTh('All-Time Due', 'allTimeDue')}
                  {renderSortTh('Last Deal', 'lastDealDate', 'center')}
                  <th className="py-3 px-3 text-center">Medicines</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-mono">
                {leaderboardRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-zinc-500 font-sans">
                      No doctors recorded deals in this period. Try changing the Financial Year or Month.
                    </td>
                  </tr>
                ) : (
                  leaderboardRows.map((d) => (
                    <tr
                      key={d.key}
                      onClick={() => {
                        setSelectedDoctorKey(d.key);
                        setDrawerTab('medicines');
                      }}
                      className="hover:bg-zinc-800/45 transition-colors cursor-pointer group"
                      title="Click to inspect all medicines bought & deals for this doctor"
                    >
                      <td className="py-3 px-3 font-sans">
                        <div className="font-bold text-zinc-100 group-hover:text-cyan-300 transition-colors">
                          {d.name}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5 truncate max-w-[220px]">
                          {[
                            d.phone,
                            d.avgDaysBetweenDeals ? `Every ~${d.avgDaysBetweenDeals}d` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Click for breakdown'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-100 border border-zinc-700/70 font-bold">
                          {d.deals}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center text-cyan-300 font-semibold">{d.uniqueMedicines}</td>
                      <td className="py-3 px-3 text-center text-zinc-300">{d.totalUnits.toLocaleString('en-IN')}</td>
                      <td className="py-3 px-3 text-right font-bold text-zinc-100">{formatCurrency(d.netSales)}</td>
                      <td className="py-3 px-3 text-right text-zinc-400">{formatCurrency(d.avgDealValue)}</td>
                      <td className="py-3 px-3 text-right text-zinc-400">{d.revenueSharePct.toFixed(1)}%</td>
                      <td className="py-3 px-3 text-right text-emerald-300">{formatCurrency(d.paidInPeriod)}</td>
                      <td className="py-3 px-3 text-right text-amber-300 font-semibold">{formatCurrency(d.allTimeDue)}</td>
                      <td className="py-3 px-3 text-center text-zinc-400 whitespace-nowrap">
                        {d.lastDealDate ? formatDate(d.lastDealDate) : '—'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-800/80 group-hover:bg-zinc-700 text-zinc-300 text-[10px] font-sans font-semibold border border-zinc-700/60">
                          <Eye className="h-3 w-3" />
                          View
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* VIEW 2: BY MEDICINE (REVERSE LOOKUP: WHO BUYS THIS MEDICINE?) */}
        {viewMode === 'byMedicine' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80 min-h-[420px]">
            <div className="max-h-[540px] overflow-y-auto divide-y divide-zinc-800/50">
              {filteredMedicineChoices.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  No medicines matched in this period.
                </div>
              ) : (
                filteredMedicineChoices.map((m) => {
                  const isActive = activeMedicine?.key === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setSelectedMedicineKey(m.key)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-zinc-800/80 border-l-2 border-zinc-100'
                          : 'hover:bg-zinc-800/40 border-l-2 border-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-100 truncate">
                          {m.displayName}
                        </span>
                        <span className="text-[10px] font-mono text-cyan-300 shrink-0">
                          {m.doctorsBuyingCount} dr
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mt-1">
                        <span>{m.outwardQty} units · {m.dealsCount} deals</span>
                        <span className="text-zinc-200 font-semibold">{formatCurrency(m.revenue)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-2 p-4 space-y-3 overflow-x-auto">
              {!activeMedicine ? (
                <div className="p-12 text-center text-xs text-zinc-500">
                  Select a medicine on the left to see every doctor who bought it.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-zinc-100">{activeMedicine.displayName}</h4>
                      <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                        {activeMedicine.doctorsBuyingCount} doctors · {activeMedicine.dealsCount} deals · {activeMedicine.outwardQty} units · Live stock: {activeMedicine.liveStock}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-mono font-bold text-zinc-100">{formatCurrency(activeMedicine.revenue)}</div>
                    </div>
                  </div>

                  <table className="w-full text-xs text-left font-mono">
                    <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Doctor</th>
                        <th className="py-2.5 px-3 text-center">Deals</th>
                        <th className="py-2.5 px-3 text-center">Qty</th>
                        <th className="py-2.5 px-3 text-right">Avg Rate</th>
                        <th className="py-2.5 px-3 text-right">Avg Disc</th>
                        <th className="py-2.5 px-3 text-right">Spend</th>
                        <th className="py-2.5 px-3 text-center">Last Bought</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {activeMedicine.buyers.map((b) => (
                        <tr
                          key={b.doctorKey}
                          onClick={() => {
                            setSelectedDoctorKey(b.doctorKey);
                            setDrawerTab('medicines');
                          }}
                          className="hover:bg-zinc-800/40 cursor-pointer"
                        >
                          <td className="py-2.5 px-3 font-sans font-semibold text-zinc-100 hover:text-cyan-300">
                            {b.doctorName}
                          </td>
                          <td className="py-2.5 px-3 text-center text-zinc-200">{b.dealsCount}</td>
                          <td className="py-2.5 px-3 text-center text-cyan-300 font-semibold">{b.qty}</td>
                          <td className="py-2.5 px-3 text-right text-zinc-300">{formatCurrency(b.avgRate)}</td>
                          <td className="py-2.5 px-3 text-right text-zinc-400">{b.avgDisc.toFixed(1)}%</td>
                          <td className="py-2.5 px-3 text-right font-bold text-zinc-100">{formatCurrency(b.spend)}</td>
                          <td className="py-2.5 px-3 text-center text-zinc-400 whitespace-nowrap">
                            {b.lastBoughtDate ? formatDate(b.lastBoughtDate) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        )}

        {/* VIEW 3: DOCTOR × MEDICINE MATRIX */}
        {viewMode === 'matrix' && (
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-zinc-400">
                Top {doctorMedMatrix.rows.length} doctors × Top {doctorMedMatrix.medicines.length} medicines in the selected period. Click any doctor name to open full details.
              </p>
              <div className="flex items-center bg-zinc-950 border border-zinc-800 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMatrixMetric('qty')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    matrixMetric === 'qty' ? 'bg-zinc-100 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Qty Units
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixMetric('spend')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    matrixMetric === 'spend' ? 'bg-zinc-100 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  ₹ Spend
                </button>
              </div>
            </div>

            {doctorMedMatrix.rows.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500">
                No sales data available to build the matrix for this period.
              </div>
            ) : (
              <div className="overflow-auto max-h-[520px] border border-zinc-800 rounded-xl">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-zinc-950 sticky top-0 z-20">
                    <tr>
                      <th className="sticky left-0 z-30 bg-zinc-950 py-2.5 px-3 text-left text-zinc-400 border-b border-r border-zinc-800 min-w-[170px]">
                        Doctor \ Medicine
                      </th>
                      {doctorMedMatrix.medicines.map((m) => (
                        <th
                          key={m.key}
                          className="py-2.5 px-2 text-center text-zinc-300 border-b border-zinc-800 min-w-[96px] max-w-[120px] truncate"
                          title={m.name}
                        >
                          {m.name.length > 14 ? `${m.name.slice(0, 14)}…` : m.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {doctorMedMatrix.rows.map((row) => (
                      <tr key={row.doctorKey} className="border-b border-zinc-800/50">
                        <td
                          onClick={() => {
                            setSelectedDoctorKey(row.doctorKey);
                            setDrawerTab('medicines');
                          }}
                          className="sticky left-0 z-10 bg-zinc-950/95 hover:bg-zinc-800 py-2.5 px-3 font-semibold text-zinc-100 border-r border-zinc-800 cursor-pointer truncate max-w-[180px]"
                          title={`${row.doctorName} (${row.deals} deals)`}
                        >
                          {row.doctorName}
                          <span className="ml-1.5 text-[9px] font-mono text-zinc-500">({row.deals})</span>
                        </td>
                        {row.cells.map((cell, idx) => {
                          if (!cell) {
                            return (
                              <td key={idx} className="py-2.5 px-2 text-center text-zinc-700 font-mono">
                                ·
                              </td>
                            );
                          }
                          const val = matrixMetric === 'qty' ? cell.qty : cell.spend;
                          const intensity = Math.min(1, val / matrixMax);
                          const alpha = 0.14 + intensity * 0.5;
                          return (
                            <td
                              key={idx}
                              className="py-2.5 px-2 text-center font-mono text-zinc-100 border-l border-zinc-900/50"
                              style={{ backgroundColor: `rgba(16, 185, 129, ${alpha.toFixed(2)})` }}
                              title={`${row.doctorName} bought ${cell.qty} units (${formatCurrency(cell.spend)}) across ${cell.deals} deal(s)`}
                            >
                              {matrixMetric === 'qty'
                                ? cell.qty
                                : `₹${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : Math.round(val)}`}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* VIEW 4: INACTIVE / CHURNED DOCTORS */}
        {viewMode === 'inactive' && (
          <div className="p-4 space-y-3">
            {!comparison ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Select a specific Financial Year (not All FY) to detect inactive doctors.
              </p>
            ) : inactiveDoctors.length === 0 ? (
              <p className="text-xs text-emerald-400 py-8 text-center">
                Every doctor who ordered in {formatPeriodLabel(comparison.prevFilter)} also ordered in the current period!
              </p>
            ) : (
              <>
                <p className="text-xs text-zinc-400">
                  Doctors who completed deals in <strong className="text-zinc-200">{formatPeriodLabel(comparison.prevFilter)}</strong> but have <strong className="text-amber-300">0 deals</strong> in the currently selected period.
                </p>
                <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                  <table className="w-full text-xs text-left font-mono">
                    <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-4 text-left">Doctor Name</th>
                        <th className="py-2.5 px-4 text-left">Phone</th>
                        <th className="py-2.5 px-4 text-center">Prev Period Deals</th>
                        <th className="py-2.5 px-4 text-right">Prev Period Sales</th>
                        <th className="py-2.5 px-4 text-center">Last Deal Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {inactiveDoctors.map((d) => (
                        <tr key={d.key} className="hover:bg-zinc-800/40">
                          <td className="py-2.5 px-4 font-sans font-semibold text-zinc-100">{d.name}</td>
                          <td className="py-2.5 px-4 text-zinc-400">{d.phone || '—'}</td>
                          <td className="py-2.5 px-4 text-center text-zinc-300">{d.deals}</td>
                          <td className="py-2.5 px-4 text-right text-amber-300 font-bold">{formatCurrency(d.salesNet)}</td>
                          <td className="py-2.5 px-4 text-center text-zinc-400">
                            {d.lastDealDate ? formatDate(d.lastDealDate) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* SLIDE-OVER DOCTOR DEEP-DIVE DRAWER */}
      {selectedDoctor && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[2px]"
          onClick={() => setSelectedDoctorKey(null)}
        >
          <div
            className="w-full max-w-3xl h-full bg-zinc-950 border-l border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-zinc-800 bg-zinc-900/60 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-zinc-100 uppercase tracking-wide truncate">
                  {selectedDoctor.name}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5 truncate">
                  {[
                    selectedDoctor.phone,
                    selectedDoctor.taxId ? `Tax ID: ${selectedDoctor.taxId}` : null,
                    selectedDoctor.dlNo ? `DL: ${selectedDoctor.dlNo}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Complete deal & medicine analytics for selected period'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedDoctorKey(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3">
                  <span className="text-[10px] uppercase text-zinc-500 font-semibold">Deals / Meds</span>
                  <div className="text-lg font-bold font-mono text-zinc-100 mt-0.5">
                    {selectedDoctor.deals} / {selectedDoctor.uniqueMedicines}
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono">{selectedDoctor.totalUnits} units</span>
                </div>
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3">
                  <span className="text-[10px] uppercase text-zinc-500 font-semibold">Net Sales</span>
                  <div className="text-base font-bold font-mono text-zinc-100 mt-0.5">
                    {formatCurrency(selectedDoctor.netSales)}
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {selectedDoctor.revenueSharePct.toFixed(1)}% share
                  </span>
                </div>
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3">
                  <span className="text-[10px] uppercase text-zinc-500 font-semibold">Paid / All-Time Due</span>
                  <div className="text-base font-bold font-mono text-emerald-300 mt-0.5">
                    {formatCurrency(selectedDoctor.paidInPeriod)}
                  </div>
                  <span className="text-[10px] text-amber-300 font-mono">
                    Due: {formatCurrency(selectedDoctor.allTimeDue)}
                  </span>
                </div>
              </div>

              {/* Doctor Monthly Chart */}
              <ChartCard
                title="Doctor Monthly Trend (Apr → Mar)"
                subtitle="Sales ₹ and Deals count across the selected Financial Year"
              >
                <MonthlyTrendChart
                  data={selectedDoctor.monthlyTrend}
                  height={200}
                  showRightAxis
                  rightAxisFormatter={(v) => String(Math.round(v))}
                  selectedMonth={month}
                  onSelectMonth={(calMonth) => setMonth(calMonth)}
                  bars={[
                    { dataKey: 'salesNet', name: 'Sales', color: CHART_COLORS.sales },
                    { dataKey: 'paid', name: 'Paid', color: CHART_COLORS.collected },
                  ]}
                  lines={[
                    { dataKey: 'deals', name: 'Deals', color: CHART_COLORS.deals, yAxisId: 'right' },
                  ]}
                />
              </ChartCard>

              {/* Inner Tab Switch */}
              <div className="flex items-center bg-zinc-900 border border-zinc-800 p-1 rounded-xl w-fit">
                {[
                  { id: 'medicines', label: `Medicines Bought (${selectedDoctor.medicines.length})` },
                  { id: 'bills', label: `Deals / Bills (${selectedDoctor.bills.length})` },
                  { id: 'payments', label: `Payments (${selectedDoctor.payments.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawerTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      drawerTab === t.id ? 'bg-zinc-100 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {drawerTab === 'medicines' && (
                <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                  <table className="w-full text-xs text-left font-mono">
                    <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Medicine</th>
                        <th className="py-2.5 px-3 text-center">Deals</th>
                        <th className="py-2.5 px-3 text-center">Qty</th>
                        <th className="py-2.5 px-3 text-right">Avg Rate</th>
                        <th className="py-2.5 px-3 text-right">Disc</th>
                        <th className="py-2.5 px-3 text-right">Spend</th>
                        <th className="py-2.5 px-3 text-right">Share</th>
                        <th className="py-2.5 px-3 text-center">Last</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {selectedDoctor.medicines.map((m) => (
                        <tr key={m.medKey} className="hover:bg-zinc-900/60">
                          <td className="py-2.5 px-3 font-sans">
                            <div className="font-semibold text-zinc-100">{m.medName}</div>
                            {m.batches.length > 0 && (
                              <div className="text-[9px] text-zinc-500 font-mono truncate max-w-[160px]">
                                Batch: {m.batches.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center text-zinc-200">{m.dealsCount}</td>
                          <td className="py-2.5 px-3 text-center text-cyan-300 font-bold">{m.qty}</td>
                          <td className="py-2.5 px-3 text-right text-zinc-300">{formatCurrency(m.avgRate)}</td>
                          <td className="py-2.5 px-3 text-right text-zinc-400">{m.avgDisc.toFixed(1)}%</td>
                          <td className="py-2.5 px-3 text-right font-bold text-zinc-100">{formatCurrency(m.spend)}</td>
                          <td className="py-2.5 px-3 text-right text-zinc-400">{m.spendSharePct.toFixed(1)}%</td>
                          <td className="py-2.5 px-3 text-center text-zinc-400 whitespace-nowrap">
                            {m.lastBoughtDate ? formatDate(m.lastBoughtDate) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {drawerTab === 'bills' && (
                <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                  <table className="w-full text-xs text-left font-mono">
                    <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Bill No</th>
                        <th className="py-2.5 px-3 text-left">Date</th>
                        <th className="py-2.5 px-3 text-center">Items</th>
                        <th className="py-2.5 px-3 text-right">Grand Total</th>
                        <th className="py-2.5 px-3 text-center">Open</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {[...selectedDoctor.bills]
                        .sort((a, b) => (b.grandTotal || 0) - (a.grandTotal || 0))
                        .map((b) => (
                        <tr
                          key={b.id}
                          onClick={() => setSelectedBillModal(b.rawBill)}
                          className="hover:bg-zinc-800/40 cursor-pointer"
                        >
                          <td className="py-2.5 px-3 font-bold text-zinc-200">{b.billNo}</td>
                          <td className="py-2.5 px-3 text-zinc-400">{formatDate(b.invoiceDate)}</td>
                          <td className="py-2.5 px-3 text-center text-zinc-300">{b.itemCount}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-zinc-100">{formatCurrency(b.grandTotal)}</td>
                          <td className="py-2.5 px-3 text-center">
                            <Eye className="h-3.5 w-3.5 text-zinc-400 inline" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {drawerTab === 'payments' && (
                <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                  {selectedDoctor.payments.length === 0 ? (
                    <p className="p-6 text-center text-xs text-zinc-500">No payment receipts in this period.</p>
                  ) : (
                    <table className="w-full text-xs text-left font-mono">
                      <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                        <tr>
                          <th className="py-2.5 px-3 text-left">Date</th>
                          <th className="py-2.5 px-3 text-left">Mode</th>
                          <th className="py-2.5 px-3 text-left">Notes</th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/60">
                        {selectedDoctor.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-3 text-zinc-400">{formatDate(p.paymentDate)}</td>
                            <td className="py-2.5 px-3 font-sans text-zinc-300">{p.paymentMode}</td>
                            <td className="py-2.5 px-3 font-sans text-zinc-500 truncate max-w-[180px]">{p.notes || '—'}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-emerald-400">{formatCurrency(p.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <SellingBillDetailModal
        sellingBill={selectedBillModal}
        isOpen={!!selectedBillModal}
        onClose={() => setSelectedBillModal(null)}
        zIndex="z-[70]"
      />
    </div>
  );
}
