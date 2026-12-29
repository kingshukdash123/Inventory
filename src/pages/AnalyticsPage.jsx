import { useState, useEffect, useRef } from 'react';
import { useParams, Navigate } from 'react-router-dom';
import {
  BarChart3,
  IndianRupee,
  Users,
  ArrowLeftRight,
  FileSpreadsheet,
  Loader2,
  Lock,
  AlertCircle,
} from 'lucide-react';
import { useAnalyticsData } from '../context/AnalyticsDataContext';
import { usePeriodFilter } from '../context/PeriodFilterContext';
import { verifyAnalyticsPin } from '../services/settingsService';
import { getAnalyticsUnlocked, setAnalyticsUnlocked } from '../utils/pinLockState';
import PeriodFilterBar from '../components/analytics/PeriodFilterBar';
import { DataHealthBanner } from '../components/analytics/ChartCard';
import BusinessOverviewTab from '../components/analytics/BusinessOverviewTab';
import ProfitAnalysisTab from '../components/analytics/ProfitAnalysisTab';
import DoctorAnalysisTab from '../components/analytics/DoctorAnalysisTab';
import MedicineStockTab from '../components/analytics/MedicineStockTab';
import TaxGstExportTab from '../components/analytics/TaxGstExportTab';

const SECTIONS = [
  { id: 'overview', label: 'Business Overview', icon: BarChart3, subtitle: 'Sales, purchases, profit, dues & top performers' },
  { id: 'profit', label: 'Profit Analysis', icon: IndianRupee, subtitle: 'Per-line-item purchase vs selling profit & margins' },
  { id: 'doctors', label: 'Doctor Analysis', icon: Users, subtitle: 'Deals per doctor, medicines bought & inactive list' },
  { id: 'stock', label: 'Stock & Medicine Flow', icon: ArrowLeftRight, subtitle: 'Inward/outward flow, dead stock & expiry risk' },
  { id: 'tax', label: 'Tax & GST Reports', icon: FileSpreadsheet, subtitle: 'Input vs output CGST/SGST slabs & Tax ID checks' },
];

