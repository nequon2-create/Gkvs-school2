import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
    ChevronLeft,
    Printer,
    Search,
    AlertCircle,
    CheckCircle2,
    Layers,
    Package,
    PencilLine,
    IndianRupee,
    X,
    Check
} from 'lucide-react';
import './CreateReceiptPage.css';

interface StudentData {
    id?: string;
    registration_number: string;
    full_name: string;
    gender?: string;
    parent_name: string;
    class_name: string;
    class_id?: string;
    section: string;
    roll_number: string;
    academic_year_id: string;
    academic_year_name?: string;
}

interface FeeItem {
    id: number;
    label_kn: string;
    label_en: string;
    amount: number;
}

interface ItemBalance {
    assigned: number;
    paid: number;
    due: number;
}

interface ItemRowState {
    selected: boolean;
    amount: number;
}

const ANCILLARY_OPTIONS = [
    { key: 'uniform', label_en: 'School Dress / Uniform', label_kn: 'ಶಾಲಾ ಸಮವಸ್ತ್ರ ಶುಲ್ಕ', icon: '👔' },
    { key: 'books', label_en: 'Books Fee', label_kn: 'ಪುಸ್ತಕಗಳ ಶುಲ್ಕ', icon: '📚' },
    { key: 'van', label_en: 'Van / Transport Fee', label_kn: 'ವಾಹನ / ಸಾರಿಗೆ ಶುಲ್ಕ', icon: '🚌' },
    { key: 'tie_belt', label_en: 'Tie & Belt Fee', label_kn: 'ಟೈ ಮತ್ತು ಬೆಲ್ಟ್ ಶುಲ್ಕ', icon: '🎗️' },
    { key: 'shoes', label_en: 'Shoes Fee', label_kn: 'ಶೂಸ್ / ಪಾದರಕ್ಷೆ ಶುಲ್ಕ', icon: '👟' }
] as const;

type AncillaryKey = (typeof ANCILLARY_OPTIONS)[number]['key'];

const initialItemSelectionState: Record<AncillaryKey, ItemRowState> = {
    uniform: { selected: false, amount: 0 },
    books: { selected: false, amount: 0 },
    van: { selected: false, amount: 0 },
    tie_belt: { selected: false, amount: 0 },
    shoes: { selected: false, amount: 0 }
};

const emptyItemBalances: Record<AncillaryKey, ItemBalance> = {
    uniform: { assigned: 0, paid: 0, due: 0 },
    books: { assigned: 0, paid: 0, due: 0 },
    van: { assigned: 0, paid: 0, due: 0 },
    tie_belt: { assigned: 0, paid: 0, due: 0 },
    shoes: { assigned: 0, paid: 0, due: 0 }
};

const formatDisplayDate = (isoDate: string): string => {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
};

