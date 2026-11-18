import { 
  X, 
  User, 
  TrendingUp, 
  PackagePlus, 
  FileEdit, 
  Trash2, 
  KeyRound, 
  ShieldCheck, 
  Package, 
  ArrowRight,
  PlusCircle,
  Clock
} from 'lucide-react';
import { formatCurrency } from '../utils/calculations';

export default function AuditDetailModal({ isOpen, onClose, activity }) {
  if (!isOpen || !activity) return null;

  const details = activity.details || {};
  const diffs = activity.fieldDiffs || null;
  const items = details.items || [];
  const summary = details.summary || {};

  const getActionInfo = (actionType) => {
    switch (actionType) {
      case 'COLLECTION_BILL_PUBLISH':
        return {
          icon: PackagePlus,
          title: 'Purchase Bill Published to Stock',
          color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
        };
      case 'SELLING_BILL_PUBLISH':
        return {
          icon: TrendingUp,
          title: 'Doctor Selling Invoice Published',
          color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20'
        };
      case 'SELLING_BILL_EDIT_FINANCIAL':
        return {
          icon: FileEdit,
          title: 'Invoice Financial Figures Revised',
          color: 'text-amber-400 bg-amber-500/10 border-amber-500/20'
        };
      case 'COLLECTION_BILL_DELETE':
        return {
          icon: Trash2,
          title: 'Purchase Bill Deleted from Database',
          color: 'text-rose-400 bg-rose-500/10 border-rose-500/20'
        };
      case 'SELLING_BILL_DELETE':
        return {
          icon: Trash2,
          title: 'Doctor Selling Invoice Deleted',
          color: 'text-rose-400 bg-rose-500/10 border-rose-500/20'
        };
      case 'SECURITY_PIN_CHANGE':
        return {
          icon: KeyRound,
          title: 'Administrative Security PIN Updated',
          color: 'text-violet-400 bg-violet-500/10 border-violet-500/20'
        };
      default:
        return {
          icon: ShieldCheck,
          title: actionType || 'System Action Authorized',
          color: 'text-zinc-300 bg-zinc-800 border-zinc-700'
        };
    }
  };

  const actionInfo = getActionInfo(activity.actionType);
  const ActionIcon = actionInfo.icon;

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md select-none overflow-y-auto animate-fadeIn">
      <div className="bg-zinc-950 border border-zinc-800 w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden my-auto">
        
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-zinc-800/80 bg-zinc-900/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 border ${actionInfo.color}`}>
              <ActionIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-zinc-100">{actionInfo.title}</h3>
                {activity.billNo && (
                  <span className="font-mono text-xs font-bold text-zinc-200 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                    Bill #{activity.billNo}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 flex items-center gap-2 mt-0.5">
                <User className="h-3.5 w-3.5 text-zinc-500" />
                <span>{activity.performedBy || 'Staff'}</span>
                <span>•</span>
                <Clock className="h-3.5 w-3.5 text-zinc-500" />
                <span>{activity.timestamp ? new Date(activity.timestamp).toLocaleString('en-IN') : 'Recent'}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Action Reason Callout (Mandatory Reason) */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
              Authorization Justification / Reason
            </span>
            <p className="text-sm text-zinc-200 italic font-sans leading-relaxed">
              "{activity.reason || 'No specific reason provided.'}"
            </p>
          </div>

          {/* Bill Meta & Target Information */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-900/50 border border-zinc-800/80 p-4 rounded-2xl text-xs">
            <div>
              <span className="text-[10px] text-zinc-500 uppercase block font-semibold">Doctor / Supplier</span>
              <span className="font-semibold text-zinc-200 text-sm block mt-0.5 truncate">
                {activity.targetName || details.supplierName || details.doctorName || '—'}
              </span>
            </div>

            <div>
              <span className="text-[10px] text-zinc-500 uppercase block font-semibold">Bill / Invoice No</span>
              <span className="font-mono font-bold text-zinc-200 text-sm block mt-0.5">
                {activity.billNo || details.billNo || 'Auto-generated'}
              </span>
            </div>

            <div>
              <span className="text-[10px] text-zinc-500 uppercase block font-semibold">Grand Total Amount</span>
              <span className="font-mono font-bold text-zinc-100 text-sm block mt-0.5">
                {details.grandTotal !== undefined ? formatCurrency(details.grandTotal) : '—'}
              </span>
            </div>
          </div>

          {/* WHAT CHANGED (Before vs After Financial & Item Diffs) */}
          {diffs && (
            <div className="space-y-4 bg-zinc-900/40 border border-amber-500/20 p-5 rounded-2xl">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <FileEdit className="h-4 w-4 text-amber-400" />
                <span>Modification Audit Details (What Changed)</span>
              </h4>

              {/* Financial Totals Comparison */}
              {diffs.grandTotal && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                    <span className="text-[10px] uppercase text-zinc-500 block font-semibold">Previous Grand Total</span>
                    <span className="font-mono text-sm font-semibold text-zinc-400">
                      {formatCurrency(diffs.grandTotal.before)}
                    </span>
                  </div>

                  <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                    <span className="text-[10px] uppercase text-zinc-500 block font-semibold">New Grand Total</span>
                    <span className="font-mono text-sm font-bold text-zinc-100">
                      {formatCurrency(diffs.grandTotal.after)}
                    </span>
                  </div>

                  <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                    <span className="text-[10px] uppercase text-zinc-500 block font-semibold">Net Adjustment</span>
                    <span className={`font-mono text-sm font-bold ${
                      diffs.grandTotal.diff < 0 ? 'text-emerald-400' : diffs.grandTotal.diff > 0 ? 'text-rose-400' : 'text-zinc-300'
                    }`}>
                      {diffs.grandTotal.diff > 0 ? `+${formatCurrency(diffs.grandTotal.diff)}` : formatCurrency(diffs.grandTotal.diff)}
                    </span>
                  </div>
                </div>
              )}

              {/* Modified Items Breakdown */}
              {diffs.modifiedItems && diffs.modifiedItems.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-semibold text-zinc-300 block">
                    Adjusted Rates, Discounts & Tax Rates:
                  </span>
                  <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden bg-zinc-950 text-xs">
                    {diffs.modifiedItems.map((item, idx) => (
                      <div key={idx} className="p-3 space-y-1.5">
                        <div className="font-semibold text-zinc-200 flex items-center justify-between">
                          <span className="uppercase">{item.itemName}</span>
                          <span className="text-[11px] font-mono text-zinc-500">Batch: {item.batchNo}</span>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {item.changes.map((ch, chIdx) => (
                            <span key={chIdx} className="bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded text-[11px] font-mono text-zinc-300 flex items-center gap-1.5">
                              <span className="text-zinc-500 font-sans">{ch.field}:</span>
                              <span className="text-zinc-400 line-through">{ch.oldVal}</span>
                              <ArrowRight className="h-3 w-3 text-amber-400" />
                              <span className="text-amber-300 font-bold">{ch.newVal}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Newly Added Products (if any) */}
              {diffs.addedItems && diffs.addedItems.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <PlusCircle className="h-3.5 w-3.5 text-cyan-400" />
                    Newly Added Products ({diffs.addedItems.length}):
                  </span>
                  <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden bg-zinc-950 text-xs">
                    {diffs.addedItems.map((item, idx) => (
                      <div key={idx} className="p-3 flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-zinc-200 uppercase block">{item.itemName}</span>
                          <span className="text-[11px] font-mono text-zinc-500">
                            Batch: {item.batchNo} • Qty: {item.quantity}
                          </span>
                        </div>
                        <div className="font-mono text-sm font-bold text-cyan-300">
                          {item.amount ? formatCurrency(item.amount) : '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Full Line Items Snapshot Table */}
          {items.length > 0 && (
            <div className="border border-zinc-800 rounded-2xl overflow-hidden bg-zinc-950/60">
              <div className="px-4 py-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <Package className="h-4 w-4 text-zinc-400" />
                  Bill Line Items Snapshot ({items.length})
                </span>
                {summary.grandTotal !== undefined && (
                  <span className="text-xs font-mono font-bold text-zinc-200">
                    Grand Total: {formatCurrency(summary.grandTotal)}
                  </span>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs text-zinc-300">
                  <thead className="bg-zinc-900/90 text-[10px] text-zinc-400 uppercase tracking-wider font-semibold border-b border-zinc-800 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Medicine Name</th>
                      <th className="py-2.5 px-3 font-mono">Batch</th>
                      <th className="py-2.5 px-3 font-mono">Expiry</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-right">MRP</th>
                      <th className="py-2.5 px-3 text-center">Disc%</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50 font-medium">
                    {items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-zinc-900/40">
                        <td className="py-2.5 px-3 text-zinc-500 font-mono">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-semibold text-zinc-200 uppercase">{item.itemName}</td>
                        <td className="py-2.5 px-3 font-mono text-zinc-400">{item.batchNo || '—'}</td>
                        <td className="py-2.5 px-3 font-mono text-zinc-400">{item.expiryDate || '—'}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-zinc-100">{item.quantity}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-zinc-400">
                          {Number(item.mrp) > 0 ? `₹${Number(item.mrp).toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-zinc-300">
                          {item.discount !== undefined ? `${item.discount}%` : '0%'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-zinc-300">
                          ₹{Number(item.rate || item.mrp || 0).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-100">
                          ₹{Number(item.amount || (Number(item.quantity) * Number(item.rate || 0))).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-750 transition-colors cursor-pointer"
          >
            Close Details
          </button>
        </div>
      </div>
    </div>
  );
}