export default function AnalyticsPage({ searchQuery = '' }) {
  const { section } = useParams();
  const activeMeta = SECTIONS.find((s) => s.id === section);
  const { snapshot, availableFys, isLoading } = useAnalyticsData();
  const { periodLabel, supplier, isSupplierFiltered } = usePeriodFilter();

  // Separate Analytics PIN Gate (independent from Settings PIN)
  const [isUnlocked, setIsUnlocked] = useState(() => getAnalyticsUnlocked());
  const [gatePin, setGatePin] = useState('');
  const [gateError, setGateError] = useState('');
  const [isGateVerifying, setIsGateVerifying] = useState(false);
  const [isGateShaking, setIsGateShaking] = useState(false);
  const [isGateFocused, setIsGateFocused] = useState(false);
  const gatePinInputRef = useRef(null);

  useEffect(() => {
    const syncLockState = () => {
      setIsUnlocked(getAnalyticsUnlocked());
    };
    window.addEventListener('analytics-lock-changed', syncLockState);
    return () => window.removeEventListener('analytics-lock-changed', syncLockState);
  }, []);

  useEffect(() => {
    if (!isUnlocked) {
      const timer = setTimeout(() => {
        gatePinInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isUnlocked]);

  if (!activeMeta) {
    return <Navigate to="/analytics/overview" replace />;
  }

  const handleUnlockAnalytics = async (e) => {
    if (e) e.preventDefault();
    if (!gatePin || gatePin.length < 4) {
      setGateError('Please enter at least 4 digits');
      setIsGateShaking(true);
      setTimeout(() => setIsGateShaking(false), 400);
      gatePinInputRef.current?.focus();
      return;
    }

    try {
      setIsGateVerifying(true);
      setGateError('');
      const isValid = await verifyAnalyticsPin(gatePin);
      if (isValid) {
        setAnalyticsUnlocked(true);
        setIsUnlocked(true);
        setGatePin('');
      } else {
        setGateError('Incorrect Analytics PIN. Please try again.');
        setIsGateShaking(true);
        setTimeout(() => setIsGateShaking(false), 400);
        setGatePin('');
        gatePinInputRef.current?.focus();
      }
    } catch (err) {
      console.error('Error verifying Analytics PIN:', err);
      setGateError('Verification error. Check connection.');
    } finally {
      setIsGateVerifying(false);
    }
  };

  const handleLockAnalytics = () => {
    setAnalyticsUnlocked(false);
    setIsUnlocked(false);
    setGatePin('');
    setGateError('');
  };

  if (!isUnlocked) {
    const slotCount = gatePin.length > 4 ? 6 : 4;
    const slots = Array.from({ length: slotCount });

    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <div
          className={`bg-zinc-950 border border-zinc-800/90 w-full max-w-[360px] rounded-3xl p-6 sm:p-7 shadow-2xl relative transition-transform ${
            isGateShaking ? 'animate-shake' : ''
          }`}
        >
          <div className="flex flex-col items-center text-center mb-6">
            <div className="h-12 w-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-200 mb-3.5 shadow-sm">
              <Lock className="h-5 w-5 text-zinc-300" />
            </div>
            <h3 className="text-base font-bold text-zinc-100 tracking-tight">
              Analytics Protected
            </h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-[280px] leading-relaxed">
              Enter your Analytics PIN (separate from Settings PIN) to view business reports and profit analysis.
            </p>
          </div>

          <form onSubmit={handleUnlockAnalytics} className="space-y-4">
            <div className="relative">
              <div
                className="flex justify-center items-center gap-2.5 cursor-pointer py-1"
                onClick={() => gatePinInputRef.current?.focus()}
              >
                {slots.map((_, idx) => {
                  const isFilled = gatePin.length > idx;
                  const isCurrent = gatePin.length === idx && isGateFocused;

                  return (
                    <div
                      key={idx}
                      className={`w-11 h-13 rounded-xl flex items-center justify-center font-mono text-xl transition-all duration-150 border ${
                        isCurrent
                          ? 'border-zinc-400 bg-zinc-900 ring-2 ring-zinc-500/20 shadow-md scale-105'
                          : isFilled
                            ? 'border-zinc-700 bg-zinc-900 text-zinc-100'
                            : 'border-zinc-800/80 bg-zinc-950/60 text-zinc-700'
                      }`}
                    >
                      {isFilled ? (
                        <span className="w-2.5 h-2.5 rounded-full bg-zinc-100 shadow-sm" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-800" />
                      )}
                    </div>
                  );
                })}
              </div>

              <input
                ref={gatePinInputRef}
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={gatePin}
                onChange={(e) => {
                  setGatePin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (gateError) setGateError('');
                }}
                onFocus={() => setIsGateFocused(true)}
                onBlur={() => setIsGateFocused(false)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                autoComplete="off"
              />
            </div>

            {gateError && (
              <div className="flex items-center justify-center gap-1.5 text-rose-400 text-xs bg-rose-500/10 border border-rose-500/20 py-2 px-3 rounded-xl">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{gateError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isGateVerifying || gatePin.length < 4}
              className="w-full py-2.5 rounded-xl text-xs font-bold bg-zinc-100 hover:bg-white text-zinc-950 transition-all shadow-sm active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer mt-2"
            >
              {isGateVerifying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-950" />
                  <span>Checking...</span>
                </>
              ) : (
                <span>Unlock Analytics</span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const ActiveIcon = activeMeta.icon;
  const showProfitBasis = section === 'overview' || section === 'profit' || section === 'stock';

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1440px] mx-auto">
      {/* Clean Header (Navigation lives in the Sidebar — no duplicate tab pills) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-100 tracking-tight flex items-center gap-2">
            <ActiveIcon className="h-5 w-5 text-zinc-300" />
            <span>{activeMeta.label}</span>
            {isLoading && <Loader2 className="h-4 w-4 text-zinc-500 animate-spin ml-1" />}
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            {activeMeta.subtitle} · <span className="font-mono text-zinc-300">{periodLabel}</span>
            {isSupplierFiltered && (
              <span className="text-orange-300">
                {' '}
                · Supplier: <strong className="font-mono">{supplier}</strong>
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLockAnalytics}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-amber-300 border border-zinc-800 text-xs font-semibold transition-colors cursor-pointer"
          title="Lock Analytics section"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Lock Analytics</span>
        </button>
      </div>

      {/* Shared Period & Supplier Filter Bar */}
      <PeriodFilterBar
        compact
        availableFys={availableFys}
        showMonths
        showQuarters
        showProfitBasis={showProfitBasis}
      />

      {/* Show Data Health notice only on Tax tab or when undated records exist */}
      <DataHealthBanner
        draftCounts={section === 'tax' ? snapshot.draftCounts : null}
        undatedCounts={snapshot.undatedCounts}
        missingTaxIdCount={section === 'tax' ? snapshot.alerts.missingTaxIdBills.length : 0}
      />

      {section === 'overview' && (
        <BusinessOverviewTab snapshot={snapshot} isLoading={isLoading} />
      )}
      {section === 'profit' && (
        <ProfitAnalysisTab snapshot={snapshot} isLoading={isLoading} searchQuery={searchQuery} />
      )}
      {section === 'doctors' && (
        <DoctorAnalysisTab snapshot={snapshot} isLoading={isLoading} searchQuery={searchQuery} />
      )}
      {section === 'stock' && (
        <MedicineStockTab snapshot={snapshot} isLoading={isLoading} searchQuery={searchQuery} />
      )}
      {section === 'tax' && (
        <TaxGstExportTab snapshot={snapshot} isLoading={isLoading} />
      )}
    </div>
  );
}
