import { useState } from 'react';
import { 
  Building2, 
  Calendar, 
  AlertTriangle, 
  Check, 
  X, 
  Package, 
  Receipt 
} from 'lucide-react';
import { formatCurrency, formatDate } from '../utils/calculations';

export default function CollectionBillReviewModal({
  isOpen,
  onClose,
  onConfirmPublish,
  collectionBillData
}) {
  const [hasVerified, setHasVerified] = useState(false);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setHasVerified(false);
    }
  }

  if (!isOpen || !collectionBillData) return null;

  const items = collectionBillData.items || [];
  const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  const totalAmount = items.reduce((sum, i) => sum + (Number(i.amount) || (Number(i.quantity) * Number(i.nettRate)) || 0), 0);

  const handleConfirm = () => {
    if (!hasVerified) return;
    onConfirmPublish();
  };

  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-zinc-950 border border-zinc-800 w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden my-auto">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800/80 bg-zinc-900/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-bold">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <span>Purchase Review Before Publishing</span>
                <span className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded font-mono font-medium">
                  Step 1 of 2
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                Verify all medicine line items, batches, and quantities before committing to inventory.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          
          {/* Bill Meta Summary Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-900/80 border border-zinc-800 p-4 rounded-xl text-xs">
            <div className="flex items-center gap-2.5">
              <Building2 className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="text-[11px] text-zinc-500 block">Pharma Supplier</span>
                <span className="font-semibold text-zinc-200 text-sm truncate block max-w-[200px]">
                  {collectionBillData.supplierName || 'Unknown Supplier'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Receipt className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="text-[11px] text-zinc-500 block">Invoice / Bill No</span>
                <span className="font-mono font-bold text-zinc-200 text-sm block">
                  {collectionBillData.billNo || 'Auto-generated'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="text-[11px] text-zinc-500 block">Invoice Date</span>
                <span className="font-semibold text-zinc-200 text-sm block">
                  {formatDate(collectionBillData.invoiceDate)}
                </span>
              </div>
            </div>
          </div>

          {/* Prominent Irreversible Warning Alert */}
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1">
              <span className="font-bold text-amber-200 block text-sm">
                Permanent Inventory Commitment Notice
              </span>
              <p className="text-zinc-300 leading-relaxed text-[11px]">
                Once published, these medicines will be <strong>immediately added to your live store stock</strong>. To preserve inventory audit integrity, <strong>published collection bills cannot be edited</strong>. If you discover a mistake later, the bill must be cancelled.
              </p>
            </div>
          </div>

          {/* Itemized Table */}
          <div className="border border-zinc-800 rounded-xl overflow-hidden bg-zinc-950">
            <div className="px-4 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-300 flex items-center gap-2">
                <Package className="h-4 w-4 text-zinc-400" />
                Line Items to be Stocked ({items.length} products)
              </span>
              <span className="text-zinc-400 font-mono">
                Total Quantity: <strong className="text-zinc-200">{totalQty} units</strong>
              </span>
            </div>

            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-900/90 sticky top-0 text-[11px] text-zinc-400 border-b border-zinc-800 uppercase font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Medicine Name</th>
                    <th className="py-2.5 px-3 text-center">Batch No</th>
                    <th className="py-2.5 px-3 text-center">Expiry</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Purchase Rate</th>
                    <th className="py-2.5 px-3 text-right">Total Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-medium text-[11px]">
                  {items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-zinc-900/50">
                      <td className="py-2.5 px-3 text-zinc-500 font-mono">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-semibold text-zinc-100">{item.itemName}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-300">{item.batchNo || 'N/A'}</td>
                      <td className="py-2.5 px-3 text-center font-mono text-zinc-400">{item.expiryDate || 'N/A'}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-400">{item.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-300">{formatCurrency(item.nettRate || item.purchaseRate || 0)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-100">
                        {formatCurrency(Number(item.amount) || ((Number(item.quantity) || 0) * (Number(item.nettRate) || 0)))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Total Row */}
            <div className="p-3.5 bg-zinc-900/80 border-t border-zinc-800 flex items-center justify-between text-xs font-semibold">
              <span className="text-zinc-400">Total Purchase Amount:</span>
              <span className="text-base font-bold text-zinc-100 font-mono">
                {formatCurrency(totalAmount)}
              </span>
            </div>
          </div>

          {/* Verification Checkbox */}
          <div className="p-3.5 bg-zinc-900/50 border border-zinc-800 rounded-xl">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={hasVerified}
                onChange={(e) => setHasVerified(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500 cursor-pointer"
              />
              <span className="text-xs text-zinc-200 select-none">
                <strong>I have verified all medicine line items, batches, and quantities</strong> against the physical supplier invoice. I confirm adding these items to live stock.
              </span>
            </label>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-zinc-800/80 bg-zinc-900/60 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            ← Back to Edit Form
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={!hasVerified}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2 rounded-lg text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-md shadow-emerald-950/40"
          >
            <Check className="h-4 w-4" />
            <span>Confirm & Enter PIN (Step 2) →</span>
          </button>
        </div>
      </div>
    </div>
  );
}
