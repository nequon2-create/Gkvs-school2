import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { buildStudentDocumentTitle, printWithDocumentTitle, sanitizePrintFilename } from '../../utils/printDocumentTitle';
import { executePrintWithLayout, type PrintLayoutSettings } from '../../utils/printLayout';
import './OfficialReceiptSheet.css';

export interface OfficialReceiptFeeItem {
    id: number;
    label_en: string;
    label_kn: string;
    amount: number;
}

export interface OfficialReceiptLineItem {
    key: string;
    label_en: string;
    label_kn?: string;
    totalAmount: number;
    paidAmount: number;
}

export interface OfficialReceiptData {
    receiptType: 'academic' | 'item';
    receiptNumber: string;
    receiptDate: string;
    sessionName: string;
    studentNameDisplay: string;
    rollNumber?: string;
    className?: string;
    section?: string;
    registrationNumber?: string;
    paymentMode: string;
    feeItems?: OfficialReceiptFeeItem[];
    ancillaryItems?: OfficialReceiptLineItem[];
    totalPaid: number;
    rupeesInWords: string;
    remarks?: string;
    isCancelled?: boolean;
}

export function formatReceiptDate(isoDate?: string): string {
    if (!isoDate) return '-';
    const clean = isoDate.split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return new Date(isoDate).toLocaleDateString('en-GB');
}

export function receiptNumberToWords(num: number): string {
    const intNum = Math.floor(Number(num) || 0);
    if (intNum <= 0) return 'Zero Rupees Only';

    const units = [
        '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
        'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
    ];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    function convert(n: number): string {
        if (n < 20) return units[n];
        if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + units[n % 10] : '');
        if (n < 1000) return units[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + convert(n % 100) : '');
        if (n < 100000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + convert(n % 1000) : '');
        if (n < 10000000) return convert(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + convert(n % 100000) : '');
        return convert(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 !== 0 ? ' ' + convert(n % 10000000) : '');
    }

    return `${convert(intNum)} Rupees Only`;
}

export function getReceiptDocumentTitle(data?: OfficialReceiptData | null): string {
    if (!data) return 'GKVS Official Receipt';
    const docKind = data.receiptType === 'item' ? 'Item Receipt' : 'Fee Receipt';
    const cleanNum = data.receiptNumber.startsWith('#') ? data.receiptNumber : `#${data.receiptNumber}`;
    return buildStudentDocumentTitle(`${docKind} ${cleanNum}`, data.studentNameDisplay);
}

/**
 * Triggers the native browser print dialog using the unified top-level portal.
 * Adds `printing-gkvs-receipt` and sets a student-specific `document.title` for PDF naming.
 */
export function triggerReceiptPrintPortal(
    delayMs = 0,
    data?: OfficialReceiptData | null,
    layoutSettings?: PrintLayoutSettings
): void {
    const title = getReceiptDocumentTitle(data);

    if (layoutSettings) {
        executePrintWithLayout({
            docKind: 'receipt',
            title,
            settings: layoutSettings,
            delayMs,
            beforePrint: () => document.body.classList.add('printing-gkvs-receipt'),
            afterPrint: () => document.body.classList.remove('printing-gkvs-receipt'),
        });
        return;
    }

    const invokePrint = () => {
        if (typeof document === 'undefined' || typeof window === 'undefined') return;
        printWithDocumentTitle(
            title,
            () => document.body.classList.add('printing-gkvs-receipt'),
            () => document.body.classList.remove('printing-gkvs-receipt')
        );
    };

    if (delayMs > 0) {
        window.setTimeout(invokePrint, delayMs);
    } else {
        invokePrint();
    }
}

interface OfficialReceiptSheetProps {
    data: OfficialReceiptData;
    variant?: 'preview' | 'print';
}

