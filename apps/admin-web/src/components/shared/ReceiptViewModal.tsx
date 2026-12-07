import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { X, Printer, Ban } from 'lucide-react';
import {
    OfficialReceiptSheet,
    ReceiptPrintPortal,
    type OfficialReceiptData,
    receiptNumberToWords,
    triggerReceiptPrintPortal
} from './OfficialReceiptSheet';
import { PrintOptionsModal } from './PrintOptionsModal';
import { type PrintLayoutSettings } from '../../utils/printLayout';
import './ReceiptViewModal.css';

interface ReceiptViewModalProps {
    receiptId: string;
    onClose: () => void;
}

interface ReceiptData {
    id: string;
    receipt_number: number;
    item_receipt_number?: number | null;
    receipt_type?: string | null;
    item_type?: string | null;
    receipt_date: string;
    total_amount: number;
    amount_paid: number;
    payment_mode: string;
    is_cancelled?: boolean | null;
    admission_fee: number;
    tuition_fee: number;
    betterment_fee: number;
    sports_fee: number;
    reading_room_fee: number;
    medical_fee: number;
    laboratory_fee: number;
    ave_fee: number;
    swf: number;
    tbf: number;
    examination_fee: number;
    fines: number;
    others: number;
    student_id: string;
    academic_years?: {
        year_name: string;
    } | null;
}

interface StudentData {
    full_name: string;
    gender?: string | null;
    parent_name: string | null;
    registration_number: string | null;
    roll_number: string | null;
    classes?: {
        class_name: string;
        section: string | null;
    } | null;
}

const ITEM_NAME_MAP: Record<string, { kn: string; en: string }> = {
    uniform: { kn: 'ಶಾಲಾ ಸಮವಸ್ತ್ರ ಶುಲ್ಕ', en: 'School Dress / Uniform' },
    books: { kn: 'ಪುಸ್ತಕಗಳ ಶುಲ್ಕ', en: 'Books Fee' },
    van: { kn: 'ವಾಹನ / ಸಾರಿಗೆ ಶುಲ್ಕ', en: 'Van / Transport Fee' },
    tie_belt: { kn: 'ಟೈ ಮತ್ತು ಬೆಲ್ಟ್ ಶುಲ್ಕ', en: 'Tie & Belt Fee' },
    shoes: { kn: 'ಶೂಸ್ / ಪಾದರಕ್ಷೆ ಶುಲ್ಕ', en: 'Shoes Fee' }
};

