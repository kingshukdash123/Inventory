import { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import CollectionBillsList from '../components/CollectionBillsList';
import AddCollectionBillModal from '../components/AddCollectionBillModal';
import CollectionBillDetailModal from '../components/CollectionBillDetailModal';
import CollectionBillReviewModal from '../components/CollectionBillReviewModal';
import SecurityPinModal from '../components/SecurityPinModal';
import { useDialog } from '../context/DialogContext';
import { assertOnline } from '../utils/networkUtils';
import { recordSystemActivity } from '../services/systemAuditService';

import { 
  addCollectionBillToFirestore, 
  updateCollectionBillInFirestore,
  fetchCollectionBillsFromFirestore,
  deleteCollectionBillFromFirestore,
  publishDraftCollectionBillToFirestore,
  subscribeCollectionBills
} from '../services/collectionBillService';
import { addBillToStock } from '../services/stockService';

export default function CollectionPage({ searchQuery }) {
  const [officialCollectionBills, setOfficialCollectionBills] = useState([]);
  const [draftCollectionBills, setDraftCollectionBills] = useState([]);
  const [selectedCollectionBill, setSelectedCollectionBill] = useState(null);
  const [collectionBillToEdit, setCollectionBillToEdit] = useState(null);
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
        const bills = await fetchCollectionBillsFromFirestore();
        setOfficialCollectionBills(bills.filter(b => !b.isDraft));
        setDraftCollectionBills(bills.filter(b => b.isDraft));
      } catch (error) {
        console.error('Error on initial collection page load:', error);
      } finally {
        setIsFetching(false);
      }
    }

    initData();

    const unsubscribe = subscribeCollectionBills((bills) => {
      setOfficialCollectionBills(bills.filter(b => !b.isDraft));
      setDraftCollectionBills(bills.filter(b => b.isDraft));
    });

    return () => unsubscribe();
  }, []);

  const handleOpenAddCollectionBill = () => {
    setCollectionBillToEdit(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEditCollectionBill = (collectionBill, isDraft = false) => {
    setCollectionBillToEdit({ ...collectionBill, isDraft });
    setIsAddModalOpen(true);
  };

  // Save new bill OR update existing bill (supports Draft and Published modes directly to Firestore)
  const handleSaveCollectionBill = async (collectionBillData, existingCollectionBillId, saveMode = 'firestore') => {
    const isDraft = saveMode === 'local';

    try {
      setIsActionLoading(true);
      let result = null;
      if (existingCollectionBillId) {
        // Update existing bill (draft or published)
        result = await updateCollectionBillInFirestore(existingCollectionBillId, {
          ...collectionBillData,
          isDraft
        });

        if (selectedCollectionBill && selectedCollectionBill.id === existingCollectionBillId) {
          setSelectedCollectionBill(result);
        }
      } else {
        // Create brand new bill (draft or published)
        result = await addCollectionBillToFirestore({
          ...collectionBillData,
          isDraft
        });
      }

      return result;
    } catch (error) {
      console.error('Database save/update bill failed:', error);
      triggerAlert(
        'Error Saving',
        error.message || 'Failed to save bill. Please check your network connection.',
        'danger'
      );
      throw error;
    } finally {
      setIsActionLoading(false);
    }
  };

  // Save a Draft Bill directly with 2-Step Verification
  const handlePublishDraftCollectionBill = (draftCollectionBill) => {
    try {
      assertOnline();
    } catch (netErr) {
      triggerAlert('Network Error', netErr.message, 'danger');
      return;
    }
    setReviewDraftBill(draftCollectionBill);
  };

  const handleConfirmDraftReview = () => {
    const draft = reviewDraftBill;
    setReviewDraftBill(null);
    if (!draft) return;

    setPinModalConfig({
      actionTitle: 'Authorize Stock Publish',
      actionDescription: `Enter 4-digit Security PIN to add bill ${draft.billNo} to live stock.`,
      requireReason: false,
      reasonPlaceholder: 'e.g. Verified draft purchase bill ready for stock (optional)...',
      onSuccess: async ({ reason }) => {
        try {
          assertOnline();
          setIsActionLoading(true);
          const published = await publishDraftCollectionBillToFirestore(draft);
          if (selectedCollectionBill && selectedCollectionBill.id === draft.id) {
            setSelectedCollectionBill(published);
          }
          await recordSystemActivity({
            actionType: 'COLLECTION_BILL_PUBLISH',
            targetCollection: 'collection_bill',
            targetDocId: draft.billNo || draft.id,
            billNo: draft.billNo,
            targetName: draft.supplierName,
            details: {
              billNo: draft.billNo,
              supplierName: draft.supplierName,
              invoiceDate: draft.invoiceDate,
              itemCount: (draft.items || []).length,
              grandTotal: draft.summary?.grandTotal || 0,
              items: (draft.items || []).map(i => ({
                itemName: i.itemName,
                batchNo: i.batchNo,
                expiryDate: i.expiryDate,
                quantity: i.quantity,
                rate: i.doctorRate || i.rate || i.mrp,
                mrp: i.mrp,
                amount: i.amount
              })),
              summary: draft.summary || {}
            },
            reason: reason || 'Published draft collection bill'
          }).catch(err => console.warn('Audit error:', err));

          triggerAlert('Bill Published', `Bill ${draft.billNo} successfully added to inventory!`, 'success');
        } catch (error) {
          console.error('Failed to save draft:', error);
          triggerAlert('Save Failed', error.message || 'Failed to save draft bill. Check network connection.', 'danger');
        } finally {
          setIsActionLoading(false);
          setPinModalConfig(null);
        }
      }
    });
  };

  // Delete bill from Firestore (handles stock subtraction automatically in the service)
  const handleDeleteCollectionBill = async (collectionBillId, isDraft = false) => {
    const targetBill = (isDraft ? draftCollectionBills : officialCollectionBills).find(b => b.id === collectionBillId);

    const isConfirmed = await triggerConfirm(
      'Delete Confirmation',
      `Are you sure you want to permanently delete this ${isDraft ? 'draft' : 'saved'} collection bill? ${!isDraft ? 'This will remove stock from inventory.' : ''}`,
      'danger',
      'Delete Bill'
    );

    if (!isConfirmed) return;

    // If it's a draft bill, delete directly
    if (isDraft) {
      try {
        setIsActionLoading(true);
        await deleteCollectionBillFromFirestore(collectionBillId);
        if (selectedCollectionBill && selectedCollectionBill.id === collectionBillId) {
          setSelectedCollectionBill(null);
        }
        await recordSystemActivity({
          actionType: 'COLLECTION_BILL_DELETE',
          targetCollection: 'collection_bills',
          targetDocId: targetBill?.billNo || collectionBillId,
          billNo: targetBill?.billNo || '',
          targetName: targetBill?.supplierName || '',
          details: { 
            isDraft: true,
            billNo: targetBill?.billNo || '',
            supplierName: targetBill?.supplierName || '',
            grandTotal: targetBill?.summary?.grandTotal || 0,
            itemCount: (targetBill?.items || []).length
          },
          reason: 'Deleted draft collection bill'
        }).catch(err => console.warn('Audit error:', err));
      } catch (error) {
        console.error('Database delete failed:', error);
        triggerAlert('Delete Failed', error.message || 'Failed to delete draft bill. Check network connection.', 'danger');
      } finally {
        setIsActionLoading(false);
      }
      return;
    }

    // If published bill, require PIN
    setPinModalConfig({
      actionTitle: 'Authorize Bill Deletion',
      actionDescription: 'Deleting a published collection bill removes stock. Enter 4-digit PIN to confirm.',
      requireReason: false,
      reasonPlaceholder: 'Reason for deleting published bill (optional)...',
      onSuccess: async ({ reason }) => {
        try {
          assertOnline();
          setIsActionLoading(true);
          await deleteCollectionBillFromFirestore(collectionBillId);
          if (selectedCollectionBill && selectedCollectionBill.id === collectionBillId) {
            setSelectedCollectionBill(null);
          }
          await recordSystemActivity({
            actionType: 'COLLECTION_BILL_DELETE',
            targetCollection: 'collection_bill',
            targetDocId: targetBill?.billNo || collectionBillId,
            billNo: targetBill?.billNo || '',
            targetName: targetBill?.supplierName || '',
            details: { 
              isDraft: false,
              billNo: targetBill?.billNo || '',
              supplierName: targetBill?.supplierName || '',
              grandTotal: targetBill?.summary?.grandTotal || 0,
              itemCount: (targetBill?.items || []).length,
              items: (targetBill?.items || []).map(i => ({
                itemName: i.itemName,
                batchNo: i.batchNo,
                quantity: i.quantity,
                rate: i.doctorRate || i.rate || i.mrp,
                amount: i.amount
              }))
            },
            reason: reason || 'Authorized deletion of published collection bill'
          }).catch(err => console.warn('Audit error:', err));

          triggerAlert('Bill Deleted', 'Collection bill deleted and inventory safely updated.', 'success');
        } catch (error) {
          console.error('Database delete failed:', error);
          triggerAlert('Delete Failed', error.message || 'Failed to delete bill. Check network connection.', 'danger');
        } finally {
          setIsActionLoading(false);
          setPinModalConfig(null);
        }
      }
    });
  };

  const handleAddToStock = async (collectionBill) => {
    if (collectionBill.addedToStock) {
      triggerAlert(
        'Already Synchronized',
        `Medicine items from bill ${collectionBill.billNo} are already synchronized with stock inventory.`,
        'info'
      );
      return;
    }

    const isConfirmed = await triggerConfirm(
      'Sync to Stock Confirmation',
      `Are you sure you want to add medicine items from bill ${collectionBill.billNo} to the live stock inventory?`,
      'info',
      'Add to Stock'
    );

    if (!isConfirmed) return;

    try {
      setIsActionLoading(true);
      await addBillToStock(collectionBill);

      // Update state in official bills list
      setOfficialCollectionBills((prev) =>
        prev.map((b) => (b.id === collectionBill.id ? { ...b, addedToStock: true } : b))
      );

      // Update selected bill detail state
      setSelectedCollectionBill((prev) =>
        prev ? { ...prev, addedToStock: true } : null
      );

      triggerAlert(
        'Stock Synchronized',
        `Successfully added bill ${collectionBill.billNo} medicine items to stock inventory!`,
        'success'
      );
    } catch (error) {
      console.error('Failed to add bill to stock:', error);
      triggerAlert(
        'Synchronization Failed',
        'An error occurred while adding items to stock. Please check your network connection.',
        'danger'
      );
    } finally {
      setIsActionLoading(false);
    }
  };

  return (
    <>
      {/* Global Transparent Loader for Async Mutations */}
      {isActionLoading && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/60 backdrop-blur-[2px] space-y-3">
          <div className="relative flex items-center justify-center">
            <Loader2 className="h-10 w-10 text-zinc-100 animate-spin" />
            <div className="absolute h-14 w-14 border border-zinc-100/20 rounded-full animate-ping"></div>
          </div>
          <span className="text-xs text-zinc-300 font-semibold tracking-wide">Syncing with database...</span>
        </div>
      )}

      <CollectionBillsList
        officialCollectionBills={officialCollectionBills}
        draftCollectionBills={draftCollectionBills}
        searchQuery={searchQuery}
        onSelectCollectionBill={(collectionBill) => setSelectedCollectionBill(collectionBill)}
        onEditCollectionBill={handleOpenEditCollectionBill}
        onDeleteCollectionBill={handleDeleteCollectionBill}
        onOpenAddCollectionBill={handleOpenAddCollectionBill}
        onPublishDraftCollectionBill={handlePublishDraftCollectionBill}
        onAddToStock={handleAddToStock}
        isFetching={isFetching}
      />

      {/* Add / Edit Collection Bill Modal */}
      <AddCollectionBillModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setCollectionBillToEdit(null);
        }}
        onSaveCollectionBill={handleSaveCollectionBill}
        collectionBillToEdit={collectionBillToEdit}
      />

      {/* Collection Bill Detail View Modal */}
      <CollectionBillDetailModal
        collectionBill={selectedCollectionBill}
        isOpen={!!selectedCollectionBill}
        onClose={() => setSelectedCollectionBill(null)}
        onEdit={(collectionBill) => handleOpenEditCollectionBill(collectionBill, collectionBill.isDraft)}
        onAddToStock={handleAddToStock}
      />

      {/* Review Modal for Direct Draft Publish */}
      <CollectionBillReviewModal
        isOpen={!!reviewDraftBill}
        onClose={() => setReviewDraftBill(null)}
        onConfirmPublish={handleConfirmDraftReview}
        collectionBillData={reviewDraftBill}
      />

      {/* Reusable Security PIN Modal for Collection Page */}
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
