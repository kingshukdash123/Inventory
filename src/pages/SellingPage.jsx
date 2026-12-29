import { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import SellingBillsList from '../components/SellingBillsList';
import AddSellingBillModal from '../components/AddSellingBillModal';
import SellingBillDetailModal from '../components/SellingBillDetailModal';
import BillPreviewModal from '../components/BillPreviewModal';
import SellingBillReviewModal from '../components/SellingBillReviewModal';
import SecurityPinModal from '../components/SecurityPinModal';
import { useDialog } from '../context/DialogContext';
import { assertOnline } from '../utils/networkUtils';
import { recordSystemActivity } from '../services/systemAuditService';

import { 
  addSellingBillToFirestore, 
  updateSellingBillInFirestore,
  fetchSellingBillsFromFirestore,
  deleteSellingBillFromFirestore,
  publishDraftSellingBillToFirestore,
  subscribeSellingBills
} from '../services/sellingBillService';
import { fetchDoctorsFromFirestore, subscribeDoctors } from '../services/doctorService';

export default function SellingPage({ searchQuery }) {
  const [officialSellingBills, setOfficialSellingBills] = useState([]);
  const [draftSellingBills, setDraftSellingBills] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [selectedSellingBill, setSelectedSellingBill] = useState(null);
  const [sellingBillToEdit, setSellingBillToEdit] = useState(null);
  const [billToPreview, setBillToPreview] = useState(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [reviewDraftBill, setReviewDraftBill] = useState(null);
  const [pinModalConfig, setPinModalConfig] = useState(null);

  const { triggerAlert, triggerConfirm } = useDialog();

  // Load data on mount: parallel initial load to show skeleton, followed by real-time sync
  useEffect(() => {
    async function initData() {
      try {
        setIsFetching(true);
        const [bills, docs] = await Promise.all([
          fetchSellingBillsFromFirestore(),
          fetchDoctorsFromFirestore()
        ]);
        setOfficialSellingBills(bills.filter(b => !b.isDraft));
        setDraftSellingBills(bills.filter(b => b.isDraft));
        setDoctors(docs);
      } catch (error) {
        console.error('Error on initial selling page load:', error);
      } finally {
        setIsFetching(false);
      }
    }

    initData();

    const unsubscribeBills = subscribeSellingBills((bills) => {
      setOfficialSellingBills(bills.filter(b => !b.isDraft));
      setDraftSellingBills(bills.filter(b => b.isDraft));
    });

    const unsubscribeDoctors = subscribeDoctors(setDoctors);

    return () => {
      unsubscribeBills();
      unsubscribeDoctors();
    };
  }, []);

  const handleOpenAddSellingBill = () => {
    setSellingBillToEdit(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEditSellingBill = (sellingBill, isDraft = false) => {
    setSellingBillToEdit({ ...sellingBill, isDraft });
    setIsAddModalOpen(true);
  };

  // Save new bill OR update existing bill (supports Draft and Published modes)
  const handleSaveSellingBill = async (sellingBillData, existingSellingBillId, saveMode = 'firestore') => {
    const isDraft = saveMode === 'local';

    try {
      setIsActionLoading(true);
      let result = null;
      if (existingSellingBillId) {
        // Update existing bill (draft or published)
        result = await updateSellingBillInFirestore(existingSellingBillId, {
          ...sellingBillData,
          isDraft
        });

        if (selectedSellingBill && selectedSellingBill.id === existingSellingBillId) {
          setSelectedSellingBill(result);
        }
      } else {
        // Create brand new bill (draft or published)
        result = await addSellingBillToFirestore({
          ...sellingBillData,
          isDraft
        });
      }
      
      // Refresh doctor balances in dashboard card
      const docs = await fetchDoctorsFromFirestore();
      setDoctors(docs);

      return result;

    } catch (error) {
      console.error('Database save/update bill failed:', error);
      triggerAlert(
        'Error Saving',
        error.message || 'Failed to save selling bill. Verify connection and stock levels.',
        'danger'
      );
      throw error;
    } finally {
      setIsActionLoading(false);
    }
  };

  // Save a Draft Bill directly with 2-Step Verification
  const handlePublishDraftSellingBill = (draftSellingBill) => {
    try {
      assertOnline();
    } catch (netErr) {
      triggerAlert('Network Error', netErr.message, 'danger');
      return;
    }
    setReviewDraftBill(draftSellingBill);
  };

  const handleConfirmDraftReview = () => {
    const draft = reviewDraftBill;
    setReviewDraftBill(null);
    if (!draft) return;

    setPinModalConfig({
      actionTitle: 'Authorize Invoice Publish',
      actionDescription: `Enter 4-digit Security PIN to verify bill ${draft.billNo} and deduct stock items.`,
      requireReason: false,
      reasonPlaceholder: 'e.g. Approved draft sale for doctor (optional)...',
      onSuccess: async ({ reason }) => {
        try {
          assertOnline();
          setIsActionLoading(true);
          const published = await publishDraftSellingBillToFirestore(draft);
          if (selectedSellingBill && selectedSellingBill.id === draft.id) {
            setSelectedSellingBill(published);
          }
          const docs = await fetchDoctorsFromFirestore();
          setDoctors(docs);

          await recordSystemActivity({
            actionType: 'SELLING_BILL_PUBLISH',
            targetCollection: 'selling_bill',
            targetDocId: draft.billNo || draft.id,
            billNo: draft.billNo,
            targetName: draft.doctorName,
            details: {
              billNo: draft.billNo,
              doctorName: draft.doctorName,
              invoiceDate: draft.invoiceDate,
              itemCount: (draft.items || []).length,
              grandTotal: draft.summary?.grandTotal || 0,
              items: (draft.items || []).map(i => ({
                itemName: i.itemName,
                batchNo: i.batchNo,
                expiryDate: i.expiryDate,
                quantity: i.quantity,
                rate: i.rate || i.mrp,
                mrp: i.mrp,
                discount: i.discount,
                amount: i.amount
              })),
              summary: draft.summary || {}
            },
            reason: reason || 'Published draft doctor selling bill'
          }).catch(err => console.warn('Audit error:', err));

          triggerAlert('Invoice Published', `Invoice ${draft.billNo} successfully published and stock deducted!`, 'success');
        } catch (error) {
          console.error('Failed to save draft:', error);
          triggerAlert('Save Failed', error.message || 'Failed to save draft selling bill. Check stock availability.', 'danger');
        } finally {
          setIsActionLoading(false);
          setPinModalConfig(null);
        }
      }
    });
  };

  // Delete bill from Firestore (reverts stock and doctor balances automatically)
  const handleDeleteSellingBill = async (sellingBillId, isDraft = false) => {
    const targetBill = (isDraft ? draftSellingBills : officialSellingBills).find(b => b.id === sellingBillId);

    const isConfirmed = await triggerConfirm(
      'Delete Invoice Confirmation',
      `Are you sure you want to permanently delete this ${isDraft ? 'draft' : 'saved'} selling invoice? ${!isDraft ? 'Reverting this action will restock medicines and reduce doctor outstanding balance.' : ''}`,
      'danger',
      'Delete Invoice'
    );

    if (!isConfirmed) return;

    if (isDraft) {
      try {
        setIsActionLoading(true);
        await deleteSellingBillFromFirestore(sellingBillId);
        if (selectedSellingBill && selectedSellingBill.id === sellingBillId) {
          setSelectedSellingBill(null);
        }
        await recordSystemActivity({
          actionType: 'SELLING_BILL_DELETE',
          targetCollection: 'selling_bill',
          targetDocId: targetBill?.billNo || sellingBillId,
          billNo: targetBill?.billNo || '',
          targetName: targetBill?.doctorName || '',
          details: { 
            isDraft: true,
            billNo: targetBill?.billNo || '',
            doctorName: targetBill?.doctorName || '',
            grandTotal: targetBill?.summary?.grandTotal || 0,
            itemCount: (targetBill?.items || []).length
          },
          reason: 'Deleted draft selling bill'
        }).catch(err => console.warn('Audit error:', err));
      } catch (error) {
        console.error('Database delete failed:', error);
        triggerAlert('Delete Failed', error.message || 'Failed to delete draft bill.', 'danger');
      } finally {
        setIsActionLoading(false);
      }
      return;
    }

    // Published bill requires PIN
    setPinModalConfig({
      actionTitle: 'Authorize Invoice Deletion',
      actionDescription: 'Deleting a published selling bill restocks inventory and adjusts doctor balance. Enter 4-digit PIN to confirm.',
      requireReason: false,
      reasonPlaceholder: 'Reason for deleting published invoice (optional)...',
      onSuccess: async ({ reason }) => {
        try {
          assertOnline();
          setIsActionLoading(true);
          await deleteSellingBillFromFirestore(sellingBillId);
          if (selectedSellingBill && selectedSellingBill.id === sellingBillId) {
            setSelectedSellingBill(null);
          }
          const docs = await fetchDoctorsFromFirestore();
          setDoctors(docs);

          await recordSystemActivity({
            actionType: 'SELLING_BILL_DELETE',
            targetCollection: 'selling_bill',
            targetDocId: targetBill?.billNo || sellingBillId,
            billNo: targetBill?.billNo || '',
            targetName: targetBill?.doctorName || '',
            details: { 
              isDraft: false,
              billNo: targetBill?.billNo || '',
              doctorName: targetBill?.doctorName || '',
              grandTotal: targetBill?.summary?.grandTotal || 0,
              itemCount: (targetBill?.items || []).length,
              items: (targetBill?.items || []).map(i => ({
                itemName: i.itemName,
                batchNo: i.batchNo,
                quantity: i.quantity,
                rate: i.rate || i.mrp,
                amount: i.amount
              }))
            },
            reason: reason || 'Authorized deletion of published doctor invoice'
          }).catch(err => console.warn('Audit error:', err));

          triggerAlert('Invoice Deleted', 'Invoice deleted, medicines restocked, and doctor balance updated.', 'success');
        } catch (error) {
          console.error('Database delete failed:', error);
          triggerAlert('Delete Failed', error.message || 'Failed to delete selling bill. Check connection.', 'danger');
        } finally {
          setIsActionLoading(false);
          setPinModalConfig(null);
        }
      }
    });
  };

  // Calculate sum of outstanding dues from the doctor list
  const totalOutstandingDues = doctors.reduce((sum, d) => sum + (d.dueAmount || 0), 0);

  return (
    <>
      {/* Global Transparent Loader for Async Mutations */}
      {isActionLoading && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/60 backdrop-blur-[2px] space-y-3">
          <div className="relative flex items-center justify-center">
            <Loader2 className="h-10 w-10 text-zinc-100 animate-spin" />
            <div className="absolute h-14 w-14 border border-zinc-100/20 rounded-full animate-ping"></div>
          </div>
          <span className="text-xs text-zinc-300 font-semibold tracking-wide">Saving bill details...</span>
        </div>
      )}

      <SellingBillsList
        officialSellingBills={officialSellingBills}
        draftSellingBills={draftSellingBills}
        doctors={doctors}
        totalOutstandingDues={totalOutstandingDues}
        searchQuery={searchQuery}
        onSelectSellingBill={(sellingBill) => setSelectedSellingBill(sellingBill)}
        onEditSellingBill={handleOpenEditSellingBill}
        onDeleteSellingBill={handleDeleteSellingBill}
        onOpenAddSellingBill={handleOpenAddSellingBill}
        onPublishDraftSellingBill={handlePublishDraftSellingBill}
        onPrintSellingBill={(sellingBill) => setBillToPreview(sellingBill)}
        isFetching={isFetching}
      />

      {/* Add / Edit Selling Bill Modal */}
      <AddSellingBillModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setSellingBillToEdit(null);
        }}
        onSaveSellingBill={handleSaveSellingBill}
        onPrint={(sellingBill) => setBillToPreview(sellingBill)}
        sellingBillToEdit={sellingBillToEdit}
        sellingBills={officialSellingBills}
      />

      {/* Selling Bill Detail View Modal */}
      <SellingBillDetailModal
        sellingBill={selectedSellingBill}
        isOpen={!!selectedSellingBill}
        onClose={() => setSelectedSellingBill(null)}
        onEdit={(sellingBill) => handleOpenEditSellingBill(sellingBill, sellingBill.isDraft)}
        onPrint={(sellingBill) => setBillToPreview(sellingBill)}
      />

      {/* Half-A4 Selling Bill Print Preview Modal */}
      <BillPreviewModal
        isOpen={!!billToPreview}
        onClose={() => setBillToPreview(null)}
        sellingBill={billToPreview}
        doctors={doctors}
      />

      {/* Review Modal for Direct Draft Publish */}
      <SellingBillReviewModal
        isOpen={!!reviewDraftBill}
        onClose={() => setReviewDraftBill(null)}
        onConfirmPublish={handleConfirmDraftReview}
        sellingBillData={reviewDraftBill}
      />

      {/* Reusable Security PIN Modal for Selling Page */}
      <SecurityPinModal
        isOpen={!!pinModalConfig}
        onClose={() => setPinModalConfig(null)}
        onSuccess={pinModalConfig?.onSuccess}
        actionTitle={pinModalConfig?.actionTitle}
        actionDescription={pinModalConfig?.actionDescription}
        requireReason={pinModalConfig?.requireReason}
        reasonPlaceholder={pinModalConfig?.reasonPlaceholder}
      />
    </>
  );
}