export function ReceiptViewModal({ receiptId, onClose }: ReceiptViewModalProps) {
    const [loading, setLoading] = useState(true);
    const [receipt, setReceipt] = useState<ReceiptData | null>(null);
    const [showPrintOptions, setShowPrintOptions] = useState(false);
    const [student, setStudent] = useState<StudentData | null>(null);

    useEffect(() => {
        if (receiptId) {
            fetchReceiptDetails();
        }
    }, [receiptId]);

    const fetchReceiptDetails = async () => {
        setLoading(true);
        try {
            const { data: receiptData, error: receiptErr } = await supabase
                .from('fee_receipts')
                .select(`
                    *,
                    academic_years (
                        year_name
                    )
                `)
                .eq('id', receiptId)
                .single();

            if (receiptErr) throw receiptErr;

            if (receiptData) {
                setReceipt(receiptData as ReceiptData);

                if (receiptData.student_id) {
                    const { data: studentData, error: studentErr } = await supabase
                        .from('students')
                        .select(`
                            full_name,
                            gender,
                            parent_name,
                            registration_number,
                            roll_number,
                            classes (
                                class_name,
                                section
                            )
                        `)
                        .eq('id', receiptData.student_id)
                        .single();

                    if (!studentErr && studentData) {
                        setStudent(studentData as unknown as StudentData);
                    }
                }
            }
        } catch (error) {
            console.error('Error fetching receipt in modal:', error);
        } finally {
            setLoading(false);
        }
    };

    const isItemReceipt = receipt?.receipt_type === 'item';
    const isCancelled = Boolean(receipt?.is_cancelled);
    const itemDetails = isItemReceipt && receipt?.item_type ? ITEM_NAME_MAP[receipt.item_type] : null;

    const displayReceiptNumber = useMemo(() => {
        if (!receipt) return '';
        return receipt.receipt_type === 'item'
            ? String(receipt.item_receipt_number || receipt.receipt_number)
            : String(receipt.receipt_number).padStart(4, '0');
    }, [receipt]);

    const officialData: OfficialReceiptData | null = useMemo(() => {
        if (!receipt) return null;

        const paidNum = Number(receipt.amount_paid) || 0;
        const totalNum = Number(receipt.total_amount) || paidNum;
        const relationPrefix = student?.gender?.toLowerCase().startsWith('f') ? 'D/o' : 'S/o';
        const studentNameDisplay = student
            ? `${student.full_name}${student.parent_name ? ` ${relationPrefix} ${student.parent_name}` : ''}`
            : 'N/A';

        const feeItems = [
            { id: 1, label_kn: 'ಪ್ರವೇಶ/ಪುನಃ ಪ್ರವೇಶ', label_en: 'Admn. / Re-Admn. Fee', amount: Number(receipt.admission_fee) || 0 },
            { id: 2, label_kn: 'ಬೋಧನಾ ಶುಲ್ಕ', label_en: 'Tuition Fee', amount: Number(receipt.tuition_fee) || 0 },
            { id: 3, label_kn: 'ಅಭಿವೃದ್ಧಿ ಶುಲ್ಕ', label_en: 'Betterment Fee', amount: Number(receipt.betterment_fee) || 0 },
            { id: 4, label_kn: 'ಕ್ರೀಡಾ ಶುಲ್ಕ', label_en: 'Sports Fee', amount: Number(receipt.sports_fee) || 0 },
            { id: 5, label_kn: 'ವಾಚನಾಲಯ ಶುಲ್ಕ', label_en: 'Reading Room Fee', amount: Number(receipt.reading_room_fee) || 0 },
            { id: 6, label_kn: 'ವೈದ್ಯಕೀಯ ಶುಲ್ಕ', label_en: 'Medical Fee', amount: Number(receipt.medical_fee) || 0 },
            { id: 7, label_kn: 'ಪ್ರಯೋಗಶಾಲಾ ಶುಲ್ಕ', label_en: 'Laboratory Fee', amount: Number(receipt.laboratory_fee) || 0 },
            { id: 8, label_kn: 'ಶ್ರವಣ-ದೃಶ್ಯ ಶಿಕ್ಷಣ ಶುಲ್ಕ', label_en: 'AVE Fee', amount: Number(receipt.ave_fee) || 0 },
            { id: 9, label_kn: 'ವಿದ್ಯಾರ್ಥಿ ಕ್ಷೇಮಾಭಿವೃದ್ಧಿ ನಿಧಿ', label_en: 'SWF', amount: Number(receipt.swf) || 0 },
            { id: 10, label_kn: 'ಉಪಾಧ್ಯಾಯರ ಕಲ್ಯಾಣ ನಿಧಿ', label_en: 'TBF', amount: Number(receipt.tbf) || 0 },
            { id: 11, label_kn: 'ಪರೀಕ್ಷಾ ಶುಲ್ಕ', label_en: 'Examination Fee', amount: Number(receipt.examination_fee) || 0 },
            { id: 12, label_kn: 'ದಂಡ', label_en: 'Fines', amount: Number(receipt.fines) || 0 },
            { id: 13, label_kn: 'ಇತರೆ', label_en: 'Others', amount: Number(receipt.others) || 0 }
        ];

        const ancillaryItems =
            receipt.receipt_type === 'item'
                ? [
                      {
                          key: receipt.item_type || 'item',
                          label_en: itemDetails?.en || receipt.item_type || 'Ancillary Item',
                          label_kn: itemDetails?.kn,
                          totalAmount: totalNum,
                          paidAmount: paidNum
                      }
                  ]
                : [];

        return {
            receiptType: receipt.receipt_type === 'item' ? 'item' : 'academic',
            receiptNumber: displayReceiptNumber,
            receiptDate: receipt.receipt_date,
            sessionName: receipt.academic_years?.year_name || '2026-27',
            studentNameDisplay,
            rollNumber: student?.roll_number || '-',
            className: student?.classes?.class_name || 'N/A',
            section: student?.classes?.section || undefined,
            registrationNumber: student?.registration_number || '-',
            paymentMode: receipt.payment_mode || 'Cash',
            feeItems,
            ancillaryItems,
            totalPaid: paidNum,
            rupeesInWords: receiptNumberToWords(paidNum),
            isCancelled
        };
    }, [receipt, student, displayReceiptNumber, itemDetails, isCancelled]);

    const handleConfirmPrint = (settings: PrintLayoutSettings) => {
        setShowPrintOptions(false);
        triggerReceiptPrintPortal(60, officialData, settings);
    };

    if (loading) {
        return (
            <div className="receipt-modal-overlay no-print">
                <div className="receipt-modal-box loading-box">
                    <p>Loading official receipt...</p>
                    <button type="button" className="close-preview-btn-loading" onClick={onClose}>
                        Close
                    </button>
                </div>
            </div>
        );
    }

    if (!receipt || !officialData) {
        return (
            <div className="receipt-modal-overlay no-print">
                <div className="receipt-modal-box loading-box">
                    <p className="text-red">Error: Receipt not found.</p>
                    <button type="button" className="close-preview-btn-loading" onClick={onClose}>
                        Close
                    </button>
                </div>
            </div>
        );
    }

    return (
        <>
            <div className="receipt-modal-overlay no-print" onClick={onClose}>
                <div className="receipt-modal-box" onClick={(e) => e.stopPropagation()}>
                    <div className="modal-top-actions">
                        <div className="modal-title-group">
                            <h2>
                                Official Receipt Preview
                                {isCancelled && (
                                    <span className="modal-void-pill">
                                        <Ban size={12} /> Cancelled / Voided
                                    </span>
                                )}
                            </h2>
                            <p>
                                {isItemReceipt
                                    ? `Ancillary Item Receipt #${displayReceiptNumber} (${itemDetails?.en || receipt.item_type})`
                                    : `Academic Fee Receipt #${displayReceiptNumber}`}{' '}
                                • Left-Half A4 Landscape
                            </p>
                        </div>
                        <div className="modal-btn-group">
                            <button type="button" className="modal-print-btn" onClick={() => setShowPrintOptions(true)}>
                                <Printer size={16} />
                                <span>Print Receipt</span>
                            </button>
                            <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close">
                                <X size={18} />
                            </button>
                        </div>
                    </div>

                    <div className="receipt-preview-body">
                        <OfficialReceiptSheet data={officialData} variant="preview" />
                    </div>
                </div>
            </div>

            {/* Unified top-level print portal */}
            <ReceiptPrintPortal data={officialData} />

            <PrintOptionsModal
                isOpen={showPrintOptions}
                docKind="receipt"
                documentLabel={`Receipt #${displayReceiptNumber}`}
                onClose={() => setShowPrintOptions(false)}
                onPrint={handleConfirmPrint}
            />
        </>
    );
}
