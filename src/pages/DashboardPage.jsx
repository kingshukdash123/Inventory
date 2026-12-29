import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Receipt, 
  TrendingUp, 
  FileEdit, 
  Trash2, 
  KeyRound, 
  PackagePlus, 
  Clock, 
  User, 
  Loader2, 
  Search,
  Eye,
  EyeOff,
  Activity
} from 'lucide-react';
import { formatCurrency } from '../utils/calculations';
import { subscribeSystemActivities } from '../services/systemAuditService';
import { fetchCollectionBillsFromFirestore } from '../services/collectionBillService';
import { fetchSellingBillsFromFirestore } from '../services/sellingBillService';
import { fetchStockItemsFromFirestore } from '../services/stockService';
import { fetchDoctorsFromFirestore } from '../services/doctorService';
import AuditDetailModal from '../components/AuditDetailModal';

function formatRelativeTime(date) {
  if (!date) return '';
  const target = new Date(date);
  if (isNaN(target.getTime())) return '';
  const now = new Date();
  const diffSec = Math.floor((now - target) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return target.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

export default function DashboardPage({ searchQuery = '' }) {
  const [activities, setActivities] = useState([]);
  const [isActivitiesLoading, setIsActivitiesLoading] = useState(true);
  const [filterType, setFilterType] = useState('ALL'); // 'ALL' | 'PURCHASE' | 'SALE' | 'REVISION' | 'DELETE' | 'SECURITY'
  const [localSearch, setLocalSearch] = useState('');
  const [selectedAuditActivity, setSelectedAuditActivity] = useState(null);
  const [showStats, setShowStats] = useState(false);

  // Top Metric Cards State
  const [metrics, setMetrics] = useState({
    totalPurchasesAmount: 0,
    purchasesCount: 0,
    totalSalesAmount: 0,
    salesCount: 0,
    activeStockCount: 0,
    totalDoctorDues: 0
  });
  const [isMetricsLoading, setIsMetricsLoading] = useState(true);

  // Subscribe to Live System Activities
  useEffect(() => {
    const unsubscribe = subscribeSystemActivities((logs) => {
      setActivities(logs);
      setIsActivitiesLoading(false);
    }, 100);

    return () => unsubscribe();
  }, []);

  // Fetch KPI Metrics
  useEffect(() => {
    async function loadMetrics() {
      try {
        setIsMetricsLoading(true);
        const [collBills, sellBills, stock, docs] = await Promise.all([
          fetchCollectionBillsFromFirestore().catch(() => []),
          fetchSellingBillsFromFirestore().catch(() => []),
          fetchStockItemsFromFirestore().catch(() => []),
          fetchDoctorsFromFirestore().catch(() => [])
        ]);

        const officialPurchases = (collBills || []).filter(b => !b.isDraft);
        const officialSales = (sellBills || []).filter(b => !b.isDraft);

        const purchasesSum = officialPurchases.reduce((acc, b) => acc + (b.summary?.grandTotal || 0), 0);
        const salesSum = officialSales.reduce((acc, b) => acc + (b.summary?.grandTotal || 0), 0);
        const doctorDuesSum = (docs || []).reduce((acc, d) => acc + (d.dueAmount || 0), 0);

        setMetrics({
          totalPurchasesAmount: purchasesSum,
          purchasesCount: officialPurchases.length,
          totalSalesAmount: salesSum,
          salesCount: officialSales.length,
          activeStockCount: (stock || []).length,
          totalDoctorDues: doctorDuesSum
        });
      } catch (err) {
        console.error('Error loading dashboard metrics:', err);
      } finally {
        setIsMetricsLoading(false);
      }
    }

    loadMetrics();
  }, []);

  // Filter & Search Logic
  const effectiveQuery = (localSearch || searchQuery || '').trim().toLowerCase();

  const filteredActivities = activities.filter((act) => {
    // Type Filter
    if (filterType === 'PURCHASE' && !act.actionType?.includes('COLLECTION_BILL_PUBLISH')) return false;
    if (filterType === 'SALE' && !act.actionType?.includes('SELLING_BILL_PUBLISH')) return false;
    if (filterType === 'REVISION' && !act.actionType?.includes('EDIT_FINANCIAL')) return false;
    if (filterType === 'DELETE' && !act.actionType?.includes('DELETE')) return false;
    if (filterType === 'SECURITY' && !act.actionType?.includes('SECURITY_PIN')) return false;

    // Search Query Match
    if (!effectiveQuery) return true;
    const matchBill = (act.billNo || '').toLowerCase().includes(effectiveQuery);
    const matchTarget = (act.targetName || '').toLowerCase().includes(effectiveQuery);
    const matchReason = (act.reason || '').toLowerCase().includes(effectiveQuery);
    const matchUser = (act.performedBy || '').toLowerCase().includes(effectiveQuery);
    const matchAction = (act.actionType || '').toLowerCase().includes(effectiveQuery);

    return matchBill || matchTarget || matchReason || matchUser || matchAction;
  });

  const getActionBadge = (actionType) => {
    switch (actionType) {
      case 'COLLECTION_BILL_PUBLISH':
        return {
          icon: PackagePlus,
          label: 'Purchase',
          color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
        };
      case 'SELLING_BILL_PUBLISH':
        return {
          icon: TrendingUp,
          label: 'Doctor Sale',
          color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20'
        };
      case 'SELLING_BILL_EDIT_FINANCIAL':
        return {
          icon: FileEdit,
          label: 'Revision',
          color: 'text-amber-400 bg-amber-500/10 border-amber-500/20'
        };
      case 'COLLECTION_BILL_DELETE':
        return {
          icon: Trash2,
          label: 'Purchase Deleted',
          color: 'text-rose-400 bg-rose-500/10 border-rose-500/20'
        };
      case 'SELLING_BILL_DELETE':
        return {
          icon: Trash2,
          label: 'Sale Deleted',
          color: 'text-rose-400 bg-rose-500/10 border-rose-500/20'
        };
      case 'SECURITY_PIN_CHANGE':
        return {
          icon: KeyRound,
          label: 'PIN Changed',
          color: 'text-violet-400 bg-violet-500/10 border-violet-500/20'
        };
      default:
        return {
          icon: Activity,
          label: 'Action',
          color: 'text-zinc-400 bg-zinc-850 border-zinc-750'
        };
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      
      {/* Header & Quick Links */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-zinc-100 tracking-tight">
            Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowStats((prev) => !prev)}
            className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            {showStats ? (
              <>
                <EyeOff className="h-3.5 w-3.5 text-zinc-400" />
                <span>Hide Stats</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 text-zinc-400" />
                <span>Show Stats</span>
              </>
            )}
          </button>
          <Link
            to="/collection_bill"
            className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 border border-zinc-800 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
          >
            <Receipt className="h-3.5 w-3.5 text-zinc-400" />
            <span>Collection Bills</span>
          </Link>
          <Link
            to="/selling_bill"
            className="flex items-center gap-1.5 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-bold px-3 py-1.5 rounded-lg transition-all shadow-sm active:scale-95"
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>New Sale</span>
          </Link>
        </div>
      </div>

      {/* KPI Stats Grid (initially hidden, toggled via header button) */}
      {showStats && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        
        {/* Purchases */}
        <div className="bg-zinc-900/40 border border-zinc-800/80 p-4 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider block">
            Purchases
          </span>
          <div className="text-lg sm:text-xl font-bold text-zinc-100 font-mono">
            {isMetricsLoading ? '...' : formatCurrency(metrics.totalPurchasesAmount)}
          </div>
          <span className="text-[11px] text-zinc-500 block font-mono">
            {metrics.purchasesCount} bills
          </span>
        </div>

        {/* Doctor Sales */}
        <div className="bg-zinc-900/40 border border-zinc-800/80 p-4 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider block">
            Doctor Sales
          </span>
          <div className="text-lg sm:text-xl font-bold text-zinc-100 font-mono">
            {isMetricsLoading ? '...' : formatCurrency(metrics.totalSalesAmount)}
          </div>
          <span className="text-[11px] text-zinc-500 block font-mono">
            {metrics.salesCount} invoices
          </span>
        </div>

        {/* Doctor Dues */}
        <div className="bg-zinc-900/40 border border-zinc-800/80 p-4 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider block">
            Doctor Dues
          </span>
          <div className="text-lg sm:text-xl font-bold text-amber-300 font-mono">
            {isMetricsLoading ? '...' : formatCurrency(metrics.totalDoctorDues)}
          </div>
          <span className="text-[11px] text-zinc-500 block font-mono">
            outstanding
          </span>
        </div>

        {/* Live Inventory */}
        <div className="bg-zinc-900/40 border border-zinc-800/80 p-4 rounded-xl space-y-1">
          <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider block">
            Live Inventory
          </span>
          <div className="text-lg sm:text-xl font-bold text-zinc-100 font-mono">
            {isMetricsLoading ? '...' : `${metrics.activeStockCount} Batches`}
          </div>
          <span className="text-[11px] text-zinc-500 block font-mono">
            in stock
          </span>
        </div>

      </div>
      )}

      {/* Main Activity Ledger */}
      <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl overflow-hidden shadow-lg">
        
        {/* Ledger Toolbar */}
        <div className="p-3.5 sm:p-4 border-b border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-900/60">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-zinc-100">
              Activity Ledger
            </h2>
            <span className="text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-750 px-2 py-0.5 rounded-full font-mono">
              {filteredActivities.length}
            </span>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search actions..."
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-600 rounded-lg pl-8 pr-2.5 py-1 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 transition-colors"
            />
            {localSearch && (
              <button
                onClick={() => setLocalSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Clean Filter Pills */}
        <div className="px-3.5 sm:px-4 py-2 border-b border-zinc-800/60 bg-zinc-950/40 flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'PURCHASE', label: 'Purchases' },
            { id: 'SALE', label: 'Sales' },
            { id: 'REVISION', label: 'Revisions' },
            { id: 'DELETE', label: 'Deletions' },
            { id: 'SECURITY', label: 'Security' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterType(tab.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors shrink-0 cursor-pointer ${
                filterType === tab.id
                  ? 'bg-zinc-100 text-zinc-950 font-bold'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Activity Feed */}
        <div className="p-3 sm:p-4">
          {isActivitiesLoading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-zinc-500 text-xs font-mono">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
              <span>Loading ledger...</span>
            </div>
          ) : filteredActivities.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No actions found.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredActivities.map((act) => {
                const badge = getActionBadge(act.actionType);
                const BadgeIcon = badge.icon;
                const details = act.details || {};
                const amount = details.grandTotal !== undefined ? details.grandTotal : null;

                return (
                  <div
                    key={act.id}
                    className="p-3 bg-zinc-950/50 hover:bg-zinc-900/50 border border-zinc-800/60 rounded-xl transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                  >
                    {/* Left: Icon + Action Title + Meta + Reason */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${badge.color}`}>
                        <BadgeIcon className="h-4 w-4" />
                      </div>

                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${badge.color}`}>
                            {badge.label}
                          </span>

                          {act.billNo && (
                            <span className="font-mono text-xs font-bold text-zinc-200">
                              #{act.billNo}
                            </span>
                          )}

                          {act.targetName && (
                            <span className="text-xs text-zinc-400 truncate max-w-[200px]">
                              {act.targetName}
                            </span>
                          )}

                          {amount !== null && (
                            <span className="text-xs font-mono font-semibold text-zinc-200">
                              {formatCurrency(amount)}
                            </span>
                          )}

                          {act.fieldDiffs?.grandTotal && (
                            <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.2 rounded">
                              {formatCurrency(act.fieldDiffs.grandTotal.before)} → {formatCurrency(act.fieldDiffs.grandTotal.after)}
                            </span>
                          )}

                          {act.fieldDiffs?.addedItems?.length > 0 && (
                            <span className="text-[10px] font-mono text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 px-1.5 py-0.2 rounded">
                              +{act.fieldDiffs.addedItems.length} items
                            </span>
                          )}
                        </div>

                        {/* Clean Reason Quote */}
                        {act.reason && (
                          <p className="text-xs text-zinc-400 italic truncate max-w-xl">
                            "{act.reason}"
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right: User + Time + Details Button */}
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 text-xs">
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <span className="flex items-center gap-1 font-mono truncate max-w-[120px]">
                          <User className="h-3 w-3 text-zinc-600" />
                          {act.performedBy?.split('@')[0] || 'Staff'}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1 whitespace-nowrap">
                          <Clock className="h-3 w-3 text-zinc-600" />
                          {act.timestamp ? formatRelativeTime(act.timestamp) : 'Just now'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedAuditActivity(act)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 transition-colors cursor-pointer active:scale-95"
                      >
                        <Eye className="h-3 w-3 text-zinc-400" />
                        <span>Details</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Audit Detail Modal */}
      <AuditDetailModal
        isOpen={!!selectedAuditActivity}
        onClose={() => setSelectedAuditActivity(null)}
        activity={selectedAuditActivity}
      />
    </div>
  );
}