export function CreateReceiptPage() {
    const navigate = useNavigate();
    const [saving, setSaving] = useState(false);

    // Receipt Type: 'academic' vs 'item'
    const [receiptType, setReceiptType] = useState<'academic' | 'item'>('academic');

    // Sequence numbers for both modes
    const [academicSeq, setAcademicSeq] = useState('0001');
    const [itemSeq, setItemSeq] = useState('1');
    const [receiptNumber, setReceiptNumber] = useState('0001');
    const [receiptDate, setReceiptDate] = useState(new Date().toISOString().split('T')[0]);

    // Student Info (Manual or Fetched)
    const [studentInfo, setStudentInfo] = useState<StudentData>({
        registration_number: '',
        full_name: '',
        parent_name: '',
        class_name: '',
        section: '',
        roll_number: '',
        academic_year_id: '',
        academic_year_name: ''
    });

    // Student Outstanding Academic Balance
    const [academicBalance, setAcademicBalance] = useState<{
        totalAmount: number;
        amountPaid: number;
        amountPending: number;
    }>({ totalAmount: 0, amountPaid: 0, amountPending: 0 });

    // Per-Item Balances for Ancillary Items mode
    const [itemBalances, setItemBalances] = useState<Record<AncillaryKey, ItemBalance>>(emptyItemBalances);

    // 13 Academic Fee Categories (GKVS School bilingual)
    const [feeItems, setFeeItems] = useState<FeeItem[]>([
        { id: 1, label_kn: 'ಪ್ರವೇಶ/ಪುನಃ ಪ್ರವೇಶ', label_en: 'Admn. / Re-Admn. Fee', amount: 0 },
        { id: 2, label_kn: 'ಬೋಧನಾ ಶುಲ್ಕ', label_en: 'Tuition Fee', amount: 0 },
        { id: 3, label_kn: 'ಅಭಿವೃದ್ಧಿ ಶುಲ್ಕ', label_en: 'Betterment Fee', amount: 0 },
        { id: 4, label_kn: 'ಕ್ರೀಡಾ ಶುಲ್ಕ', label_en: 'Sports Fee', amount: 0 },
        { id: 5, label_kn: 'ವಾಚನಾಲಯ ಶುಲ್ಕ', label_en: 'Reading Room Fee', amount: 0 },
        { id: 6, label_kn: 'ವೈದ್ಯಕೀಯ ಶುಲ್ಕ', label_en: 'Medical Fee', amount: 0 },
        { id: 7, label_kn: 'ಪ್ರಯೋಗಶಾಲಾ ಶುಲ್ಕ', label_en: 'Laboratory Fee', amount: 0 },
        { id: 8, label_kn: 'ಶ್ರವಣ-ದೃಶ್ಯ ಶಿಕ್ಷಣ ಶುಲ್ಕ', label_en: 'AVE Fee', amount: 0 },
        { id: 9, label_kn: 'ವಿದ್ಯಾರ್ಥಿ ಕ್ಷೇಮಾಭಿವೃದ್ಧಿ ನಿಧಿ', label_en: 'SWF', amount: 0 },
        { id: 10, label_kn: 'ಉಪಾಧ್ಯಾಯರ ಕಲ್ಯಾಣ ನಿಧಿ', label_en: 'TBF', amount: 0 },
        { id: 11, label_kn: 'ಪರೀಕ್ಷಾ ಶುಲ್ಕ', label_en: 'Examination Fee', amount: 0 },
        { id: 12, label_kn: 'ದಂಡ', label_en: 'Fines', amount: 0 },
        { id: 13, label_kn: 'ಇತರೆ', label_en: 'Others', amount: 0 }
    ]);

    // 5 Ancillary Items state (checkbox + editable paying amount per item)
    const [itemRows, setItemRows] = useState<Record<AncillaryKey, ItemRowState>>(initialItemSelectionState);
    const [itemRemarks, setItemRemarks] = useState('');

    // Academic mode actual amount paid override
    const [actualAmountPaid, setActualAmountPaid] = useState<string>('');
    const [rupeesInWords, setRupeesInWords] = useState('');
    const [paymentMode, setPaymentMode] = useState('Cash');

    // Search logic
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);

    // Apple-Style Status Alert Modal (Green on success, Red on error)
    const [alertModal, setAlertModal] = useState<{
        isOpen: boolean;
        type: 'error' | 'success';
        title: string;
        message: string;
        details?: string;
    }>({
        isOpen: false,
        type: 'error',
        title: '',
        message: ''
    });

    useEffect(() => {
        fetchReceiptNumbers();
        fetchCurrentAcademicYear();
    }, []);

    useEffect(() => {
        setReceiptNumber(receiptType === 'academic' ? academicSeq : itemSeq);
    }, [receiptType, academicSeq, itemSeq]);

    useEffect(() => {
        if (studentInfo.id && studentInfo.academic_year_id) {
            fetchStudentBalances(studentInfo.id, studentInfo.academic_year_id, false);
        }
    }, [receiptType]);

    const fetchReceiptNumbers = async () => {
        try {
            const [acadRes, itemRes] = await Promise.all([
                supabase
                    .from('fee_receipts')
                    .select('*', { count: 'exact', head: true })
                    .or('receipt_type.eq.academic,receipt_type.is.null'),
                supabase
                    .from('fee_receipts')
                    .select('*', { count: 'exact', head: true })
                    .eq('receipt_type', 'item')
            ]);

            const nextAcad = ((acadRes.count || 0) + 1).toString().padStart(4, '0');
            const nextItem = ((itemRes.count || 0) + 1).toString();
            setAcademicSeq(nextAcad);
            setItemSeq(nextItem);
            setReceiptNumber(receiptType === 'academic' ? nextAcad : nextItem);
        } catch {
            setAcademicSeq('0001');
            setItemSeq('1');
            setReceiptNumber(receiptType === 'academic' ? '0001' : '1');
        }
    };

    const fetchCurrentAcademicYear = async () => {
        const { data } = await supabase
            .from('academic_years')
            .select('id, year_name')
            .eq('is_current', true)
            .single();

        if (data) {
            setStudentInfo(prev => ({
                ...prev,
                academic_year_id: data.id,
                academic_year_name: data.year_name
            }));
        }
    };

    const searchStudents = async (query: string) => {
        if (query.trim().length < 2) {
            setSearchResults([]);
            return;
        }
        const { data } = await supabase
            .from('students')
            .select('*, classes(id, class_name, section), academic_years(id, year_name)')
            .or(`registration_number.ilike.%${query}%,full_name.ilike.%${query}%`)
            .limit(6);
        setSearchResults(data || []);
    };

    const fetchStudentBalances = async (
        studentId: string,
        academicYearId: string,
        autoSelectPendingItems: boolean = true
    ) => {
        try {
            const [acadFeeRes, itemFeeRes] = await Promise.all([
                supabase
                    .from('student_fees')
                    .select('total_amount, amount_paid, amount_pending')
                    .eq('student_id', studentId)
                    .eq('academic_year_id', academicYearId)
                    .maybeSingle(),
                supabase
                    .from('student_item_fees')
                    .select('item_type, amount_total, amount_paid, amount_pending')
                    .eq('student_id', studentId)
                    .eq('academic_year_id', academicYearId)
            ]);

            if (acadFeeRes.data) {
                setAcademicBalance({
                    totalAmount: Number(acadFeeRes.data.total_amount) || 0,
                    amountPaid: Number(acadFeeRes.data.amount_paid) || 0,
                    amountPending: Number(acadFeeRes.data.amount_pending) || 0
                });
            } else {
                setAcademicBalance({ totalAmount: 0, amountPaid: 0, amountPending: 0 });
            }

            const nextBalances: Record<AncillaryKey, ItemBalance> = {
                uniform: { assigned: 0, paid: 0, due: 0 },
                books: { assigned: 0, paid: 0, due: 0 },
                van: { assigned: 0, paid: 0, due: 0 },
                tie_belt: { assigned: 0, paid: 0, due: 0 },
                shoes: { assigned: 0, paid: 0, due: 0 }
            };

            (itemFeeRes.data || []).forEach((row: any) => {
                if (row.item_type in nextBalances) {
                    nextBalances[row.item_type as AncillaryKey] = {
                        assigned: Number(row.amount_total) || 0,
                        paid: Number(row.amount_paid) || 0,
                        due: Number(row.amount_pending) || 0
                    };
                }
            });
            setItemBalances(nextBalances);

            // Auto-select items with remaining due and prefill their due amount
            if (autoSelectPendingItems) {
                const autoRows: Record<AncillaryKey, ItemRowState> = {
                    uniform: {
                        selected: nextBalances.uniform.due > 0,
                        amount: nextBalances.uniform.due > 0 ? nextBalances.uniform.due : 0
                    },
                    books: {
                        selected: nextBalances.books.due > 0,
                        amount: nextBalances.books.due > 0 ? nextBalances.books.due : 0
                    },
                    van: {
                        selected: nextBalances.van.due > 0,
                        amount: nextBalances.van.due > 0 ? nextBalances.van.due : 0
                    },
                    tie_belt: {
                        selected: nextBalances.tie_belt.due > 0,
                        amount: nextBalances.tie_belt.due > 0 ? nextBalances.tie_belt.due : 0
                    },
                    shoes: {
                        selected: nextBalances.shoes.due > 0,
                        amount: nextBalances.shoes.due > 0 ? nextBalances.shoes.due : 0
                    }
                };
                setItemRows(autoRows);
            }
        } catch (err) {
            console.error('Error fetching student balance:', err);
        }
    };

    const handleSelectStudent = (student: any) => {
        const cls = student.classes;
        const year = student.academic_years;
        const resolvedYearId = year?.id || student.academic_year_id || studentInfo.academic_year_id;

        setStudentInfo({
            id: student.id,
            registration_number: student.registration_number || '',
            full_name: student.full_name || '',
            gender: student.gender || '',
            parent_name: student.parent_name || '',
            class_name: cls?.class_name || '',
            class_id: cls?.id || student.class_id,
            section: cls?.section || '',
            roll_number: student.roll_number?.toString() || '',
            academic_year_id: resolvedYearId,
            academic_year_name: year?.year_name || studentInfo.academic_year_name
        });

        setSearchResults([]);
        setSearchQuery('');

        if (resolvedYearId) {
            fetchStudentBalances(student.id, resolvedYearId, true);
        }
    };

    const handleClearSyncedStudent = () => {
        setStudentInfo(prev => ({
            id: undefined,
            registration_number: '',
            full_name: '',
            parent_name: '',
            class_name: '',
            class_id: undefined,
            section: '',
            roll_number: '',
            academic_year_id: prev.academic_year_id,
            academic_year_name: prev.academic_year_name
        }));
        setAcademicBalance({ totalAmount: 0, amountPaid: 0, amountPending: 0 });
        setItemBalances(emptyItemBalances);
        setItemRows(initialItemSelectionState);
    };

    const handleStudentFieldChange = (field: keyof StudentData, value: string) => {
        setStudentInfo(prev => ({ ...prev, [field]: value }));
    };

    const handleFeeAmountChange = (id: number, val: string) => {
        const parsed = parseFloat(val);
        const amount = isNaN(parsed) ? 0 : Math.max(0, parsed);
        setFeeItems(prev => prev.map(item => (item.id === id ? { ...item, amount } : item)));
    };

    const handleToggleItemRow = (key: AncillaryKey) => {
        setItemRows(prev => {
            const nextSelected = !prev[key].selected;
            const dueFallback = itemBalances[key].due > 0 ? itemBalances[key].due : 0;
            return {
                ...prev,
                [key]: {
                    selected: nextSelected,
                    amount: nextSelected
                        ? prev[key].amount > 0
                            ? prev[key].amount
                            : dueFallback
                        : 0
                }
            };
        });
    };

    const handleItemRowAmountChange = (key: AncillaryKey, val: string) => {
        const parsed = parseFloat(val);
        const amount = isNaN(parsed) ? 0 : Math.max(0, parsed);
        setItemRows(prev => ({
            ...prev,
            [key]: {
                selected: amount > 0 ? true : prev[key].selected,
                amount
            }
        }));
    };

    const academicParticularsTotal = feeItems.reduce((sum, item) => sum + item.amount, 0);
    const parsedActualPaid = actualAmountPaid.trim() === '' ? 0 : Math.max(0, parseFloat(actualAmountPaid) || 0);
    const effectiveAcademicPaid = parsedActualPaid > 0 ? parsedActualPaid : academicParticularsTotal;

    const selectedAncillaryEntries = ANCILLARY_OPTIONS.filter(
        opt => itemRows[opt.key].selected && itemRows[opt.key].amount > 0
    );
    const itemsPayingTotal = selectedAncillaryEntries.reduce(
        (sum, opt) => sum + itemRows[opt.key].amount,
        0
    );

    const effectiveDisplayPaid = receiptType === 'academic' ? effectiveAcademicPaid : itemsPayingTotal;

    const aggregateItemAssigned = ANCILLARY_OPTIONS.reduce(
        (sum, opt) => sum + itemBalances[opt.key].assigned,
        0
    );
    const aggregateItemPaid = ANCILLARY_OPTIONS.reduce(
        (sum, opt) => sum + itemBalances[opt.key].paid,
        0
    );
    const aggregateItemDue = ANCILLARY_OPTIONS.reduce(
        (sum, opt) => sum + itemBalances[opt.key].due,
        0
    );

    const numberToWords = (num: number): string => {
        const intNum = Math.floor(num);
        if (intNum <= 0) return '';
        const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
        const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

        if (intNum.toString().length > 9) return 'overflow';
        const n = ('000000000' + intNum).slice(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
        if (!n) return '';
        let str = '';
        str += Number(n[1]) !== 0 ? (a[Number(n[1])] || b[Number(n[1][0])] + ' ' + a[Number(n[1][1])]) + 'Crore ' : '';
        str += Number(n[2]) !== 0 ? (a[Number(n[2])] || b[Number(n[2][0])] + ' ' + a[Number(n[2][1])]) + 'Lakh ' : '';
        str += Number(n[3]) !== 0 ? (a[Number(n[3])] || b[Number(n[3][0])] + ' ' + a[Number(n[3][1])]) + 'Thousand ' : '';
        str += Number(n[4]) !== 0 ? (a[Number(n[4])] || b[Number(n[4][0])] + ' ' + a[Number(n[4][1])]) + 'Hundred ' : '';
        str += Number(n[5]) !== 0 ? ((str !== '' ? 'and ' : '') + (a[Number(n[5])] || b[Number(n[5][0])] + ' ' + a[Number(n[5][1])]) + 'Only') : 'Only';
        return str.trim();
    };

    useEffect(() => {
        if (effectiveDisplayPaid > 0) {
            setRupeesInWords(numberToWords(effectiveDisplayPaid));
        } else {
            setRupeesInWords('');
        }
    }, [effectiveDisplayPaid]);

    const triggerPrintDialog = () => {
        window.setTimeout(() => {
            window.print();
        }, 280);
    };

    const handleSaveAndPrint = async () => {
        if (!studentInfo.full_name.trim()) {
            setAlertModal({
                isOpen: true,
                type: 'error',
                title: 'Missing Student Information',
                message: 'Please search and select a student or enter the Student Name before issuing a receipt.'
            });
            return;
        }

        if (receiptType === 'academic') {
            if (academicParticularsTotal === 0 && parsedActualPaid === 0) {
                setAlertModal({
                    isOpen: true,
                    type: 'error',
                    title: 'Zero Amount Receipt',
                    message: 'Please enter at least one fee particular amount greater than ₹0.'
                });
                return;
            }

            // Overpayment Guard Check for Academic Fee
            if (studentInfo.id && academicBalance.totalAmount > 0) {
                if (academicBalance.amountPending <= 0) {
                    setAlertModal({
                        isOpen: true,
                        type: 'error',
                        title: 'Fee Already Fully Paid!',
                        message: 'This student has already fully paid their Academic Fee. Remaining balance is ₹0.',
                        details: `Total Fee: ₹${academicBalance.totalAmount.toLocaleString('en-IN')} | Total Paid: ₹${academicBalance.amountPaid.toLocaleString('en-IN')}`
                    });
                    return;
                }

                if (effectiveAcademicPaid > academicBalance.amountPending) {
                    setAlertModal({
                        isOpen: true,
                        type: 'error',
                        title: 'Payment Exceeds Outstanding Due!',
                        message: `You entered ₹${effectiveAcademicPaid.toLocaleString('en-IN')}, but the remaining pending fee is only ₹${academicBalance.amountPending.toLocaleString('en-IN')}.`,
                        details: `Total Fee: ₹${academicBalance.totalAmount.toLocaleString('en-IN')} | Already Paid: ₹${academicBalance.amountPaid.toLocaleString('en-IN')} | Due: ₹${academicBalance.amountPending.toLocaleString('en-IN')}`
                    });
                    return;
                }
            }

            setSaving(true);
            try {
                if (studentInfo.id) {
                    const computedTotal = academicParticularsTotal > 0 ? academicParticularsTotal : effectiveAcademicPaid;
                    const insertPayload = {
                        student_id: studentInfo.id,
                        academic_year_id: studentInfo.academic_year_id,
                        receipt_date: receiptDate,
                        receipt_number: parseInt(receiptNumber, 10) || 1,
                        total_amount: computedTotal,
                        amount_paid: effectiveAcademicPaid,
                        amount_pending: Math.max(0, computedTotal - effectiveAcademicPaid),
                        payment_status: effectiveAcademicPaid >= computedTotal ? 'Paid' : 'Partial',
                        payment_mode: paymentMode,
                        receipt_type: 'academic',
                        is_cancelled: false,
                        admission_fee: feeItems[0].amount,
                        tuition_fee: feeItems[1].amount,
                        betterment_fee: feeItems[2].amount,
                        sports_fee: feeItems[3].amount,
                        reading_room_fee: feeItems[4].amount,
                        medical_fee: feeItems[5].amount,
                        laboratory_fee: feeItems[6].amount,
                        ave_fee: feeItems[7].amount,
                        swf: feeItems[8].amount,
                        tbf: feeItems[9].amount,
                        examination_fee: feeItems[10].amount,
                        fines: feeItems[11].amount,
                        others: feeItems[12].amount
                    };

                    const { error } = await supabase.from('fee_receipts').insert([insertPayload]);
                    if (error) throw error;
                }

                setAlertModal({
                    isOpen: true,
                    type: 'success',
                    title: 'Academic Receipt Created Successfully!',
                    message: studentInfo.id
                        ? `Academic Receipt #${receiptNumber} for ₹${effectiveAcademicPaid.toLocaleString('en-IN')} has been saved and synced.`
                        : `Manual Academic Receipt #${receiptNumber} for ₹${effectiveAcademicPaid.toLocaleString('en-IN')} is ready to print.`,
                    details: `${studentInfo.full_name}${studentInfo.class_name ? ` (${studentInfo.class_name})` : ''}`
                });

                triggerPrintDialog();
                await fetchReceiptNumbers();
                if (studentInfo.id && studentInfo.academic_year_id) {
                    await fetchStudentBalances(studentInfo.id, studentInfo.academic_year_id, false);
                }
            } catch (error: any) {
                console.error('Error generating academic receipt:', error);
                setAlertModal({
                    isOpen: true,
                    type: 'error',
                    title: 'Failed to Save Receipt',
                    message: error.message || 'An unexpected error occurred while saving the receipt.'
                });
            } finally {
                setSaving(false);
            }
            return;
        }

        // Ancillary Items Mode
        if (selectedAncillaryEntries.length === 0) {
            setAlertModal({
                isOpen: true,
                type: 'error',
                title: 'No Item Selected',
                message: 'Please select at least one ancillary item and enter a paying amount greater than ₹0.'
            });
            return;
        }

        // Per-item Overpayment Guard
        if (studentInfo.id) {
            for (const opt of selectedAncillaryEntries) {
                const bal = itemBalances[opt.key];
                const paying = itemRows[opt.key].amount;
                if (bal.assigned > 0) {
                    if (bal.due <= 0) {
                        setAlertModal({
                            isOpen: true,
                            type: 'error',
                            title: `${opt.label_en} Already Paid!`,
                            message: `${opt.label_en} is already fully paid (Due: ₹0). Uncheck it or select another item.`,
                            details: `Assigned: ₹${bal.assigned.toLocaleString('en-IN')} | Paid: ₹${bal.paid.toLocaleString('en-IN')}`
                        });
                        return;
                    }
                    if (paying > bal.due) {
                        setAlertModal({
                            isOpen: true,
                            type: 'error',
                            title: `Payment Exceeds ${opt.label_en} Due!`,
                            message: `You entered ₹${paying.toLocaleString('en-IN')} for ${opt.label_en}, but the remaining due is only ₹${bal.due.toLocaleString('en-IN')}.`,
                            details: `Assigned: ₹${bal.assigned.toLocaleString('en-IN')} | Paid: ₹${bal.paid.toLocaleString('en-IN')} | Due: ₹${bal.due.toLocaleString('en-IN')}`
                        });
                        return;
                    }
                }
            }
        }

        setSaving(true);
        try {
            const baseSeq = parseInt(receiptNumber, 10) || 1;
            const createdNumbers: number[] = [];

            if (studentInfo.id) {
                const payloads = selectedAncillaryEntries.map((opt, idx) => {
                    const seqNum = baseSeq + idx;
                    createdNumbers.push(seqNum);
                    const amt = itemRows[opt.key].amount;
                    return {
                        student_id: studentInfo.id,
                        academic_year_id: studentInfo.academic_year_id,
                        receipt_date: receiptDate,
                        total_amount: amt,
                        amount_paid: amt,
                        amount_pending: 0,
                        payment_status: 'Paid',
                        payment_mode: paymentMode,
                        receipt_type: 'item',
                        item_type: opt.key,
                        item_receipt_number: seqNum,
                        receipt_number: seqNum,
                        is_cancelled: false
                    };
                });

                const { error } = await supabase.from('fee_receipts').insert(payloads);
                if (error) throw error;
            } else {
                selectedAncillaryEntries.forEach((_, idx) => createdNumbers.push(baseSeq + idx));
            }

            const seqLabel =
                createdNumbers.length === 1
                    ? `#${createdNumbers[0]}`
                    : `#${createdNumbers[0]} – #${createdNumbers[createdNumbers.length - 1]}`;

            setAlertModal({
                isOpen: true,
                type: 'success',
                title:
                    selectedAncillaryEntries.length === 1
                        ? 'Item Receipt Created Successfully!'
                        : `${selectedAncillaryEntries.length} Item Receipts Created!`,
                message: studentInfo.id
                    ? `Item Receipt ${seqLabel} totaling ₹${itemsPayingTotal.toLocaleString('en-IN')} has been saved and synced.`
                    : `Manual Item Receipt ${seqLabel} totaling ₹${itemsPayingTotal.toLocaleString('en-IN')} is ready to print.`,
                details: selectedAncillaryEntries
                    .map(opt => `${opt.label_en.split('/')[0].trim()}: ₹${itemRows[opt.key].amount.toLocaleString('en-IN')}`)
                    .join(' • ')
            });

            triggerPrintDialog();
            await fetchReceiptNumbers();
            if (studentInfo.id && studentInfo.academic_year_id) {
                await fetchStudentBalances(studentInfo.id, studentInfo.academic_year_id, true);
            }
        } catch (error: any) {
            console.error('Error generating item receipts:', error);
            setAlertModal({
                isOpen: true,
                type: 'error',
                title: 'Failed to Save Item Receipt',
                message: error.message || 'An unexpected error occurred while saving the item receipts.'
            });
        } finally {
            setSaving(false);
        }
    };

    const relationPrefix = studentInfo.gender?.toLowerCase().startsWith('f') ? 'D/o' : 'S/o';
    const fullStudentDisplayName = studentInfo.parent_name.trim()
        ? `${studentInfo.full_name} ${relationPrefix} ${studentInfo.parent_name}`
        : studentInfo.full_name;

    const printableItemRows =
        selectedAncillaryEntries.length > 0
            ? selectedAncillaryEntries
            : ANCILLARY_OPTIONS.filter(opt => itemRows[opt.key].selected);

    return (
        <div className="create-receipt-page">
            {/* Apple-Style Color-Coded Popup Modal (Green = Success, Red = Error) */}
            {alertModal.isOpen && (
                <div
                    className="cr-modal-overlay no-print"
                    role="dialog"
                    aria-modal="true"
                    onClick={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
                >
                    <div
                        className={`cr-modal-card ${alertModal.type}`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className={`cr-modal-icon ${alertModal.type}`}>
                            {alertModal.type === 'error' ? <AlertCircle size={34} /> : <CheckCircle2 size={34} />}
                        </div>
                        <h2>{alertModal.title}</h2>
                        <p>{alertModal.message}</p>
                        {alertModal.details && (
                            <div className="cr-modal-details">{alertModal.details}</div>
                        )}
                        <div className="cr-modal-actions">
                            {alertModal.type === 'success' && (
                                <button
                                    type="button"
                                    className="cr-modal-print-btn"
                                    onClick={() => window.print()}
                                >
                                    <Printer size={16} />
                                    <span>Print Receipt</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className={`cr-modal-btn ${alertModal.type}`}
                                onClick={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
                            >
                                {alertModal.type === 'success' ? 'Done' : 'Got It'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Top Navigation & Submit Bar */}
            <header className="cr-topbar no-print">
                <button type="button" className="cr-back-pill" onClick={() => navigate('/billing')}>
                    <ChevronLeft size={16} />
                    <span>Back to Billing</span>
                </button>

                <button
                    type="button"
                    className={`cr-submit-top-btn ${receiptType === 'item' ? 'emerald' : 'blue'}`}
                    onClick={handleSaveAndPrint}
                    disabled={saving}
                >
                    <Printer size={16} />
                    <span>
                        {saving
                            ? 'Saving...'
                            : receiptType === 'academic'
                                ? 'Submit & Print'
                                : `Submit & Print Item #${receiptNumber}`}
                    </span>
                </button>
            </header>

            {/* Dual Category Switcher Cards */}
            <section className="cr-category-grid no-print" aria-label="Receipt Type">
                <button
                    type="button"
                    className={`cr-category-card ${receiptType === 'academic' ? 'active-blue' : ''}`}
                    onClick={() => setReceiptType('academic')}
                >
                    <div className="cr-category-icon blue">
                        <Layers size={21} />
                    </div>
                    <div className="cr-category-copy">
                        <strong>Academic School Fee Receipt</strong>
                        <span>Next Sequence #{academicSeq} • 13 Fee Heads</span>
                    </div>
                </button>

                <button
                    type="button"
                    className={`cr-category-card ${receiptType === 'item' ? 'active-emerald' : ''}`}
                    onClick={() => setReceiptType('item')}
                >
                    <div className="cr-category-icon emerald">
                        <Package size={21} />
                    </div>
                    <div className="cr-category-copy">
                        <strong>Ancillary Items Receipt (5 Items)</strong>
                        <span>Next Sequence #{itemSeq} • Uniform, Books, Van, Tie & Belt, Shoes</span>
                    </div>
                </button>
            </section>

            {/* Two-Column Studio Grid */}
            <section className="cr-studio-grid no-print">
                {/* Left Column: Fill Student Details */}
                <div className="cr-surface-card cr-student-card">
                    <div className="cr-card-header">
                        <div className="cr-card-title-row">
                            <PencilLine size={18} className="cr-header-icon" />
                            <h2>Fill Student Details</h2>
                        </div>
                        {studentInfo.id ? (
                            <div className="cr-sync-actions">
                                <span className="cr-mode-pill synced">SYNCED</span>
                                <button
                                    type="button"
                                    className="cr-clear-sync"
                                    onClick={handleClearSyncedStudent}
                                    title="Switch back to manual entry"
                                >
                                    <X size={13} />
                                    <span>Clear</span>
                                </button>
                            </div>
                        ) : (
                            <span className="cr-mode-pill manual">MANUAL ENTRY</span>
                        )}
                    </div>

                    {/* Search & Select */}
                    <div className="cr-field cr-search-wrapper">
                        <label htmlFor="cr-student-search">Search & Select (Required for App Sync)</label>
                        <div className="cr-search-box">
                            <Search size={16} className="cr-search-icon" />
                            <input
                                id="cr-student-search"
                                type="text"
                                placeholder="Search student by name or registration no..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    searchStudents(e.target.value);
                                }}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    className="cr-search-clear"
                                    onClick={() => {
                                        setSearchQuery('');
                                        setSearchResults([]);
                                    }}
                                    aria-label="Clear search"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        {searchResults.length > 0 && (
                            <div className="cr-search-dropdown">
                                {searchResults.map((stu) => (
                                    <button
                                        type="button"
                                        key={stu.id}
                                        className="cr-search-result-item"
                                        onClick={() => handleSelectStudent(stu)}
                                    >
                                        <strong>{stu.full_name}</strong>
                                        <span>
                                            {stu.classes?.class_name || 'No Class'}
                                            {stu.classes?.section ? ` (${stu.classes.section})` : ''} • Reg:{' '}
                                            {stu.registration_number || 'N/A'}
                                            {stu.roll_number ? ` • Roll: ${stu.roll_number}` : ''}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Live Student Fee Status Card (when synced from DB) */}
                    {studentInfo.id && (
                        <div className="cr-balance-card">
                            <div className="cr-balance-label">
                                {receiptType === 'academic'
                                    ? 'Academic Fee Balance Status'
                                    : 'Ancillary Items Aggregate Status'}
                            </div>
                            <div className="cr-balance-metrics">
                                <div>
                                    <span>Assigned</span>
                                    <strong>
                                        ₹
                                        {(receiptType === 'academic'
                                            ? academicBalance.totalAmount
                                            : aggregateItemAssigned
                                        ).toLocaleString('en-IN')}
                                    </strong>
                                </div>
                                <div>
                                    <span>Paid</span>
                                    <strong className="green">
                                        ₹
                                        {(receiptType === 'academic'
                                            ? academicBalance.amountPaid
                                            : aggregateItemPaid
                                        ).toLocaleString('en-IN')}
                                    </strong>
                                </div>
                                <div>
                                    <span>Due</span>
                                    <strong
                                        className={
                                            (receiptType === 'academic'
                                                ? academicBalance.amountPending
                                                : aggregateItemDue) > 0
                                                ? 'red'
                                                : 'green'
                                        }
                                    >
                                        ₹
                                        {(receiptType === 'academic'
                                            ? academicBalance.amountPending
                                            : aggregateItemDue
                                        ).toLocaleString('en-IN')}
                                    </strong>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* 2-Column Student Details Grid */}
                    <div className="cr-two-col-fields">
                        <div className="cr-field">
                            <label htmlFor="cr-student-name">Student Name</label>
                            <input
                                id="cr-student-name"
                                type="text"
                                placeholder="Enter student name"
                                value={studentInfo.full_name}
                                onChange={(e) => handleStudentFieldChange('full_name', e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-father-name">Father / Guardian Name</label>
                            <input
                                id="cr-father-name"
                                type="text"
                                placeholder="Enter father / parent name"
                                value={studentInfo.parent_name}
                                onChange={(e) => handleStudentFieldChange('parent_name', e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-reg-no">Registration No</label>
                            <input
                                id="cr-reg-no"
                                type="text"
                                placeholder="e.g. GKVS-001"
                                value={studentInfo.registration_number}
                                onChange={(e) => handleStudentFieldChange('registration_number', e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-class-name">Class</label>
                            <input
                                id="cr-class-name"
                                type="text"
                                placeholder="e.g. Class 5"
                                value={studentInfo.class_name}
                                onChange={(e) => handleStudentFieldChange('class_name', e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-roll-no">Roll No</label>
                            <input
                                id="cr-roll-no"
                                type="text"
                                placeholder="e.g. 12"
                                value={studentInfo.roll_number}
                                onChange={(e) => handleStudentFieldChange('roll_number', e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-section">Section</label>
                            <input
                                id="cr-section"
                                type="text"
                                placeholder="e.g. A"
                                value={studentInfo.section}
                                onChange={(e) => handleStudentFieldChange('section', e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-receipt-no">
                                Receipt No. {receiptType === 'item' ? '(Start Seq)' : ''}
                            </label>
                            <input
                                id="cr-receipt-no"
                                type="text"
                                value={receiptNumber}
                                onChange={(e) => setReceiptNumber(e.target.value)}
                            />
                        </div>

                        <div className="cr-field">
                            <label htmlFor="cr-receipt-date">Receipt Date</label>
                            <input
                                id="cr-receipt-date"
                                type="date"
                                value={receiptDate}
                                onChange={(e) => setReceiptDate(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="cr-field">
                        <label htmlFor="cr-payment-mode">Payment Mode</label>
                        <select
                            id="cr-payment-mode"
                            value={paymentMode}
                            onChange={(e) => setPaymentMode(e.target.value)}
                        >
                            <option value="Cash">Cash</option>
                            <option value="Online / UPI">Online / UPI</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                            <option value="Cheque">Cheque</option>
                        </select>
                    </div>

                    {receiptType === 'academic' && (
                        <div className="cr-field">
                            <label htmlFor="cr-actual-paid">Actual Amount Paid (₹)</label>
                            <input
                                id="cr-actual-paid"
                                type="number"
                                min="0"
                                placeholder="0"
                                value={actualAmountPaid}
                                onChange={(e) => setActualAmountPaid(e.target.value)}
                            />
                            <span className="cr-field-hint">Leave blank if full amount paid</span>
                        </div>
                    )}

                    <div className="cr-field">
                        <label htmlFor="cr-words">Rupees in Words</label>
                        <input
                            id="cr-words"
                            type="text"
                            placeholder="e.g. Three Thousand Rupees Only"
                            value={rupeesInWords}
                            onChange={(e) => setRupeesInWords(e.target.value)}
                        />
                    </div>
                </div>

                {/* Right Column: Particulars (Academic 13 Heads OR Ancillary 5 Items) */}
                {receiptType === 'academic' ? (
                    <div className="cr-surface-card cr-particulars-card">
                        <div className="cr-card-header">
                            <div className="cr-card-title-row">
                                <IndianRupee size={18} className="cr-header-icon" />
                                <h2>Enter Fee Particulars (13 Items)</h2>
                            </div>
                            <span className="cr-seq-pill blue">Receipt #{receiptNumber}</span>
                        </div>

                        <div className="cr-particulars-list">
                            {feeItems.map((item) => (
                                <div key={item.id} className="cr-particular-row">
                                    <div className="cr-particular-copy">
                                        <span className="cr-particular-title">
                                            {item.id}. {item.label_en}
                                        </span>
                                        <span className="cr-particular-sub">{item.label_kn}</span>
                                    </div>
                                    <div className="cr-amount-box">
                                        <span>₹</span>
                                        <input
                                            type="number"
                                            min="0"
                                            value={item.amount || ''}
                                            onChange={(e) => handleFeeAmountChange(item.id, e.target.value)}
                                            placeholder="0"
                                            aria-label={item.label_en}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="cr-particulars-footer">
                            <div className="cr-total-summary">
                                <span>TOTAL PAYING NOW:</span>
                                <strong className="blue">₹{effectiveAcademicPaid.toLocaleString('en-IN')}</strong>
                            </div>
                            <button
                                type="button"
                                className="cr-submit-full-btn blue"
                                onClick={handleSaveAndPrint}
                                disabled={saving}
                            >
                                <Printer size={18} />
                                <span>{saving ? 'Saving...' : 'Submit & Print Official Receipt'}</span>
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="cr-surface-card cr-particulars-card">
                        <div className="cr-card-header">
                            <div className="cr-card-title-row">
                                <Package size={18} className="cr-header-icon emerald" />
                                <h2>Ancillary Items Particulars (5 Items)</h2>
                            </div>
                            <span className="cr-seq-pill emerald">Receipt #{receiptNumber}</span>
                        </div>

                        <div className="cr-items-checklist">
                            {ANCILLARY_OPTIONS.map((opt) => {
                                const rowState = itemRows[opt.key];
                                const bal = itemBalances[opt.key];
                                return (
                                    <div
                                        key={opt.key}
                                        className={`cr-item-row-card ${rowState.selected ? 'checked' : ''}`}
                                    >
                                        <div
                                            className="cr-item-row-left"
                                            onClick={() => handleToggleItemRow(opt.key)}
                                            style={{ cursor: 'pointer', flex: 1 }}
                                        >
                                            <button
                                                type="button"
                                                role="checkbox"
                                                aria-checked={rowState.selected}
                                                aria-label={`Select ${opt.label_en}`}
                                                className={`cr-checkbox ${rowState.selected ? 'checked' : ''}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleToggleItemRow(opt.key);
                                                }}
                                            >
                                                {rowState.selected && <Check size={13} strokeWidth={3} />}
                                            </button>

                                            <span className="cr-item-emoji" aria-hidden="true">
                                                {opt.icon}
                                            </span>

                                            <div className="cr-item-info">
                                                <span className="cr-item-title">{opt.label_en}</span>
                                                <span className="cr-item-balance-line">
                                                    Assigned: <strong>₹{bal.assigned.toLocaleString('en-IN')}</strong>{' '}
                                                    &nbsp;Paid:{' '}
                                                    <strong className="green">₹{bal.paid.toLocaleString('en-IN')}</strong>{' '}
                                                    &nbsp;Due:{' '}
                                                    <strong className={bal.due > 0 ? 'red' : 'green'}>
                                                        ₹{bal.due.toLocaleString('en-IN')}
                                                    </strong>
                                                </span>
                                            </div>
                                        </div>

                                        <div className={`cr-amount-box ${rowState.selected ? 'emerald' : ''}`}>
                                            <span>₹</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={rowState.amount || ''}
                                                onChange={(e) => handleItemRowAmountChange(opt.key, e.target.value)}
                                                placeholder="0"
                                                aria-label={`${opt.label_en} paying amount`}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="cr-field cr-remarks-field">
                            <label htmlFor="cr-item-remarks">Remarks / Notes (Optional)</label>
                            <input
                                id="cr-item-remarks"
                                type="text"
                                placeholder="e.g. Received for 2 Sets Uniform & Books"
                                value={itemRemarks}
                                onChange={(e) => setItemRemarks(e.target.value)}
                            />
                        </div>

                        <div className="cr-particulars-footer">
                            <div className="cr-total-summary">
                                <span>TOTAL PAYING NOW:</span>
                                <strong className="emerald">₹{itemsPayingTotal.toLocaleString('en-IN')}</strong>
                            </div>
                            <button
                                type="button"
                                className="cr-submit-full-btn emerald"
                                onClick={handleSaveAndPrint}
                                disabled={saving}
                            >
                                <Printer size={18} />
                                <span>
                                    {saving
                                        ? 'Saving...'
                                        : selectedAncillaryEntries.length > 1
                                            ? `Submit & Print ${selectedAncillaryEntries.length} Item Receipts`
                                            : 'Submit & Print Item Receipt'}
                                </span>
                            </button>
                        </div>
                    </div>
                )}
            </section>

            {/* Live Official Printable Receipt Preview (Single A4 Page Navy & Gold Design) */}
            <section className="cr-preview-wrapper">
                <div className="cr-preview-heading no-print">
                    <h3>Official Printable Receipt Preview</h3>
                    <span>Formats cleanly onto a single A4 page when printed</span>
                </div>

                <div className="receipt-preview-area">
                    <div className="official-receipt-sheet" id="printable-receipt">
                        <span className="rc-corner rc-corner-tl" aria-hidden="true">❖</span>
                        <span className="rc-corner rc-corner-tr" aria-hidden="true">❖</span>

                        {/* Formal Header */}
                        <div className="rc-header">
                            <div className="rc-logo-col">
                                <img src="/logo.jpeg" alt="GKVS School Logo" className="rc-school-logo" />
                            </div>

                            <div className="rc-title-col">
                                <div className="rc-trust-line">
                                    ಅಪ್ಪಾಜಿ ಶಿಕ್ಷಣ ಸಂಸ್ಥೆ (ರಿ.) / Appaji Education Trust (R.)
                                </div>
                                <h1 className="rc-school-name-kn">ಗ್ರಾಮೀಣ ಕ್ರೀಡಾ ವಸತಿ ಶಾಲೆ</h1>
                                <h2 className="rc-school-name-en">GRAMEENA KRIDA VASATI SHALE</h2>
                                <div className="rc-gold-pill">SHARAN SIRASAGI, KALABURAGI</div>
                                <div className="rc-navy-pill">
                                    {receiptType === 'academic'
                                        ? 'FEE RECEIPT • ಶುಲ್ಕ ರಸೀದಿ'
                                        : 'ANCILLARY ITEMS RECEIPT • ವಿಶೇಷ ಶುಲ್ಕ ರಸೀದಿ'}
                                </div>
                            </div>

                            <div className="rc-emblem-col" aria-hidden="true">
                                <div className="rc-year-crest">
                                    <span className="rc-crest-label">SESSION</span>
                                    <strong className="rc-crest-val">
                                        {studentInfo.academic_year_name || '2026-27'}
                                    </strong>
                                </div>
                            </div>
                        </div>

                        <div className="rc-divider-rule" />

                        {/* Rounded Student Metadata Box */}
                        <div className="rc-info-box">
                            <div className="rc-info-row">
                                <div className="rc-info-cell">
                                    <span className="rc-info-lbl">Receipt No. :</span>
                                    <span className="rc-info-val bold">#{receiptNumber}</span>
                                </div>
                                <div className="rc-info-cell right">
                                    <span className="rc-info-lbl">Date :</span>
                                    <span className="rc-info-val bold">{formatDisplayDate(receiptDate)}</span>
                                </div>
                            </div>

                            <div className="rc-info-row">
                                <div className="rc-info-cell grow">
                                    <span className="rc-info-lbl">Name :</span>
                                    <span className="rc-info-val">{fullStudentDisplayName || '\u00A0'}</span>
                                </div>
                                <div className="rc-info-cell right">
                                    <span className="rc-info-lbl">Roll No. :</span>
                                    <span className="rc-info-val">{studentInfo.roll_number || '-'}</span>
                                </div>
                            </div>

                            <div className="rc-info-row">
                                <div className="rc-info-cell">
                                    <span className="rc-info-lbl">Class / Std. :</span>
                                    <span className="rc-info-val">
                                        {studentInfo.class_name}
                                        {studentInfo.section ? ` (${studentInfo.section})` : ''}
                                    </span>
                                </div>
                                <div className="rc-info-cell">
                                    <span className="rc-info-lbl">Reg. No. :</span>
                                    <span className="rc-info-val">{studentInfo.registration_number || '-'}</span>
                                </div>
                                <div className="rc-info-cell right">
                                    <span className="rc-info-lbl">Mode :</span>
                                    <span className="rc-info-val">{paymentMode}</span>
                                </div>
                            </div>
                        </div>

                        {/* Navy Header Table */}
                        {receiptType === 'academic' ? (
                            <table className="rc-table">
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
                                                <td className="rc-td-center">
                                                    {String(item.id).padStart(2, '0')}.
                                                </td>
                                                <td className="rc-td-label">
                                                    <span>{item.label_en}</span>
                                                    <span className="rc-kn-inline"> / {item.label_kn}</span>
                                                </td>
                                                <td className="rc-td-num">
                                                    {item.amount > 0 ? wholeRs.toLocaleString('en-IN') : ''}
                                                </td>
                                                <td className="rc-td-num">
                                                    {item.amount > 0 ? String(paise).padStart(2, '0') : ''}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td colSpan={2} className="rc-total-label">
                                            TOTAL ({paymentMode.toUpperCase()})
                                        </td>
                                        <td className="rc-total-num">
                                            {Math.floor(effectiveAcademicPaid).toLocaleString('en-IN')}
                                        </td>
                                        <td className="rc-total-num">
                                            {String(
                                                Math.round((effectiveAcademicPaid - Math.floor(effectiveAcademicPaid)) * 100)
                                            ).padStart(2, '0')}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        ) : (
                            <table className="rc-table">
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
                                    {printableItemRows.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="rc-td-center rc-empty-row">
                                                Select items above to preview particulars
                                            </td>
                                        </tr>
                                    ) : (
                                        printableItemRows.map((opt, index) => {
                                            const paidAmt = itemRows[opt.key].amount;
                                            const assignedAmt = itemBalances[opt.key].assigned;
                                            const rowTotal = assignedAmt > 0 ? assignedAmt : paidAmt;
                                            return (
                                                <tr key={opt.key}>
                                                    <td className="rc-td-center">
                                                        {String(index + 1).padStart(2, '0')}.
                                                    </td>
                                                    <td className="rc-td-label">
                                                        <span>{opt.label_en}</span>
                                                        <span className="rc-kn-inline"> / {opt.label_kn}</span>
                                                    </td>
                                                    <td className="rc-td-num">
                                                        {rowTotal > 0 ? `₹${rowTotal.toLocaleString('en-IN')}` : '-'}
                                                    </td>
                                                    <td className="rc-td-num">
                                                        {paidAmt > 0 ? `₹${paidAmt.toLocaleString('en-IN')}` : '-'}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td colSpan={3} className="rc-total-label">
                                            TOTAL PAID NOW
                                        </td>
                                        <td className="rc-total-num">
                                            ₹{itemsPayingTotal.toLocaleString('en-IN')}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        )}

                        {receiptType === 'item' && itemRemarks.trim() && (
                            <div className="rc-words-row">
                                <span className="rc-words-pill">Remarks :</span>
                                <span className="rc-words-val">{itemRemarks}</span>
                            </div>
                        )}

                        <div className="rc-words-row">
                            <span className="rc-words-pill">Rupees in words :</span>
                            <span className="rc-words-val">{rupeesInWords || '\u00A0'}</span>
                        </div>

                        <div className="rc-footer-signatures">
                            <div className="rc-parent-sign-box">Parents Signature</div>

                            <div className="rc-seal-circle" aria-hidden="true">
                                <span>GKVS</span>
                                <small>SHARAN SIRASAGI</small>
                            </div>

                            <div className="rc-auth-sign">
                                <div className="rc-sign-line" />
                                <strong>Signature</strong>
                                <span>(Principal / Authorised Signatory)</span>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
