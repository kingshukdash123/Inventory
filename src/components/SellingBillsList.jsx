import { useState } from 'react';
import { 
  Receipt, 
  Eye, 
  EyeOff,
  Edit3,
  Trash2, 
  Users, 
  Calendar, 
  TrendingUp,
  FileText,
  DollarSign,
  Plus,
  HardDrive,
  UploadCloud,
  Database,
  AlertCircle,
  Printer
} from 'lucide-react';
import { formatCurrency, formatDate } from '../utils/calculations';

const isTaxIdEmpty = (val) => {
  if (!val) return true;
  const str = String(val).trim();
  if (!str) return true;
  const upper = str.toUpperCase();
  return upper === 'N/A' || upper === 'NA' || upper === 'NONE' || upper === '-' || upper === 'NULL' || upper === 'UNDEFINED';
};

export default function SellingBillsList({ 
  officialSellingBills = [], 
  draftSellingBills = [],
  doctors = [],
  totalOutstandingDues = 0,
  searchQuery, 
  onSelectSellingBill, 
  onEditSellingBill,
  onDeleteSellingBill, 
  onOpenAddSellingBill,
  onPublishDraftSellingBill,
  onPrintSellingBill,
  isFetching = false
}) {
  const [sellingBillMode, setSellingBillMode] = useState('official'); // 'official' (Published) | 'draft'
  const [showStats, setShowStats] = useState(false);

  const currentSellingBills = sellingBillMode === 'official' ? officialSellingBills : draftSellingBills;

  const getDoctorTaxId = (bill) => {
    const directTaxId = bill.doctorTaxId || bill.taxId || bill.gstin;
    if (!isTaxIdEmpty(directTaxId)) return String(directTaxId).trim();
    if (doctors && doctors.length && bill.doctorName) {
      const matched = doctors.find(
        (d) => d.name?.trim().toLowerCase() === bill.doctorName?.trim().toLowerCase()
      );
      if (matched) {
        const docTaxId = matched.taxId || matched.gstin;
        if (!isTaxIdEmpty(docTaxId)) return String(docTaxId).trim();
      }
    }
    return '';
  };

  // Filter and sort logic (order by invoice date descending, tie-break by createdAt)
  const getInvoiceDateTimestamp = (bill) => {
    if (bill.invoiceDate) {
      const parsed = new Date(bill.invoiceDate).getTime();
      if (!isNaN(parsed)) return parsed;
    }
    return 0;
  };

  const getCreatedAtTimestamp = (bill) => {
    if (bill.createdAt) {
      if (typeof bill.createdAt?.toDate === 'function') {
        return bill.createdAt.toDate().getTime();
      }
      if (typeof bill.createdAt === 'string') {
        const parsed = new Date(bill.createdAt).getTime();
        if (!isNaN(parsed)) return parsed;
      }
      if (bill.createdAt instanceof Date) {
        return bill.createdAt.getTime();
      }
    }
    return 0;
  };

  const filteredSellingBills = currentSellingBills
    .filter((sellingBill) => {
      const formattedDate = formatDate(sellingBill.invoiceDate);
      return (
        (sellingBill.billNo || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (sellingBill.doctorName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (sellingBill.doctorPhone || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (sellingBill.doctorAddress || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (sellingBill.doctorTaxId || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        ((sellingBill.doctorDlNo || sellingBill.dlNo) || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (formattedDate || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (sellingBill.invoiceDate || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (sellingBill.items || []).some(item => (item.itemName || '').toLowerCase().includes(searchQuery.toLowerCase()))
      );
    })
    .sort((a, b) => {
      const dateA = getInvoiceDateTimestamp(a);
      const dateB = getInvoiceDateTimestamp(b);
      if (dateA !== dateB) {
        return dateB - dateA;
      }
      return getCreatedAtTimestamp(b) - getCreatedAtTimestamp(a);
    });

  // Calculate Dashboard Metrics strictly for Published Bills (Net grandTotal after fixedDiscount)
  const metrics = officialSellingBills.reduce((acc, sellingBill) => {
    const summary = sellingBill.summary || {};
    acc.totalAmount += summary.grandTotal !== undefined
      ? summary.grandTotal
      : Math.max(0, (summary.totalAmount || 0) - (summary.fixedDiscount || 0));
    acc.totalGst += summary.totalGst || 0;
    acc.totalItems += summary.totalItems || 0;
    return acc;
  }, { totalAmount: 0, totalGst: 0, totalItems: 0 });

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      
      {/* Header Title & Mode Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-100 tracking-tight flex items-center gap-2">
            <Receipt className="h-5 w-5 text-zinc-400" />
            Medicine Selling Bills
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Generate and manage invoices for doctors, track stock levels, and monitor outstanding totals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowStats((prev) => !prev)}
            className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 px-3 py-2 rounded-lg text-xs font-semibold transition-all active:scale-95 cursor-pointer"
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

          {/* Toggle Switch between Published Bills & Draft Bills */}
          <div className="flex items-center bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
            <button
              onClick={() => setSellingBillMode('official')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                sellingBillMode === 'official'
                  ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              <span>Saved Bills ({officialSellingBills.length})</span>
            </button>

            <button
              onClick={() => setSellingBillMode('draft')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                sellingBillMode === 'draft'
                  ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Draft Bills ({draftSellingBills.length})</span>
            </button>
          </div>

          <button
            onClick={onOpenAddSellingBill}
            className="flex items-center justify-center gap-2 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-bold px-4 py-2 rounded-lg shadow-sm transition-all active:scale-95 border border-zinc-200/20"
          >
            <Plus className="h-4 w-4" />
            <span>Create Doctor Bill</span>
          </button>
        </div>
      </div>

      {/* Published Store Metrics Cards (initially hidden, toggled via header button) */}
      {showStats && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Bills */}
        <div className="bg-zinc-900/90 border border-zinc-800 p-4 rounded-xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Total Invoices</span>
            <div className="p-2 rounded-lg bg-zinc-800/80 text-zinc-350 border border-zinc-700/60">
              <FileText className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            {isFetching ? (
              <div className="h-7 w-12 bg-zinc-800 rounded animate-pulse mt-1"></div>
            ) : (
              <h3 className="text-2xl font-bold text-zinc-100">{officialSellingBills.length}</h3>
            )}
            <p className="text-[11px] text-zinc-500 mt-0.5">{metrics.totalItems} total line items</p>
          </div>
        </div>

        {/* Total Amount */}
        <div className="bg-zinc-900/90 border border-zinc-800 p-4 rounded-xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Total Goods Sold</span>
            <div className="p-2 rounded-lg bg-zinc-800/80 text-zinc-350 border border-zinc-700/60">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            {isFetching ? (
              <div className="h-7 w-24 bg-zinc-800 rounded animate-pulse mt-1"></div>
            ) : (
              <h3 className="text-2xl font-bold text-zinc-100">{formatCurrency(metrics.totalAmount)}</h3>
            )}
            <p className="text-[11px] text-zinc-500 mt-0.5">Value of medicine sold to doctors</p>
          </div>
        </div>

        {/* Total Outstanding Dues */}
        <div className="bg-zinc-900/90 border border-zinc-800 p-4 rounded-xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Outstanding Doctor Dues</span>
            <div className="p-2 rounded-lg bg-zinc-800/80 text-zinc-350 border border-zinc-700/60">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            {isFetching ? (
              <div className="h-7 w-24 bg-zinc-800 rounded animate-pulse mt-1"></div>
            ) : (
              <h3 className="text-2xl font-bold text-zinc-100 text-amber-400">{formatCurrency(totalOutstandingDues)}</h3>
            )}
            <p className="text-[11px] text-zinc-500 mt-0.5">Dues collected in Payment Collection</p>
          </div>
        </div>

        {/* Total CGST & SGST */}
        <div className="bg-zinc-900/90 border border-zinc-800 p-4 rounded-xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Taxes Collected (GST)</span>
            <div className="p-2 rounded-lg bg-zinc-800/80 text-zinc-350 border border-zinc-700/60">
              <Receipt className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            {isFetching ? (
              <div className="h-7 w-20 bg-zinc-800 rounded animate-pulse mt-1"></div>
            ) : (
              <h3 className="text-2xl font-bold text-zinc-100">
                {formatCurrency(metrics.totalGst)}
              </h3>
            )}
            <p className="text-[11px] text-zinc-500 mt-0.5">
              CGST + SGST tax components
            </p>
          </div>
        </div>
      </div>
      )}

      {/* Notice Banner when in Draft Bills Mode */}
      {sellingBillMode === 'draft' && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Draft Mode:</strong> Draft bills are saved locally and are **excluded** from doctor balances and stock reductions until saved.
            </span>
          </div>
          <span className="text-[11px] bg-amber-500/20 px-2 py-0.5 rounded font-mono font-medium text-amber-200">
            {draftSellingBills.length} drafts
          </span>
        </div>
      )}

      {/* Table Section Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <span className="text-xs font-medium text-zinc-400 flex items-center gap-2">
          {sellingBillMode === 'official' ? (
            <>
              <Database className="h-4 w-4 text-zinc-400" />
              Saved Invoices
            </>
          ) : (
            <>
              <HardDrive className="h-4 w-4 text-amber-400" />
              Draft Invoices
            </>
          )}
        </span>
        <span className="text-xs text-zinc-500">
          Showing <strong className="text-zinc-300">{filteredSellingBills.length}</strong> of {currentSellingBills.length} items
        </span>
      </div>

      {/* Bills Table Card */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl overflow-hidden shadow-xl min-h-[200px] relative">
        {isFetching ? (
          <div className={`overflow-auto min-h-[250px] relative ${showStats ? 'max-h-[calc(100vh-320px)]' : 'max-h-[calc(100vh-220px)]'}`}>
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-950 sticky top-0 text-zinc-400 font-semibold border-b border-zinc-800 uppercase tracking-wider text-[11px] z-10">
                <tr>
                  <th className="py-3.5 px-4">Bill No</th>
                  <th className="py-3.5 px-4">Doctor</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4 text-center">Items</th>
                  <th className="py-3.5 px-4 text-right">GST</th>
                  <th className="py-3.5 px-4 text-right">Grand Total</th>
                  <th className="py-3.5 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {[...Array(5)].map((_, index) => (
                  <tr key={index} className="animate-pulse">
                    <td className="py-4 px-4"><div className="h-3.5 bg-zinc-800 rounded w-20"></div></td>
                    <td className="py-4 px-4"><div className="h-3.5 bg-zinc-800 rounded w-36"></div></td>
                    <td className="py-4 px-4"><div className="h-3.5 bg-zinc-800 rounded w-24"></div></td>
                    <td className="py-4 px-4 text-center"><div className="h-5 bg-zinc-800 rounded w-16 mx-auto"></div></td>
                    <td className="py-4 px-4 text-right"><div className="h-3.5 bg-zinc-800 rounded w-10 ml-auto"></div></td>
                    <td className="py-4 px-4 text-right"><div className="h-3.5 bg-zinc-800 rounded w-16 ml-auto font-bold"></div></td>
                    <td className="py-4 px-4 text-center"><div className="h-7 bg-zinc-800 rounded w-20 mx-auto"></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : filteredSellingBills.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-zinc-800/80 flex items-center justify-center mx-auto text-zinc-500">
              {sellingBillMode === 'official' ? <Database className="h-6 w-6" /> : <HardDrive className="h-6 w-6" />}
            </div>
            <h4 className="text-sm font-semibold text-zinc-300">
              {sellingBillMode === 'official' ? 'No Saved Selling Bills' : 'No Draft Bills'}
            </h4>
            <p className="text-xs text-zinc-550 max-w-sm mx-auto">
              {sellingBillMode === 'official' 
                ? 'No saved doctor selling bills yet. Click "Create Doctor Bill" to generate one.'
                : 'No draft bills saved yet. Click "Save Draft" in the billing form to create drafts.'}
            </p>
          </div>
        ) : (
          <div className={`overflow-auto min-h-[250px] relative ${showStats ? 'max-h-[calc(100vh-320px)]' : 'max-h-[calc(100vh-220px)]'}`}>
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-950 sticky top-0 text-zinc-400 font-semibold border-b border-zinc-800 uppercase tracking-wider text-[11px] z-10">
                <tr>
                  <th className="py-3.5 px-4">Bill No</th>
                  <th className="py-3.5 px-4">Doctor</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4 text-center">Items</th>
                  <th className="py-3.5 px-4 text-right">GST</th>
                  <th className="py-3.5 px-4 text-right">Grand Total</th>
                  <th className="py-3.5 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-medium">
                {filteredSellingBills.map((sellingBill) => {
                  const summary = sellingBill.summary || {};
                  const doctorTaxId = getDoctorTaxId(sellingBill);
                  const isDoctorTaxIdMissing = isTaxIdEmpty(doctorTaxId);
                  return (
                    <tr 
                      key={sellingBill.id}
                      onClick={() => onSelectSellingBill(sellingBill)}
                      className="hover:bg-zinc-800/40 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-4 font-mono font-semibold text-zinc-200">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span>{sellingBill.billNo}</span>
                          {sellingBillMode === 'draft' ? (
                            <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[9px] px-1.5 py-0.2 rounded font-sans font-normal">
                              Draft
                            </span>
                          ) : (
                            <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[9px] px-1.5 py-0.2 rounded font-sans font-normal">
                              Saved
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-200">
                        <div className="flex items-center gap-2">
                          <Users className="h-3.5 w-3.5 text-zinc-550 shrink-0" />
                          <span className="truncate max-w-[220px] font-bold text-zinc-100">
                            {sellingBill.doctorName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-400 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono">
                          <Calendar className="h-3 w-3 text-zinc-500" />
                          <span>{formatDate(sellingBill.invoiceDate)}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded text-[11px]">
                          {summary.totalItems || (sellingBill.items || []).length} products
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-zinc-400">
                        {formatCurrency(summary.totalGst)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-zinc-100 text-sm">
                        {formatCurrency(summary.grandTotal)}
                      </td>
                      <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => onSelectSellingBill(sellingBill)}
                            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-450 hover:text-zinc-100 transition-colors"
                            title="View Selling Bill Details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => {
                              if (!onPrintSellingBill) return;
                              if (!sellingBill.doctorTaxId && doctorTaxId) {
                                onPrintSellingBill({ ...sellingBill, doctorTaxId });
                              } else {
                                onPrintSellingBill(sellingBill);
                              }
                            }}
                            className={`p-1.5 rounded-md hover:bg-zinc-800 transition-colors ${
                              isDoctorTaxIdMissing
                                ? 'text-red-500 hover:text-red-400'
                                : 'text-zinc-450 hover:text-zinc-100'
                            }`}
                            title={
                              isDoctorTaxIdMissing
                                ? "Print / Preview Invoice (Warning: Tax ID is missing)"
                                : "Print / Preview Invoice (Half-A4)"
                            }
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => onEditSellingBill(sellingBill, sellingBillMode === 'draft')}
                            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-450 hover:text-zinc-100 transition-colors"
                            title="Edit Invoiced items"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          {sellingBillMode === 'draft' && (
                            <button
                              onClick={() => onPublishDraftSellingBill(sellingBill)}
                              className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-450 hover:text-zinc-100 transition-colors"
                              title="Save Bill & Deduct Stock"
                            >
                              <UploadCloud className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => onDeleteSellingBill(sellingBill.id, sellingBillMode === 'draft')}
                            className="p-1.5 rounded-md hover:bg-rose-500/10 text-zinc-450 hover:text-rose-450 transition-colors"
                            title="Delete Invoice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
