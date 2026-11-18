import { useState } from 'react';
import { 
  Calendar, 
  AlertTriangle, 
  X, 
  Package, 
  Receipt,
  User,
  ShieldCheck
} from 'lucide-react';
import { formatCurrency, formatDate, calculateSellingLineItem } from '../utils/calculations';

export default function SellingBillReviewModal({
  isOpen,
  onClose,
  onConfirmPublish,
  sellingBillData,
  isEditMode = false
}) {
  const [hasVerified, setHasVerified] = useState(false);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setHasVerified(false);
    }
  }

  if (!isOpen || !sellingBillData) return null;

  // Always normalize / calculate line items so rate, amount, and nettRate are 100% computed
  const rawItems = sellingBillData.items || [];
  const items = rawItems.map(calculateSellingLineItem);
  const summary = sellingBillData.summary || {};

  const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);

  // Taxable subtotal (rate * qty)
  const taxableSubtotal = summary.totalTaxable !== undefined
    ? Number(summary.totalTaxable)
    : items.reduce((sum, i) => sum + (Number(i.quantity || 0) * Number(i.rate || 0)), 0);

  // Total GST (CGST + SGST)
  const totalGst = summary.totalGst !== undefined 
    ? Number(summary.totalGst) 
    : (((Number(summary.totalCgst) || 0) + (Number(summary.totalSgst) || 0)) ||
       items.reduce((sum, i) => sum + (Number(i.quantity || 0) * ((Number(i.cgstAmount) || 0) + (Number(i.sgstAmount) || 0))), 0));

  // Fixed discount
  const fixedDiscount = Number(summary.fixedDiscount !== undefined ? summary.fixedDiscount : (sellingBillData.fixedDiscount || 0));

  // Items Net Total
  const itemsNetTotal = summary.totalAmount !== undefined
    ? Number(summary.totalAmount)
    : items.reduce((sum, i) => sum + Number(i.amount || 0), 0);

  // Grand Total
  const grandTotal = summary.grandTotal !== undefined 
    ? Number(summary.grandTotal) 
    : Math.max(0, itemsNetTotal - fixedDiscount);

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
            <div className="h-9 w-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 font-bold">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <span>{isEditMode ? 'Doctor Bill Financial Revision Review' : 'Doctor Invoice Review Before Publishing'}</span>
                <span className="text-xs bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded font-mono font-medium">
                  Step 1 of 2
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                {isEditMode 
                  ? 'Review adjusted tax, rates, and financial figures before updating doctor ledger.' 
                  : 'Double-check doctor details, line items, batches, and prices before committing.'}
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
          
          {/* Bill Meta Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-900/80 border border-zinc-800 p-4 rounded-xl text-xs">
            <div className="flex items-center gap-2.5">
              <User className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="text-[11px] text-zinc-500 block">Doctor / Client</span>
                <span className="font-semibold text-zinc-200 text-sm truncate block max-w-[200px]">
                  {sellingBillData.doctorName || 'Unknown Doctor'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Receipt className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="text-[11px] text-zinc-500 block">Invoice / Bill No</span>
                <span className="font-mono font-bold text-zinc-200 text-sm block">
                  {sellingBillData.billNo || 'Auto-assigned'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="text-[11px] text-zinc-500 block">Invoice Date</span>
                <span className="font-semibold text-zinc-200 text-sm block">
                  {formatDate(sellingBillData.invoiceDate)}
                </span>
              </div>
            </div>
          </div>

          {/* Prominent Warning Alert */}
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="font-bold text-amber-300">
                {isEditMode ? 'Notice: Modifying Published Financials' : 'Notice: Live Inventory & Ledger Deduction'}
              </h4>
              <p className="text-zinc-300 leading-relaxed text-[11px]">
                {isEditMode
                  ? 'Existing medicine batches and stock deductions are safely preserved. Outstanding doctor balance and tax breakdowns will be atomically recalculated.'
                  : 'Publishing will immediately deduct the quantities listed below from active stock batches and record this sale in the Doctor ledger.'}
              </p>
            </div>
          </div>

          {/* Itemized Line Items Table */}
          <div className="border border-zinc-800 rounded-xl overflow-hidden bg-zinc-950/60">
            <div className="px-4 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                <Package className="h-4 w-4 text-zinc-400" />
                Line Items ({items.length})
              </span>
              <span className="text-xs font-mono text-zinc-400 font-semibold">
                Total Units: {totalQty}
              </span>
            </div>

            <div className="max-h-60 overflow-y-auto">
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
                    <th className="py-2.5 px-3 text-right">Tax%</th>
                    <th className="py-2.5 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/50 font-medium">
                  {items.map((item, idx) => {
                    const lineRate = Number(item.rate) || 0;
                    const lineAmount = Number(item.amount) || (Number(item.quantity || 0) * Number(item.nettRate || lineRate));
                    const totalTax = (Number(item.cgstPercent) || 0) + (Number(item.sgstPercent) || 0);

                    return (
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
                          {item.discount ? `${item.discount}%` : '0%'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-zinc-300">
                          ₹{lineRate.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-zinc-400">
                          {totalTax > 0 ? `${totalTax}%` : '0%'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-100">
                          ₹{lineAmount.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Breakdown Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-zinc-900/60 border border-zinc-800 p-3 rounded-xl">
              <span className="text-[10px] uppercase text-zinc-500 block font-semibold">Taxable Subtotal</span>
              <span className="font-mono text-sm font-semibold text-zinc-200">
                {formatCurrency(taxableSubtotal)}
              </span>
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800 p-3 rounded-xl">
              <span className="text-[10px] uppercase text-zinc-500 block font-semibold">Taxes (CGST + SGST)</span>
              <span className="font-mono text-sm font-semibold text-zinc-300">
                +{formatCurrency(totalGst)}
              </span>
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800 p-3 rounded-xl">
              <span className="text-[10px] uppercase text-zinc-500 block font-semibold">Fixed Discount</span>
              <span className="font-mono text-sm font-semibold text-zinc-300">
                {fixedDiscount > 0 ? `-${formatCurrency(fixedDiscount)}` : '₹0.00'}
              </span>
            </div>

            <div className="bg-zinc-900 border border-cyan-500/30 p-3 rounded-xl">
              <span className="text-[10px] uppercase text-cyan-400 block font-bold">Grand Total</span>
              <span className="font-mono text-base font-bold text-cyan-200">
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>

          {/* Double-Check Acknowledgement Checkbox */}
          <div className="p-4 bg-zinc-900/80 border border-zinc-800/90 rounded-xl flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              id="verifyCheckSelling"
              checked={hasVerified}
              onChange={(e) => setHasVerified(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-950 text-cyan-500 focus:ring-cyan-500 cursor-pointer"
            />
            <label htmlFor="verifyCheckSelling" className="text-xs text-zinc-300 cursor-pointer leading-relaxed">
              <strong className="text-zinc-100 font-semibold block">
                I have verified all medicine names, batches, rates, and tax calculations.
              </strong>
              I confirm that these figures are correct.
            </label>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            Back to Edit
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={!hasVerified}
            className="flex items-center gap-2 bg-cyan-500 hover:bg-cyan-400 disabled:bg-zinc-800 disabled:text-zinc-600 disabled:border-zinc-700/50 text-zinc-950 text-xs font-bold px-5 py-2.5 rounded-lg shadow-sm transition-all"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Proceed to PIN Verification (Step 2)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
