import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { X, Printer, Ban } from 'lucide-react';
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

function numberToWords(num: number): string {
    const intNum = Math.floor(Number(num) || 0);
    if (intNum <= 0) return 'Zero Rupees Only';

    const units = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    function convert(n: number): string {
        if (n < 20) return units[n];
        if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + units[n % 10] : '');
        if (n < 1000) return units[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + convert(n % 100) : '');
        if (n < 100000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + convert(n % 1000) : '');
        if (n < 10000000) return convert(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + convert(n % 100000) : '');
        return convert(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 !== 0 ? ' ' + convert(n % 10000000) : '');
    }

    return convert(intNum) + ' Rupees Only';
}

const formatDisplayDate = (isoDate: string): string => {
    if (!isoDate) return '-';
    const parts = isoDate.split('T')[0].split('-');
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return new Date(isoDate).toLocaleDateString('en-GB');
};

export function ReceiptViewModal({ receiptId, onClose }: ReceiptViewModalProps) {
    const [loading, setLoading] = useState(true);
    const [receipt, setReceipt] = useState<ReceiptData | null>(null);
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

    const handlePrint = () => {
        window.print();
    };

    if (loading) {
        return (
            <div className="receipt-modal-overlay no-print">
                <div className="receipt-modal-box loading-box">
                    <p>Loading official receipt...</p>
                    <button type="button" className="close-preview-btn-loading" onClick={onClose}>Close</button>
                </div>
            </div>
        );
    }

    if (!receipt) {
        return (
            <div className="receipt-modal-overlay no-print">
                <div className="receipt-modal-box loading-box">
                    <p className="text-red">Error: Receipt not found.</p>
                    <button type="button" className="close-preview-btn-loading" onClick={onClose}>Close</button>
                </div>
            </div>
        );
    }

    const isItemReceipt = receipt.receipt_type === 'item';
    const isCancelled = Boolean(receipt.is_cancelled);
    const itemDetails = isItemReceipt && receipt.item_type ? ITEM_NAME_MAP[receipt.item_type] : null;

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

    const displayReceiptNumber = isItemReceipt
        ? String(receipt.item_receipt_number || receipt.receipt_number)
        : String(receipt.receipt_number).padStart(4, '0');

    const paidNum = Number(receipt.amount_paid) || 0;
    const totalNum = Number(receipt.total_amount) || paidNum;
    const rupeesWordsStr = numberToWords(paidNum);
    const fullStudentDisplay = student
        ? `${student.full_name}${student.parent_name ? ` S/o ${student.parent_name}` : ''}`
        : 'N/A';

    return (
        <div className="receipt-modal-overlay" onClick={onClose}>
            <div className="receipt-modal-box" onClick={(e) => e.stopPropagation()}>
                <div className="modal-top-actions no-print">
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
                                : `Academic Fee Receipt #${displayReceiptNumber}`}
                        </p>
                    </div>
                    <div className="modal-btn-group">
                        <button type="button" className="modal-print-btn" onClick={handlePrint}>
                            <Printer size={16} />
                            Print Receipt
                        </button>
                        <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close">
                            <X size={18} />
                        </button>
                    </div>
                </div>

                <div className="receipt-preview-body">
                    <div className="rvm-official-sheet" id="printable-modal-receipt">
                        <span className="rvm-corner rvm-corner-tl" aria-hidden="true">❖</span>
                        <span className="rvm-corner rvm-corner-tr" aria-hidden="true">❖</span>

                        {isCancelled && (
                            <div className="rvm-cancelled-stamp" aria-label="Cancelled Receipt">
                                CANCELLED / VOIDED
                            </div>
                        )}

                        {/* Official GKVS Navy & Gold Header */}
                        <div className="rvm-header">
                            <div className="rvm-logo-col">
                                <img src="/logo.jpeg" alt="GKVS School Logo" className="rvm-school-logo" />
                            </div>

                            <div className="rvm-title-col">
                                <div className="rvm-trust-line">
                                    ಅಪ್ಪಾಜಿ ಶಿಕ್ಷಣ ಸಂಸ್ಥೆ (ರಿ.) / Appaji Education Trust (R.)
                                </div>
                                <h1 className="rvm-school-name-kn">ಗ್ರಾಮೀಣ ಕ್ರೀಡಾ ವಸತಿ ಶಾಲೆ</h1>
                                <h2 className="rvm-school-name-en">GRAMEENA KRIDA VASATI SHALE</h2>
                                <div className="rvm-gold-pill">SHARAN SIRASAGI, KALABURAGI</div>
                                <div className="rvm-navy-pill">
                                    {isItemReceipt
                                        ? 'ANCILLARY ITEMS RECEIPT • ವಿಶೇಷ ಶುಲ್ಕ ರಸೀದಿ'
                                        : 'FEE RECEIPT • ಶುಲ್ಕ ರಸೀದಿ'}
                                </div>
                            </div>

                            <div className="rvm-emblem-col">
                                <div className="rvm-year-crest">
                                    <span className="rvm-crest-label">SESSION</span>
                                    <strong className="rvm-crest-val">
                                        {receipt.academic_years?.year_name || '2026-27'}
                                    </strong>
                                </div>
                            </div>
                        </div>

                        <div className="rvm-divider-rule" />

                        {/* Student Metadata Box */}
                        <div className="rvm-info-box">
                            <div className="rvm-info-row">
                                <div className="rvm-info-cell">
                                    <span className="rvm-info-lbl">Receipt No. :</span>
                                    <span className="rvm-info-val bold">#{displayReceiptNumber}</span>
                                </div>
                                <div className="rvm-info-cell right">
                                    <span className="rvm-info-lbl">Date :</span>
                                    <span className="rvm-info-val bold">{formatDisplayDate(receipt.receipt_date)}</span>
                                </div>
                            </div>

                            <div className="rvm-info-row">
                                <div className="rvm-info-cell grow">
                                    <span className="rvm-info-lbl">Name :</span>
                                    <span className="rvm-info-val">{fullStudentDisplay}</span>
                                </div>
                                <div className="rvm-info-cell right">
                                    <span className="rvm-info-lbl">Roll No. :</span>
                                    <span className="rvm-info-val">{student?.roll_number || '-'}</span>
                                </div>
                            </div>

                            <div className="rvm-info-row">
                                <div className="rvm-info-cell">
                                    <span className="rvm-info-lbl">Class / Std. :</span>
                                    <span className="rvm-info-val">
                                        {student?.classes?.class_name || 'N/A'}
                                        {student?.classes?.section ? ` (${student.classes.section})` : ''}
                                    </span>
                                </div>
                                <div className="rvm-info-cell">
                                    <span className="rvm-info-lbl">Reg. No. :</span>
                                    <span className="rvm-info-val">{student?.registration_number || '-'}</span>
                                </div>
                                <div className="rvm-info-cell right">
                                    <span className="rvm-info-lbl">Mode :</span>
                                    <span className="rvm-info-val">{receipt.payment_mode || 'Cash'}</span>
                                </div>
                            </div>
                        </div>

                        {/* Table */}
                        {isItemReceipt ? (
                            <table className="rvm-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: '10%' }}>Sl.</th>
                                        <th style={{ width: '54%', textAlign: 'left' }}>Item / Service Particulars</th>
                                        <th style={{ width: '18%', textAlign: 'right' }}>Total (₹)</th>
                                        <th style={{ width: '18%', textAlign: 'right' }}>Paid (₹)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td className="rvm-td-center">01.</td>
                                        <td className="rvm-td-label">
                                            <span>{itemDetails?.en || receipt.item_type}</span>
                                            {itemDetails?.kn && (
                                                <span className="rvm-kn-inline"> / {itemDetails.kn}</span>
                                            )}
                                        </td>
                                        <td className="rvm-td-num">₹{totalNum.toLocaleString('en-IN')}</td>
                                        <td className="rvm-td-num">₹{paidNum.toLocaleString('en-IN')}</td>
                                    </tr>
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td colSpan={3} className="rvm-total-label">
                                            TOTAL PAID ({(receipt.payment_mode || 'Cash').toUpperCase()})
                                        </td>
                                        <td className="rvm-total-num">₹{paidNum.toLocaleString('en-IN')}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        ) : (
                            <table className="rvm-table">
                                <thead>
                                    <tr>
                                        <th rowSpan={2} style={{ width: '9%' }}>Sl. No.</th>
                                        <th rowSpan={2} style={{ width: '67%', textAlign: 'left' }}>
                                            Particulars of Fee / ವಿವರಗಳು
                                        </th>
                                        <th colSpan={2} style={{ width: '24%' }}>Amount</th>
                                    </tr>
                                    <tr>
                                        <th style={{ width: '16%' }}>Rs.</th>
                                        <th style={{ width: '8%' }}>Ps.</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {feeItems.map((item) => {
                                        const wholeRs = Math.floor(item.amount);
                                        const paise = Math.round((item.amount - wholeRs) * 100);
                                        return (
                                            <tr key={item.id}>
                                                <td className="rvm-td-center">{String(item.id).padStart(2, '0')}.</td>
                                                <td className="rvm-td-label">
                                                    <span>{item.label_en}</span>
                                                    <span className="rvm-kn-inline"> / {item.label_kn}</span>
                                                </td>
                                                <td className="rvm-td-num">
                                                    {item.amount > 0 ? wholeRs.toLocaleString('en-IN') : ''}
                                                </td>
                                                <td className="rvm-td-num">
                                                    {item.amount > 0 ? String(paise).padStart(2, '0') : ''}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td colSpan={2} className="rvm-total-label">
                                            TOTAL PAID ({(receipt.payment_mode || 'Cash').toUpperCase()})
                                        </td>
                                        <td className="rvm-total-num">
                                            {Math.floor(paidNum).toLocaleString('en-IN')}
                                        </td>
                                        <td className="rvm-total-num">
                                            {String(Math.round((paidNum - Math.floor(paidNum)) * 100)).padStart(2, '0')}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        )}

                        <div className="rvm-words-row">
                            <span className="rvm-words-pill">Rupees in words :</span>
                            <span className="rvm-words-val">{rupeesWordsStr}</span>
                        </div>

                        <div className="rvm-footer-signatures">
                            <div className="rvm-parent-sign-box">Parents Signature</div>

                            <div className="rvm-seal-circle" aria-hidden="true">
                                <span>GKVS</span>
                                <small>SHARAN SIRASAGI</small>
                            </div>

                            <div className="rvm-auth-sign">
                                <div className="rvm-sign-line" />
                                <strong>Signature</strong>
                                <span>(Principal / Authorised Signatory)</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