export function OfficialReceiptSheet({ data, variant = 'preview' }: OfficialReceiptSheetProps) {
    const isItem = data.receiptType === 'item';
    const feeItems = data.feeItems || [];
    const ancillaryItems = data.ancillaryItems || [];
    const totalPaid = Number(data.totalPaid) || 0;
    const wholeTotalRs = Math.floor(totalPaid);
    const totalPaise = Math.round((totalPaid - wholeTotalRs) * 100);
    const displayNumber = data.receiptNumber.startsWith('#') ? data.receiptNumber : `#${data.receiptNumber}`;
    const paymentModeUpper = (data.paymentMode || 'Cash').toUpperCase();

    return (
        <div
            className={`ors-sheet ${variant === 'print' ? 'ors-sheet--print' : 'ors-sheet--preview'}`}
            data-receipt-type={data.receiptType}
        >
            <div className="ors-inner-frame">
                <span className="ors-corner ors-corner-tl" aria-hidden="true">❖</span>
                <span className="ors-corner ors-corner-tr" aria-hidden="true">❖</span>

                {data.isCancelled && (
                    <div className="ors-cancelled-stamp" aria-label="Cancelled Receipt">
                        CANCELLED / VOIDED
                    </div>
                )}

                {/* Official GKVS Navy & Gold Header */}
                <header className="ors-header">
                    <div className="ors-logo-col">
                        <img src="/logo.jpeg" alt="GKVS School Logo" className="ors-school-logo" />
                    </div>

                    <div className="ors-title-col">
                        <div className="ors-trust-line">
                            ಅಪ್ಪಾಜಿ ಶಿಕ್ಷಣ ಸಂಸ್ಥೆ (ರಿ.) / Appaji Education Trust (R.)
                        </div>
                        <h1 className="ors-school-name-kn">ಗ್ರಾಮೀಣ ಕ್ರೀಡಾ ವಸತಿ ಶಾಲೆ</h1>
                        <h2 className="ors-school-name-en">GRAMEENA KRIDA VASATI SHALE</h2>
                        <div className="ors-pill-stack">
                            <span className="ors-gold-pill">SHARAN SIRASAGI, KALABURAGI</span>
                            <span className="ors-navy-pill">
                                {isItem
                                    ? 'ANCILLARY ITEMS RECEIPT • ವಿಶೇಷ ಶುಲ್ಕ ರಸೀದಿ'
                                    : 'FEE RECEIPT • ಶುಲ್ಕ ರಸೀದಿ'}
                            </span>
                        </div>
                    </div>

                    <div className="ors-emblem-col">
                        <div className="ors-year-crest">
                            <span className="ors-crest-label">SESSION</span>
                            <strong className="ors-crest-val">{data.sessionName || '2026-27'}</strong>
                        </div>
                    </div>
                </header>

                <div className="ors-divider-rule" />

                {/* Rounded Student Metadata Card */}
                <div className="ors-info-box">
                    <div className="ors-info-row">
                        <div className="ors-info-cell">
                            <span className="ors-info-lbl">Receipt No. :</span>
                            <span className="ors-info-val bold tabular">{displayNumber}</span>
                        </div>
                        <div className="ors-info-cell right">
                            <span className="ors-info-lbl">Date :</span>
                            <span className="ors-info-val bold tabular">
                                {formatReceiptDate(data.receiptDate)}
                            </span>
                        </div>
                    </div>

                    <div className="ors-info-row">
                        <div className="ors-info-cell grow">
                            <span className="ors-info-lbl">Name :</span>
                            <span className="ors-info-val bold-name">{data.studentNameDisplay || '\u00A0'}</span>
                        </div>
                        <div className="ors-info-cell right">
                            <span className="ors-info-lbl">Roll No. :</span>
                            <span className="ors-info-val tabular">{data.rollNumber || '-'}</span>
                        </div>
                    </div>

                    <div className="ors-info-row">
                        <div className="ors-info-cell">
                            <span className="ors-info-lbl">Std. / Class :</span>
                            <span className="ors-info-val">
                                {data.className || 'N/A'}
                                {data.section ? ` (${data.section})` : ''}
                            </span>
                        </div>
                        <div className="ors-info-cell right">
                            <span className="ors-info-lbl">Reg. No. :</span>
                            <span className="ors-info-val tabular">{data.registrationNumber || '-'}</span>
                        </div>
                    </div>
                </div>

                {/* Navy Particulars Table */}
                <div className="ors-table-wrap">
                    {!isItem ? (
                        <table className="ors-table">
                            <thead>
                                <tr>
                                    <th rowSpan={2} style={{ width: '9%' }}>Sl.</th>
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
                                            <td className="ors-td-center tabular">
                                                {String(item.id).padStart(2, '0')}.
                                            </td>
                                            <td className="ors-td-label">
                                                <span>{item.label_en}</span>
                                                <span className="ors-kn-inline"> / {item.label_kn}</span>
                                            </td>
                                            <td className="ors-td-num tabular">
                                                {item.amount > 0 ? wholeRs.toLocaleString('en-IN') : ''}
                                            </td>
                                            <td className="ors-td-num tabular">
                                                {item.amount > 0 ? String(paise).padStart(2, '0') : ''}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td colSpan={2} className="ors-total-label">
                                        TOTAL ({paymentModeUpper})
                                    </td>
                                    <td className="ors-total-num tabular">
                                        {wholeTotalRs.toLocaleString('en-IN')}
                                    </td>
                                    <td className="ors-total-num tabular">
                                        {String(totalPaise).padStart(2, '0')}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    ) : (
                        <table className="ors-table ors-table--item">
                            <thead>
                                <tr>
                                    <th style={{ width: '9%' }}>Sl.</th>
                                    <th style={{ width: '55%', textAlign: 'left' }}>
                                        Item / Service Particulars
                                    </th>
                                    <th style={{ width: '18%', textAlign: 'right' }}>Total (₹)</th>
                                    <th style={{ width: '18%', textAlign: 'right' }}>Paid (₹)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ancillaryItems.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="ors-td-center ors-empty-row">
                                            Select items above to preview particulars
                                        </td>
                                    </tr>
                                ) : (
                                    ancillaryItems.map((item, idx) => (
                                        <tr key={item.key}>
                                            <td className="ors-td-center tabular">
                                                {String(idx + 1).padStart(2, '0')}.
                                            </td>
                                            <td className="ors-td-label">
                                                <span>{item.label_en}</span>
                                                {item.label_kn && (
                                                    <span className="ors-kn-inline"> / {item.label_kn}</span>
                                                )}
                                            </td>
                                            <td className="ors-td-num tabular">
                                                {item.totalAmount > 0 ? `₹${item.totalAmount.toLocaleString('en-IN')}` : '-'}
                                            </td>
                                            <td className="ors-td-num tabular">
                                                {item.paidAmount > 0 ? `₹${item.paidAmount.toLocaleString('en-IN')}` : '-'}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td colSpan={3} className="ors-total-label">
                                        TOTAL PAID ({paymentModeUpper})
                                    </td>
                                    <td className="ors-total-num tabular">
                                        ₹{totalPaid.toLocaleString('en-IN')}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    )}
                </div>

                {/* Words, Payment Mode & Signatures pinned gracefully */}
                <div className="ors-bottom-group">
                    {isItem && data.remarks?.trim() && (
                        <div className="ors-words-row">
                            <span className="ors-words-pill">Remarks :</span>
                            <span className="ors-words-val">{data.remarks}</span>
                        </div>
                    )}

                    <div className="ors-words-row">
                        <span className="ors-words-pill">Rupees in words :</span>
                        <span className="ors-words-val">{data.rupeesInWords || '\u00A0'}</span>
                    </div>

                    <div className="ors-mode-bar">
                        <span className="ors-mode-lbl">Payment Mode:</span>
                        <strong className="ors-mode-val">{data.paymentMode || 'Cash'}</strong>
                    </div>

                    <footer className="ors-footer-signatures">
                        <div className="ors-parent-sign-box">Parents Signature</div>

                        <div className="ors-seal-circle" aria-hidden="true">
                            <span>GKVS</span>
                            <small>SHARAN SIRASAGI</small>
                        </div>

                        <div className="ors-auth-sign">
                            <div className="ors-sign-line" />
                            <strong>Signature</strong>
                            <span>(Principal / Authorised Signatory)</span>
                        </div>
                    </footer>
                </div>
            </div>
        </div>
    );
}

interface ReceiptPrintPortalProps {
    data: OfficialReceiptData | null;
}

/**
 * Top-level portal rendered directly under `document.body` so printing any
 * receipt bypasses parent modals, scroll containers, and layout grids.
 */
export function ReceiptPrintPortal({ data }: ReceiptPrintPortalProps) {
    useEffect(() => {
        let savedTitle: string | null = null;

        const handleBeforePrint = () => {
            document.body.classList.add('printing-gkvs-receipt');
            if (data) {
                const candidate = sanitizePrintFilename(getReceiptDocumentTitle(data));
                if (candidate && document.title !== candidate) {
                    savedTitle = document.title;
                    document.title = candidate;
                }
            }
        };

        const handleAfterPrint = () => {
            document.body.classList.remove('printing-gkvs-receipt');
            if (savedTitle !== null) {
                document.title = savedTitle;
                savedTitle = null;
            }
        };

        window.addEventListener('beforeprint', handleBeforePrint);
        window.addEventListener('afterprint', handleAfterPrint);

        return () => {
            window.removeEventListener('beforeprint', handleBeforePrint);
            window.removeEventListener('afterprint', handleAfterPrint);
            document.body.classList.remove('printing-gkvs-receipt');
            if (savedTitle !== null) {
                document.title = savedTitle;
            }
        };
    }, [data]);

    if (!data || typeof document === 'undefined') return null;

    return createPortal(
        <div className="gkvs-print-portal-root" aria-hidden="true">
            <div className="gkvs-print-half-a4-canvas">
                <OfficialReceiptSheet data={data} variant="print" />
            </div>
        </div>,
        document.body
    );
}
