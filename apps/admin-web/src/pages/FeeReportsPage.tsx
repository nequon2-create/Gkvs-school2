import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { CachedImage } from '../components/common/CachedImage';
import { prefetchCachedMedia } from '../utils/mediaCache';
import { fetchAllPaginated } from '../utils/supabasePagination';
import { getWebCache, invalidateWebCache, setWebCache } from '../utils/webDataCache';
import {
    ChevronLeft,
    Search,
    Phone,
    MessageSquare,
    AlertCircle,
    CheckCircle2,
    TrendingUp,
    RefreshCw,
    X,
    FileSpreadsheet,
    Users,
    Receipt,
    Package,
    Eye,
    Pencil,
    Ban,
    Trash2,
    RotateCcw
} from 'lucide-react';
import './FeeReportsPage.css';
import { ReceiptViewModal } from '../components/shared/ReceiptViewModal';

interface ClassItem {
    id: string;
    class_name: string;
    section: string | null;
}

interface StudentFeeDetail {
    student_id: string;
    full_name: string;
    registration_number: string;
    photo_url: string | null;
    parent_phone: string | null;
    parent_name: string | null;
    className: string;
    class_id?: string;
    total_amount: number;
    paid_amount: number;
    pending_amount: number;
    alert_active: boolean;
    alert_frequency: string;
    alert_last_shown_at: string | null;
    last_payment_date: string | null;
}

interface ItemFeeStudentDetail {
    student_id: string;
    full_name: string;
    registration_number: string;
    photo_url: string | null;
    parent_phone: string | null;
    parent_name: string | null;
    className: string;
    class_id?: string;
    item_type: AncillaryKey;
    item_label: string;
    amount_total: number;
    amount_paid: number;
    amount_pending: number;
    last_payment_date: string | null;
    updated_at: string | null;
}

interface FeeReceiptRecord {
    id: string;
    student_id: string;
    academic_year_id: string;
    receipt_number: number;
    item_receipt_number: number | null;
    receipt_type: 'academic' | 'item' | null;
    item_type: string | null;
    receipt_date: string;
    total_amount: number;
    amount_paid: number;
    amount_pending: number;
    payment_status: string | null;
    payment_mode: string;
    is_cancelled: boolean | null;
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
    student_name: string;
    registration_number: string;
    parent_name: string | null;
    className: string;
    class_id?: string;
}

type AncillaryKey = 'uniform' | 'books' | 'van' | 'tie_belt' | 'shoes';
type PrimaryTab = 'academic_ledger' | 'academic_receipts' | 'items_report';
type ItemsSubTab = 'ledger' | 'receipts';

const ANCILLARY_ITEMS: {
    key: AncillaryKey;
    label: string;
    shortLabel: string;
    icon: string;
    accentColor: string;
    bgTint: string;
}[] = [
    { key: 'uniform', label: 'School Dress / Uniform', shortLabel: 'SCHOOL DRESS / UNIFORM', icon: '👔', accentColor: '#2563EB', bgTint: '#EFF6FF' },
    { key: 'books', label: 'Books Fee', shortLabel: 'BOOKS FEE', icon: '📚', accentColor: '#4F46E5', bgTint: '#EEF2FF' },
    { key: 'van', label: 'Van / Transport Fee', shortLabel: 'VAN / TRANSPORT', icon: '🚌', accentColor: '#D97706', bgTint: '#FFFBEB' },
    { key: 'tie_belt', label: 'Tie & Belt Fee', shortLabel: 'TIE & BELT', icon: '🎗️', accentColor: '#0D9488', bgTint: '#F0FDFA' },
    { key: 'shoes', label: 'Shoes Fee', shortLabel: 'SHOES FEE', icon: '👟', accentColor: '#9333EA', bgTint: '#FAF5FF' }
];

const ACADEMIC_HEAD_FIELDS: { key: keyof FeeReceiptRecord; label: string }[] = [
    { key: 'admission_fee', label: 'Admn. / Re-Admn. Fee' },
    { key: 'tuition_fee', label: 'Tuition Fee' },
    { key: 'betterment_fee', label: 'Betterment Fee' },
    { key: 'sports_fee', label: 'Sports Fee' },
    { key: 'reading_room_fee', label: 'Reading Room Fee' },
    { key: 'medical_fee', label: 'Medical Fee' },
    { key: 'laboratory_fee', label: 'Laboratory Fee' },
    { key: 'ave_fee', label: 'AVE Fee' },
    { key: 'swf', label: 'SWF' },
    { key: 'tbf', label: 'TBF' },
    { key: 'examination_fee', label: 'Examination Fee' },
    { key: 'fines', label: 'Fines' },
    { key: 'others', label: 'Others' }
];

const formatDateShort = (dateStr: string | null) => {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatDateNumeric = (dateStr: string | null) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB');
};

export function FeeReportsPage() {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [classes, setClasses] = useState<ClassItem[]>([]);
    const [currentYearId, setCurrentYearId] = useState<string | null>(null);

    // Primary 3 Tabs & Items Sub-Tabs
    const [activeTab, setActiveTab] = useState<PrimaryTab>('academic_ledger');
    const [itemsSubTab, setItemsSubTab] = useState<ItemsSubTab>('ledger');

    // Filters
    const [selectedClassId, setSelectedClassId] = useState<string>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [ledgerStatusFilter, setLedgerStatusFilter] = useState<'all' | 'paid' | 'pending' | 'unpaid'>('all');
    const [receiptStatusFilter, setReceiptStatusFilter] = useState<'all' | 'active' | 'cancelled'>('all');
    const [showOnlyRecentPaid, setShowOnlyRecentPaid] = useState(false);
    const [selectedItemFilter, setSelectedItemFilter] = useState<'all' | AncillaryKey>('all');

    // Datasets
    const [students, setStudents] = useState<StudentFeeDetail[]>([]);
    const [itemStudents, setItemStudents] = useState<ItemFeeStudentDetail[]>([]);
    const [academicReceipts, setAcademicReceipts] = useState<FeeReceiptRecord[]>([]);
    const [itemReceipts, setItemReceipts] = useState<FeeReceiptRecord[]>([]);

    // Modals & Interactive State
    const [selectedStudentForAlert, setSelectedStudentForAlert] = useState<StudentFeeDetail | null>(null);
    const [alertFrequency, setAlertFrequency] = useState<'once' | 'daily' | 'weekly' | 'always'>('once');
    const [submittingAlert, setSubmittingAlert] = useState(false);

    const [selectedStudentForHistory, setSelectedStudentForHistory] = useState<{
        student_id: string;
        full_name: string;
        className: string;
        itemType?: string;
    } | null>(null);
    const [paymentHistory, setPaymentHistory] = useState<FeeReceiptRecord[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    const [selectedReceiptIdForModal, setSelectedReceiptIdForModal] = useState<string | null>(null);

    // Edit Receipt Modal State
    const [editingReceipt, setEditingReceipt] = useState<FeeReceiptRecord | null>(null);
    const [editDate, setEditDate] = useState('');
    const [editMode, setEditMode] = useState('Cash');
    const [editAmountPaid, setEditAmountPaid] = useState<number>(0);
    const [editTotalAmount, setEditTotalAmount] = useState<number>(0);
    const [editItemType, setEditItemType] = useState<AncillaryKey>('uniform');
    const [editHeads, setEditHeads] = useState<Record<string, number>>({});
    const [savingReceiptEdit, setSavingReceiptEdit] = useState(false);

    // Confirmation Modal State (Cancel/Restore/Delete Receipt or Deactivate Alert)
    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        confirmLabel: string;
        tone: 'danger' | 'warning' | 'success';
        onConfirm: () => Promise<void>;
    } | null>(null);
    const [processingConfirm, setProcessingConfirm] = useState(false);

    // Apple Toast Banner
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
    };

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 3800);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
        void Promise.resolve().then(() => fetchInitialData());
    }, []);

    useEffect(() => {
        if (currentYearId) {
            void Promise.resolve().then(() => fetchAllReportsData());
        }
    }, [currentYearId]);

    const fetchInitialData = async () => {
        try {
            const cachedInit = getWebCache<{ classes: ClassItem[]; currentYearId: string }>('fee_reports_init', 5 * 60 * 1000);
            if (cachedInit) {
                setClasses(cachedInit.classes);
                setCurrentYearId(cachedInit.currentYearId);
                return;
            }

            const [classesRes, yearRes] = await Promise.all([
                supabase.from('classes').select('id, class_name, section').order('numeric_value', { ascending: true }),
                supabase.from('academic_years').select('id').eq('is_current', true).single()
            ]);

            if (classesRes.data) setClasses(classesRes.data);
            if (yearRes.data) setCurrentYearId(yearRes.data.id);
            if (classesRes.data && yearRes.data?.id) {
                setWebCache('fee_reports_init', { classes: classesRes.data, currentYearId: yearRes.data.id });
            }
        } catch (e) {
            console.error('Error fetching initial data:', e);
        }
    };

    const fetchAllReportsData = async (isManualRefresh = false) => {
        if (!currentYearId) return;
        const cacheKey = `fee_reports_${currentYearId}`;
        if (!isManualRefresh) {
            const cachedReport = getWebCache<{
                academicReceipts: FeeReceiptRecord[];
                itemReceipts: FeeReceiptRecord[];
                students: StudentFeeDetail[];
                itemStudents: ItemFeeStudentDetail[];
            }>(cacheKey, 3 * 60 * 1000);
            if (cachedReport) {
                setAcademicReceipts(cachedReport.academicReceipts);
                setItemReceipts(cachedReport.itemReceipts);
                setStudents(cachedReport.students);
                setItemStudents(cachedReport.itemStudents);
                setLoading(false);
                setRefreshing(false);
                void prefetchCachedMedia(cachedReport.students.map((s) => s.photo_url), 40);
                return;
            }
        }

        if (isManualRefresh) setRefreshing(true);
        else setLoading(true);

        try {
            const [studentsList, feesList, itemFeesList, rawReceipts] = await Promise.all([
                fetchAllPaginated<any>((from, to) =>
                    supabase
                        .from('students')
                        .select(`
                            id,
                            full_name,
                            registration_number,
                            photo_url,
                            parent_phone,
                            parent_name,
                            classes (
                                id,
                                class_name,
                                section
                            )
                        `)
                        .or(`academic_year_id.eq.${currentYearId},academic_year_id.is.null`)
                        .eq('is_active', true)
                        .range(from, to)
                ),
                fetchAllPaginated<any>((from, to) =>
                    supabase
                        .from('student_fees')
                        .select('*')
                        .eq('academic_year_id', currentYearId)
                        .range(from, to)
                ),
                fetchAllPaginated<any>((from, to) =>
                    supabase
                        .from('student_item_fees')
                        .select('*')
                        .eq('academic_year_id', currentYearId)
                        .range(from, to)
                ),
                fetchAllPaginated<any>((from, to) =>
                    supabase
                        .from('fee_receipts')
                        .select('*')
                        .eq('academic_year_id', currentYearId)
                        .order('receipt_date', { ascending: false })
                        .order('created_at', { ascending: false })
                        .range(from, to)
                ),
            ]);

            const studentMap = new Map<string, any>();
            studentsList.forEach((s: any) => studentMap.set(s.id, s));

            const feesMap = new Map<string, any>();
            feesList.forEach((f: any) => feesMap.set(f.student_id, f));

            // Build Academic & Item receipt lists and compute paid totals strictly from active (non-cancelled) receipts
            const acadRecs: FeeReceiptRecord[] = [];
            const itemRecs: FeeReceiptRecord[] = [];
            const latestAcademicPaymentMap = new Map<string, string>();
            const latestItemPaymentMap = new Map<string, string>();
            const academicPaidByStudent = new Map<string, number>();
            const itemPaidByKey = new Map<string, number>();

            rawReceipts.forEach((r: any) => {
                const st = studentMap.get(r.student_id);
                const classLabel = st?.classes
                    ? `${st.classes.class_name}${st.classes.section ? ` - ${st.classes.section}` : ''}`
                    : 'N/A';

                const normalized: FeeReceiptRecord = {
                    ...r,
                    total_amount: Number(r.total_amount) || 0,
                    amount_paid: Number(r.amount_paid) || 0,
                    amount_pending: Number(r.amount_pending) || 0,
                    admission_fee: Number(r.admission_fee) || 0,
                    tuition_fee: Number(r.tuition_fee) || 0,
                    betterment_fee: Number(r.betterment_fee) || 0,
                    sports_fee: Number(r.sports_fee) || 0,
                    reading_room_fee: Number(r.reading_room_fee) || 0,
                    medical_fee: Number(r.medical_fee) || 0,
                    laboratory_fee: Number(r.laboratory_fee) || 0,
                    ave_fee: Number(r.ave_fee) || 0,
                    swf: Number(r.swf) || 0,
                    tbf: Number(r.tbf) || 0,
                    examination_fee: Number(r.examination_fee) || 0,
                    fines: Number(r.fines) || 0,
                    others: Number(r.others) || 0,
                    student_name: st?.full_name || 'Unknown Student',
                    registration_number: st?.registration_number || 'N/A',
                    parent_name: st?.parent_name || null,
                    className: classLabel,
                    class_id: st?.classes?.id
                };

                if (r.receipt_type === 'item') {
                    itemRecs.push(normalized);
                    if (!r.is_cancelled && r.student_id && r.item_type) {
                        const key = `${r.student_id}_${r.item_type}`;
                        itemPaidByKey.set(key, (itemPaidByKey.get(key) || 0) + normalized.amount_paid);
                        if (!latestItemPaymentMap.has(key)) {
                            latestItemPaymentMap.set(key, r.receipt_date);
                        }
                    }
                } else {
                    acadRecs.push(normalized);
                    if (!r.is_cancelled && r.student_id) {
                        academicPaidByStudent.set(
                            r.student_id,
                            (academicPaidByStudent.get(r.student_id) || 0) + normalized.amount_paid
                        );
                        if (!latestAcademicPaymentMap.has(r.student_id)) {
                            latestAcademicPaymentMap.set(r.student_id, r.receipt_date);
                        }
                    }
                }
            });

            // Sort receipts nicely by receipt sequence desc
            acadRecs.sort((a, b) => (b.receipt_number || 0) - (a.receipt_number || 0));
            itemRecs.sort((a, b) => (b.item_receipt_number ?? b.receipt_number ?? 0) - (a.item_receipt_number ?? a.receipt_number ?? 0));

            setAcademicReceipts(acadRecs);
            setItemReceipts(itemRecs);

            // Map Academic Student Ledger (strictly derive paid/pending from non-cancelled academic receipts)
            const mappedStudents: StudentFeeDetail[] = studentsList.map((s: any) => {
                const feeRecord = feesMap.get(s.id) || null;
                const total = Number(feeRecord?.total_amount) || 0;
                const paid = academicPaidByStudent.get(s.id) || 0;
                const pending = Math.max(0, total - paid);

                return {
                    student_id: s.id,
                    full_name: s.full_name,
                    registration_number: s.registration_number || 'N/A',
                    photo_url: s.photo_url,
                    parent_phone: s.parent_phone,
                    parent_name: s.parent_name,
                    className: s.classes ? `${s.classes.class_name}${s.classes.section ? ` - ${s.classes.section}` : ''}` : 'N/A',
                    class_id: s.classes?.id,
                    total_amount: total,
                    paid_amount: paid,
                    pending_amount: pending,
                    alert_active: Boolean(feeRecord?.alert_active),
                    alert_frequency: feeRecord?.alert_frequency || 'once',
                    alert_last_shown_at: feeRecord?.alert_last_shown_at || null,
                    last_payment_date: latestAcademicPaymentMap.get(s.id) || null
                };
            });

            mappedStudents.sort((a, b) => a.full_name.localeCompare(b.full_name));
            setStudents(mappedStudents);

            // Map Item Student Ledger (strictly derive paid/pending from non-cancelled item receipts)
            const mappedItems: ItemFeeStudentDetail[] = [];
            itemFeesList.forEach((row: any) => {
                const student = studentMap.get(row.student_id);
                if (!student) return;
                const meta = ANCILLARY_ITEMS.find(m => m.key === row.item_type);
                const dateKey = `${row.student_id}_${row.item_type}`;
                const total = Number(row.amount_total) || 0;
                const paid = itemPaidByKey.get(dateKey) || 0;
                const pending = Math.max(0, total - paid);

                mappedItems.push({
                    student_id: student.id,
                    full_name: student.full_name,
                    registration_number: student.registration_number || 'N/A',
                    photo_url: student.photo_url,
                    parent_phone: student.parent_phone,
                    parent_name: student.parent_name,
                    className: student.classes ? `${student.classes.class_name}${student.classes.section ? ` - ${student.classes.section}` : ''}` : 'N/A',
                    class_id: student.classes?.id,
                    item_type: row.item_type,
                    item_label: meta?.label || row.item_type,
                    amount_total: total,
                    amount_paid: paid,
                    amount_pending: pending,
                    last_payment_date: latestItemPaymentMap.get(dateKey) || null,
                    updated_at: row.updated_at || row.created_at || null
                });
            });

            mappedItems.sort((a, b) => a.full_name.localeCompare(b.full_name));
            setItemStudents(mappedItems);
            setWebCache(`fee_reports_${currentYearId}`, {
                academicReceipts: acadRecs,
                itemReceipts: itemRecs,
                students: mappedStudents,
                itemStudents: mappedItems,
            });
            void prefetchCachedMedia(mappedStudents.map((s) => s.photo_url), 40);
        } catch (e: any) {
            console.error('Error fetching fee reports data:', e);
            showToast('error', e.message || 'Failed to load fee reports.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const isRecentlyPaid = (dateStr: string | null) => {
        if (!dateStr) return false;
        const pDate = new Date(dateStr);
        const diffTime = Math.abs(Date.now() - pDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        return diffDays <= 3;
    };

    const getWhatsAppLink = (fullName: string, regNo: string, pendingAmt: number, phone: string | null, itemDesc?: string) => {
        if (!phone) return '#';
        const rawPhone = phone.replace(/\D/g, '');
        const formattedPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
        const target = itemDesc ? `${itemDesc}` : 'Academic School Fees';
        const message = `Dear Parent, reminder from GKVS School regarding the pending ${target} for: ${fullName} (Reg No: ${regNo}). Outstanding balance: ₹${pendingAmt.toLocaleString('en-IN')}.\n\nKindly pay at the school office or via school UPI. Thank you.`;
        return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
    };

    // Filtered Datasets
    const classFilteredAcademicStudents = useMemo(() => {
        return selectedClassId === 'all'
            ? students
            : students.filter(s => s.class_id === selectedClassId);
    }, [students, selectedClassId]);

    const filteredAcademicStudents = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return classFilteredAcademicStudents.filter(student => {
            const matchQuery = !q ||
                student.full_name.toLowerCase().includes(q) ||
                student.registration_number.toLowerCase().includes(q) ||
                (student.parent_name || '').toLowerCase().includes(q);

            let matchStatus = true;
            if (ledgerStatusFilter === 'paid') {
                matchStatus = student.total_amount > 0 && student.pending_amount === 0;
            } else if (ledgerStatusFilter === 'pending') {
                matchStatus = student.paid_amount > 0 && student.pending_amount > 0;
            } else if (ledgerStatusFilter === 'unpaid') {
                matchStatus = student.total_amount > 0 && student.paid_amount === 0;
            }

            const matchRecent = showOnlyRecentPaid ? isRecentlyPaid(student.last_payment_date) : true;
            return matchQuery && matchStatus && matchRecent;
        });
    }, [classFilteredAcademicStudents, searchQuery, ledgerStatusFilter, showOnlyRecentPaid]);

    const filteredAcademicReceipts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return academicReceipts.filter(rec => {
            const matchClass = selectedClassId === 'all' || rec.class_id === selectedClassId;
            const matchStatus =
                receiptStatusFilter === 'all'
                    ? true
                    : receiptStatusFilter === 'active'
                        ? !rec.is_cancelled
                        : Boolean(rec.is_cancelled);
            const matchQuery = !q ||
                String(rec.receipt_number).includes(q.replace('#', '')) ||
                rec.student_name.toLowerCase().includes(q) ||
                rec.registration_number.toLowerCase().includes(q);

            return matchClass && matchStatus && matchQuery;
        });
    }, [academicReceipts, selectedClassId, receiptStatusFilter, searchQuery]);

    const classFilteredItemStudents = useMemo(() => {
        return selectedClassId === 'all'
            ? itemStudents
            : itemStudents.filter(i => i.class_id === selectedClassId);
    }, [itemStudents, selectedClassId]);

    const filteredItemStudents = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return classFilteredItemStudents.filter(item => {
            const matchItem = selectedItemFilter === 'all' || item.item_type === selectedItemFilter;
            const matchQuery = !q ||
                item.full_name.toLowerCase().includes(q) ||
                item.registration_number.toLowerCase().includes(q) ||
                (item.parent_name || '').toLowerCase().includes(q);

            let matchStatus = true;
            if (ledgerStatusFilter === 'paid') {
                matchStatus = item.amount_total > 0 && item.amount_pending === 0;
            } else if (ledgerStatusFilter === 'pending') {
                matchStatus = item.amount_paid > 0 && item.amount_pending > 0;
            } else if (ledgerStatusFilter === 'unpaid') {
                matchStatus = item.amount_total > 0 && item.amount_paid === 0;
            }

            return matchItem && matchQuery && matchStatus;
        });
    }, [classFilteredItemStudents, selectedItemFilter, searchQuery, ledgerStatusFilter]);

    const filteredItemReceipts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return itemReceipts.filter(rec => {
            const matchClass = selectedClassId === 'all' || rec.class_id === selectedClassId;
            const matchItem = selectedItemFilter === 'all' || rec.item_type === selectedItemFilter;
            const matchStatus =
                receiptStatusFilter === 'all'
                    ? true
                    : receiptStatusFilter === 'active'
                        ? !rec.is_cancelled
                        : Boolean(rec.is_cancelled);
            const seqStr = String(rec.item_receipt_number ?? rec.receipt_number);
            const matchQuery = !q ||
                seqStr.includes(q.replace('#', '')) ||
                rec.student_name.toLowerCase().includes(q) ||
                rec.registration_number.toLowerCase().includes(q);

            return matchClass && matchItem && matchStatus && matchQuery;
        });
    }, [itemReceipts, selectedClassId, selectedItemFilter, receiptStatusFilter, searchQuery]);

    // Summary Metrics
    const academicLedgerMetrics = useMemo(() => {
        const source = classFilteredAcademicStudents;
        return {
            collected: source.reduce((s, r) => s + r.paid_amount, 0),
            due: source.reduce((s, r) => s + r.pending_amount, 0),
            paidCount: source.filter(r => r.total_amount > 0 && r.pending_amount === 0).length,
            pendingCount: source.filter(r => r.paid_amount > 0 && r.pending_amount > 0).length,
            unpaidCount: source.filter(r => r.total_amount > 0 && r.paid_amount === 0).length
        };
    }, [classFilteredAcademicStudents]);

    const academicReceiptMetrics = useMemo(() => {
        const active = academicReceipts.filter(r => !r.is_cancelled);
        const cancelled = academicReceipts.filter(r => Boolean(r.is_cancelled));
        return {
            revenue: active.reduce((s, r) => s + r.amount_paid, 0),
            activeCount: active.length,
            cancelledCount: cancelled.length,
            totalCount: academicReceipts.length
        };
    }, [academicReceipts]);

    const itemCategorySummaries = useMemo(() => {
        return ANCILLARY_ITEMS.map(itemMeta => {
            const rows = classFilteredItemStudents.filter(r => r.item_type === itemMeta.key);
            const collected = rows.reduce((s, r) => s + r.amount_paid, 0);
            const due = rows.reduce((s, r) => s + r.amount_pending, 0);
            const total = rows.reduce((s, r) => s + r.amount_total, 0);
            const pctPaid = total > 0 ? Math.round((collected / total) * 100) : 0;
            return { ...itemMeta, collected, due, total, pctPaid };
        });
    }, [classFilteredItemStudents]);

    const totalAncillarySummary = useMemo(() => {
        const collected = itemCategorySummaries.reduce((s, c) => s + c.collected, 0);
        const due = itemCategorySummaries.reduce((s, c) => s + c.due, 0);
        const activeReceiptsCount = itemReceipts.filter(r => !r.is_cancelled).length;
        return { collected, due, activeReceiptsCount };
    }, [itemCategorySummaries, itemReceipts]);

    // Student Quick Receipt History Modal
    const handleOpenHistory = async (student: { student_id: string; full_name: string; className: string }, itemType?: string) => {
        setSelectedStudentForHistory({ ...student, itemType });
        setLoadingHistory(true);
        try {
            let query = supabase
                .from('fee_receipts')
                .select('*')
                .eq('student_id', student.student_id)
                .or('is_cancelled.is.null,is_cancelled.eq.false')
                .order('receipt_date', { ascending: false });

            if (itemType) {
                query = query.eq('receipt_type', 'item').eq('item_type', itemType);
            } else {
                query = query.or('receipt_type.eq.academic,receipt_type.is.null');
            }

            const { data, error } = await query;
            if (error) throw error;
            setPaymentHistory((data || []) as FeeReceiptRecord[]);
        } catch (e: any) {
            console.error('Error fetching receipts history:', e);
            showToast('error', 'Failed to load student receipts.');
        } finally {
            setLoadingHistory(false);
        }
    };

    // In-App Reminder Setup / Deactivate
    const handleOpenAlertSetup = (student: StudentFeeDetail) => {
        setSelectedStudentForAlert(student);
        setAlertFrequency((student.alert_frequency as any) || 'once');
    };

    const handleSubmitAlertSetup = async () => {
        if (!selectedStudentForAlert || !currentYearId) return;
        setSubmittingAlert(true);
        try {
            const { data: existing, error: findErr } = await supabase
                .from('student_fees')
                .select('id')
                .eq('student_id', selectedStudentForAlert.student_id)
                .eq('academic_year_id', currentYearId)
                .maybeSingle();

            if (findErr) throw findErr;
            if (!existing) {
                throw new Error('No academic fee structure configured for this student yet.');
            }

            const { error } = await supabase
                .from('student_fees')
                .update({
                    alert_active: true,
                    alert_frequency: alertFrequency,
                    updated_at: new Date().toISOString()
                })
                .eq('id', existing.id);

            if (error) throw error;

            showToast('success', `In-app reminder enabled (${alertFrequency}) for ${selectedStudentForAlert.full_name}.`);
            setSelectedStudentForAlert(null);
            await fetchAllReportsData(true);
        } catch (e: any) {
            showToast('error', e.message || 'Failed to configure reminder.');
        } finally {
            setSubmittingAlert(false);
        }
    };

    const promptDeactivateAlert = (student: StudentFeeDetail) => {
        setConfirmModal({
            isOpen: true,
            title: 'Disable App Reminder',
            message: `Stop showing fee due alerts on the parent app for ${student.full_name}?`,
            confirmLabel: 'Stop Alert',
            tone: 'warning',
            onConfirm: async () => {
                const { error } = await supabase
                    .from('student_fees')
                    .update({
                        alert_active: false,
                        updated_at: new Date().toISOString()
                    })
                    .eq('student_id', student.student_id)
                    .eq('academic_year_id', currentYearId);

                if (error) throw error;
                showToast('success', `In-app reminder disabled for ${student.full_name}.`);
                await fetchAllReportsData(true);
            }
        });
    };

    // Receipt Edit / Cancel / Restore / Delete Actions
    const openEditReceiptModal = (rec: FeeReceiptRecord) => {
        setEditingReceipt(rec);
        setEditDate(rec.receipt_date ? rec.receipt_date.split('T')[0] : new Date().toISOString().split('T')[0]);
        setEditMode(rec.payment_mode || 'Cash');
        setEditAmountPaid(rec.amount_paid || 0);
        setEditTotalAmount(rec.total_amount || 0);
        setEditItemType((rec.item_type as AncillaryKey) || 'uniform');

        const initialHeads: Record<string, number> = {};
        ACADEMIC_HEAD_FIELDS.forEach(f => {
            initialHeads[f.key as string] = Number(rec[f.key]) || 0;
        });
        setEditHeads(initialHeads);
    };

    const handleHeadAmountChange = (key: string, val: string) => {
        const numeric = Math.max(0, Number(val) || 0);
        const updated = { ...editHeads, [key]: numeric };
        setEditHeads(updated);
        const newSum = ACADEMIC_HEAD_FIELDS.reduce((s, f) => s + (updated[f.key as string] || 0), 0);
        if (newSum > 0) {
            setEditTotalAmount(newSum);
        }
    };

    const handleSaveReceiptEdit = async () => {
        if (!editingReceipt) return;
        if (editAmountPaid <= 0) {
            showToast('error', 'Amount Paid must be greater than ₹0.');
            return;
        }

        setSavingReceiptEdit(true);
        try {
            const isItem = editingReceipt.receipt_type === 'item';
            const computedTotal = isItem
                ? Math.max(editTotalAmount, editAmountPaid)
                : Math.max(
                      ACADEMIC_HEAD_FIELDS.reduce((s, f) => s + (editHeads[f.key as string] || 0), 0) || editTotalAmount,
                      editAmountPaid
                  );

            const payload: Record<string, any> = {
                receipt_date: editDate,
                payment_mode: editMode,
                total_amount: computedTotal,
                amount_paid: editAmountPaid,
                amount_pending: Math.max(0, computedTotal - editAmountPaid),
                payment_status: editAmountPaid >= computedTotal ? 'Paid' : 'Partial'
            };

            if (isItem) {
                payload.item_type = editItemType;
            } else {
                ACADEMIC_HEAD_FIELDS.forEach(f => {
                    payload[f.key as string] = editHeads[f.key as string] || 0;
                });
            }

            const { error } = await supabase
                .from('fee_receipts')
                .update(payload)
                .eq('id', editingReceipt.id);

            if (error) throw error;

            invalidateWebCache('dashboard_overview', 'billing_metrics', `fee_reports_${currentYearId}`);
            showToast('success', `Receipt #${isItem ? (editingReceipt.item_receipt_number ?? editingReceipt.receipt_number) : editingReceipt.receipt_number} updated & student ledger synced.`);
            setEditingReceipt(null);
            await fetchAllReportsData(true);
        } catch (e: any) {
            showToast('error', e.message || 'Failed to update receipt.');
        } finally {
            setSavingReceiptEdit(false);
        }
    };

    const promptToggleCancelReceipt = (rec: FeeReceiptRecord) => {
        const seqNo = rec.receipt_type === 'item' ? (rec.item_receipt_number ?? rec.receipt_number) : rec.receipt_number;
        const willCancel = !rec.is_cancelled;
        setConfirmModal({
            isOpen: true,
            title: willCancel ? `Cancel Receipt #${seqNo}?` : `Restore Receipt #${seqNo}?`,
            message: willCancel
                ? `This will void Receipt #${seqNo} (${rec.student_name}) while preserving the receipt number in history. The student's paid & due balance will update automatically.`
                : `This will re-activate Receipt #${seqNo} (${rec.student_name}) and credit ₹${rec.amount_paid.toLocaleString('en-IN')} back to their paid balance.`,
            confirmLabel: willCancel ? 'Void Receipt' : 'Restore Receipt',
            tone: willCancel ? 'warning' : 'success',
            onConfirm: async () => {
                const { error } = await supabase
                    .from('fee_receipts')
                    .update({ is_cancelled: willCancel })
                    .eq('id', rec.id);

                if (error) throw error;
                invalidateWebCache('dashboard_overview', 'billing_metrics', `fee_reports_${currentYearId}`);
                showToast('success', willCancel ? `Receipt #${seqNo} marked as Cancelled.` : `Receipt #${seqNo} restored as Active.`);
                await fetchAllReportsData(true);
            }
        });
    };

    const promptDeleteReceipt = (rec: FeeReceiptRecord) => {
        const seqNo = rec.receipt_type === 'item' ? (rec.item_receipt_number ?? rec.receipt_number) : rec.receipt_number;
        setConfirmModal({
            isOpen: true,
            title: `Permanently Delete Receipt #${seqNo}?`,
            message: `Deleting Receipt #${seqNo} for ${rec.student_name} (₹${rec.amount_paid.toLocaleString('en-IN')}) cannot be undone. Use Cancel if you want to preserve the receipt number.`,
            confirmLabel: 'Delete Permanently',
            tone: 'danger',
            onConfirm: async () => {
                const { error } = await supabase
                    .from('fee_receipts')
                    .delete()
                    .eq('id', rec.id);

                if (error) throw error;
                invalidateWebCache('dashboard_overview', 'billing_metrics', `fee_reports_${currentYearId}`);
                showToast('success', `Receipt #${seqNo} deleted and student balances recalculated.`);
                await fetchAllReportsData(true);
            }
        });
    };

    const executeConfirmModal = async () => {
        if (!confirmModal) return;
        setProcessingConfirm(true);
        try {
            await confirmModal.onConfirm();
            setConfirmModal(null);
        } catch (e: any) {
            showToast('error', e.message || 'Operation failed.');
        } finally {
            setProcessingConfirm(false);
        }
    };

    // CSV Export
    const exportToCSV = () => {
        const csvEscape = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        let headers: string[] = [];
        let rows: string[] = [];
        let filename = 'Fee_Report';

        if (activeTab === 'academic_ledger') {
            headers = ['Student Name', 'Parent Name', 'Class', 'Reg Number', 'Total Fee', 'Paid Amount', 'Pending Dues', 'Last Payment'];
            rows = filteredAcademicStudents.map(s => [
                csvEscape(s.full_name),
                csvEscape(s.parent_name || 'N/A'),
                csvEscape(s.className),
                csvEscape(s.registration_number),
                s.total_amount,
                s.paid_amount,
                s.pending_amount,
                csvEscape(s.last_payment_date || 'Never')
            ].join(','));
            filename = 'Academic_Fee_Ledger';
        } else if (activeTab === 'academic_receipts') {
            headers = ['Sl No', 'Receipt No', 'Date', 'Student Name', 'Reg Number', 'Class', 'Total Fee', 'Amount Paid', 'Mode', 'Status'];
            rows = filteredAcademicReceipts.map((r, i) => [
                i + 1,
                `#${r.receipt_number}`,
                csvEscape(r.receipt_date),
                csvEscape(r.student_name),
                csvEscape(r.registration_number),
                csvEscape(r.className),
                r.total_amount,
                r.amount_paid,
                csvEscape(r.payment_mode),
                r.is_cancelled ? 'Cancelled' : (r.amount_paid >= r.total_amount ? 'Paid' : 'Partial')
            ].join(','));
            filename = 'Academic_Receipts_History';
        } else if (itemsSubTab === 'ledger') {
            headers = ['Student Name', 'Parent Name', 'Reg No', 'Class', 'Item Particular', 'Assigned Fee', 'Paid So Far', 'Due', 'Status', 'Last Updated'];
            rows = filteredItemStudents.map(item => [
                csvEscape(item.full_name),
                csvEscape(item.parent_name || 'N/A'),
                csvEscape(item.registration_number),
                csvEscape(item.className),
                csvEscape(item.item_label),
                item.amount_total,
                item.amount_paid,
                item.amount_pending,
                item.amount_pending === 0 && item.amount_total > 0 ? 'Paid' : item.amount_paid > 0 ? 'Partial' : 'Pending',
                csvEscape(item.last_payment_date || item.updated_at || '')
            ].join(','));
            filename = 'Ancillary_Items_Ledger';
        } else {
            headers = ['Sl No', 'Receipt No', 'Date', 'Student Name', 'Reg Number', 'Class', 'Item', 'Total Fee', 'Amount Paid', 'Mode', 'Status'];
            rows = filteredItemReceipts.map((r, i) => {
                const itemLabel = ANCILLARY_ITEMS.find(m => m.key === r.item_type)?.label || r.item_type || 'Item';
                return [
                    i + 1,
                    `#${r.item_receipt_number ?? r.receipt_number}`,
                    csvEscape(r.receipt_date),
                    csvEscape(r.student_name),
                    csvEscape(r.registration_number),
                    csvEscape(r.className),
                    csvEscape(itemLabel),
                    r.total_amount,
                    r.amount_paid,
                    csvEscape(r.payment_mode),
                    r.is_cancelled ? 'Cancelled' : (r.amount_paid >= r.total_amount ? 'Paid' : 'Partial')
                ].join(',');
            });
            filename = 'Ancillary_Receipts_History';
        }

        const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
        const link = document.createElement('a');
        link.setAttribute('href', encodeURI(csvContent));
        link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('success', `${filename.replace(/_/g, ' ')} exported to CSV.`);
    };

    const renderReceiptsTable = (list: FeeReceiptRecord[], isItemMode: boolean) => {
        if (list.length === 0) {
            return (
                <div className="table-empty-state">
                    <Receipt size={44} />
                    <h3>No receipts match your filters</h3>
                    <p>Try clearing the search query or changing the status filter.</p>
                </div>
            );
        }

        return (
            <table className="reports-data-table receipts-history-table">
                <thead>
                    <tr>
                        <th>Sl. No.</th>
                        <th>Receipt No</th>
                        <th>Date</th>
                        <th>Student Details</th>
                        <th>Class</th>
                        {isItemMode && <th>Item Particular</th>}
                        <th className="num-col">Total Fee</th>
                        <th className="num-col">Amount Paid</th>
                        <th>Mode</th>
                        <th>Status</th>
                        <th className="no-print">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    {list.map((rec, idx) => {
                        const displaySeq = isItemMode ? (rec.item_receipt_number ?? rec.receipt_number) : rec.receipt_number;
                        const isCancelled = Boolean(rec.is_cancelled);
                        const isPaid = !isCancelled && rec.amount_paid >= rec.total_amount && rec.total_amount > 0;
                        const itemMeta = isItemMode ? ANCILLARY_ITEMS.find(m => m.key === rec.item_type) : null;

                        return (
                            <tr key={rec.id} className={`student-report-row ${isCancelled ? 'row-cancelled' : ''}`}>
                                <td className="sl-no-cell">{idx + 1}</td>
                                <td>
                                    <span className={`receipt-no-pill ${isItemMode ? 'emerald' : 'blue'} ${isCancelled ? 'cancelled' : ''}`}>
                                        #{displaySeq}
                                    </span>
                                </td>
                                <td className="date-cell">{formatDateShort(rec.receipt_date)}</td>
                                <td>
                                    <div className="student-name-wrap">
                                        <span className="student-name">{rec.student_name}</span>
                                        <span className="parent-sub-name">Reg: {rec.registration_number}</span>
                                    </div>
                                </td>
                                <td><span className="class-pill-mini">{rec.className}</span></td>
                                {isItemMode && (
                                    <td>
                                        <span className="item-particular-pill">
                                            <span>{itemMeta?.icon || '📦'}</span>
                                            <span>{itemMeta?.label || rec.item_type}</span>
                                        </span>
                                    </td>
                                )}
                                <td className="num-col">₹{rec.total_amount.toLocaleString('en-IN')}</td>
                                <td className={`num-col ${isCancelled ? 'amt-cancelled' : 'amt-paid-emerald'}`}>
                                    ₹{rec.amount_paid.toLocaleString('en-IN')}
                                </td>
                                <td><span className="mode-pill">{rec.payment_mode || 'Cash'}</span></td>
                                <td>
                                    {isCancelled ? (
                                        <span className="status-pill cancelled"><Ban size={12} /> Cancelled</span>
                                    ) : isPaid ? (
                                        <span className="status-pill paid"><CheckCircle2 size={12} /> Paid</span>
                                    ) : (
                                        <span className="status-pill partial">Partial</span>
                                    )}
                                </td>
                                <td className="no-print">
                                    <div className="receipt-row-actions">
                                        <button
                                            type="button"
                                            className="row-action-btn view"
                                            onClick={() => setSelectedReceiptIdForModal(rec.id)}
                                            title="View & Print Receipt"
                                        >
                                            <Eye size={13} /> View & Print
                                        </button>
                                        <button
                                            type="button"
                                            className="row-action-btn edit"
                                            onClick={() => openEditReceiptModal(rec)}
                                            title="Edit Receipt"
                                        >
                                            <Pencil size={13} /> Edit
                                        </button>
                                        <button
                                            type="button"
                                            className={`row-action-btn ${isCancelled ? 'restore' : 'cancel'}`}
                                            onClick={() => promptToggleCancelReceipt(rec)}
                                            title={isCancelled ? 'Restore Cancelled Receipt' : 'Cancel Receipt (Preserve Number)'}
                                        >
                                            {isCancelled ? <><RotateCcw size={13} /> Restore</> : <><Ban size={13} /> Cancel</>}
                                        </button>
                                        <button
                                            type="button"
                                            className="row-action-btn delete"
                                            onClick={() => promptDeleteReceipt(rec)}
                                            title="Delete Receipt"
                                        >
                                            <Trash2 size={13} /> Delete
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        );
    };

    return (
        <div className="fee-reports-page">
            {/* Apple Toast Notification */}
            {toast && (
                <div className={`apple-toast-banner no-print ${toast.type}`} role="status">
                    {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                    <span>{toast.message}</span>
                    <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
                        <X size={15} />
                    </button>
                </div>
            )}

            <div className="no-print">
                {/* Header */}
                <div className="page-header">
                    <button type="button" className="back-btn" onClick={() => navigate('/billing')}>
                        <ChevronLeft size={18} />
                        Back to Billing
                    </button>
                    <div className="header-titles">
                        <h1>School Fee Reports &amp; Receipts</h1>
                        <p>Track student balances, search receipt records, handle cancellations, and manage parent reminders</p>
                    </div>
                </div>

                {/* Primary 3-Tab Switcher */}
                <div className="reports-primary-tabs" role="tablist" aria-label="Fee Report Sections">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'academic_ledger'}
                        className={`primary-tab-btn ${activeTab === 'academic_ledger' ? 'active-blue' : ''}`}
                        onClick={() => setActiveTab('academic_ledger')}
                    >
                        <Users size={16} />
                        <span>Academic Fee Ledger</span>
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'academic_receipts'}
                        className={`primary-tab-btn ${activeTab === 'academic_receipts' ? 'active-blue' : ''}`}
                        onClick={() => setActiveTab('academic_receipts')}
                    >
                        <Receipt size={16} />
                        <span>Academic Receipts History ({academicReceipts.length})</span>
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'items_report'}
                        className={`primary-tab-btn ${activeTab === 'items_report' ? 'active-emerald' : ''}`}
                        onClick={() => setActiveTab('items_report')}
                    >
                        <Package size={16} className="items-tab-icon" />
                        <span>Ancillary Items Report (5 Items)</span>
                    </button>
                </div>

                {/* ========================================================= */}
                {/* TAB 1: ACADEMIC FEE LEDGER                                */}
                {/* ========================================================= */}
                {activeTab === 'academic_ledger' && (
                    <>
                        <div className="reports-stats-grid">
                            <div className="report-stat-card total-collected">
                                <div className="stat-card-icon">
                                    <TrendingUp size={24} />
                                </div>
                                <div className="stat-card-info">
                                    <h3>₹{academicLedgerMetrics.collected.toLocaleString('en-IN')}</h3>
                                    <p>Total Fees Collected</p>
                                </div>
                            </div>

                            <div className="report-stat-card total-pending">
                                <div className="stat-card-icon">
                                    <AlertCircle size={24} />
                                </div>
                                <div className="stat-card-info">
                                    <h3>₹{academicLedgerMetrics.due.toLocaleString('en-IN')}</h3>
                                    <p>Total Balance Dues</p>
                                </div>
                            </div>

                            <div className="report-stat-card status-radial">
                                <div className="radial-legend">
                                    <div className="legend-item">
                                        <span className="dot dot-paid" />
                                        <span>Paid:</span>
                                        <strong>{academicLedgerMetrics.paidCount}</strong>
                                    </div>
                                    <div className="legend-item">
                                        <span className="dot dot-pending" />
                                        <span>Pending:</span>
                                        <strong>{academicLedgerMetrics.pendingCount}</strong>
                                    </div>
                                    <div className="legend-item">
                                        <span className="dot dot-unpaid" />
                                        <span>Unpaid:</span>
                                        <strong>{academicLedgerMetrics.unpaidCount}</strong>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="reports-filter-bar">
                            <div className="search-box">
                                <Search size={17} />
                                <input
                                    type="text"
                                    placeholder="Search student or registration ID..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>

                            <div className="filter-dropdowns">
                                <div className="filter-group">
                                    <label>Class</label>
                                    <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)}>
                                        <option value="all">All Classes</option>
                                        {classes.map(c => (
                                            <option key={c.id} value={c.id}>
                                                {c.class_name}{c.section ? ` - ${c.section}` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="filter-group">
                                    <label>Status</label>
                                    <select value={ledgerStatusFilter} onChange={(e: any) => setLedgerStatusFilter(e.target.value)}>
                                        <option value="all">All Statuses</option>
                                        <option value="paid">Fully Paid</option>
                                        <option value="pending">Partially Paid</option>
                                        <option value="unpaid">Not Paid Anything</option>
                                    </select>
                                </div>

                                <div className="filter-checkbox-wrap">
                                    <label className="checkbox-label">
                                        <input
                                            type="checkbox"
                                            checked={showOnlyRecentPaid}
                                            onChange={(e) => setShowOnlyRecentPaid(e.target.checked)}
                                        />
                                        <span>Show Recently Paid Only (≤ 3 Days)</span>
                                    </label>
                                </div>
                            </div>

                            <div className="action-buttons">
                                <button
                                    type="button"
                                    className={`refresh-btn ${refreshing ? 'spinning' : ''}`}
                                    onClick={() => fetchAllReportsData(true)}
                                    title="Refresh fee data"
                                >
                                    <RefreshCw size={17} />
                                </button>
                                <button type="button" className="export-btn" onClick={exportToCSV}>
                                    <FileSpreadsheet size={17} />
                                    <span>Export</span>
                                </button>
                            </div>
                        </div>

                        <div className="reports-table-container">
                            {loading ? (
                                <div className="table-loading-state">
                                    <RefreshCw size={24} className="spin-icon" />
                                    <p>Loading Academic Fee Ledger...</p>
                                </div>
                            ) : filteredAcademicStudents.length === 0 ? (
                                <div className="table-empty-state">
                                    <AlertCircle size={44} />
                                    <h3>No matching students found</h3>
                                    <p>Try loosening your search query or filters.</p>
                                </div>
                            ) : (
                                <table className="reports-data-table">
                                    <thead>
                                        <tr>
                                            <th>Student</th>
                                            <th>Class</th>
                                            <th>Reg Number</th>
                                            <th className="num-col">Total Fee</th>
                                            <th className="num-col">Paid Amount</th>
                                            <th className="num-col">Pending Dues</th>
                                            <th>Last Payment</th>
                                            <th className="no-print">Quick Call / WhatsApp</th>
                                            <th className="no-print">App Reminder</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredAcademicStudents.map(s => (
                                            <tr key={s.student_id} className="student-report-row">
                                                <td className="student-profile-cell">
                                                    <div
                                                        className="student-avatar-wrap"
                                                        data-lightbox-photo={s.photo_url || ''}
                                                        data-lightbox-title={s.full_name}
                                                        data-lightbox-subtitle={`${s.registration_number} • ${s.className}`}
                                                        data-lightbox-badge={s.parent_name ? `Parent: ${s.parent_name}` : ''}
                                                        title="Click to view photo"
                                                    >
                                                        {s.photo_url ? (
                                                            <CachedImage src={s.photo_url} alt={s.full_name} className="student-avatar-img" />
                                                        ) : (
                                                            <div className="student-avatar-fallback">
                                                                {s.full_name.charAt(0).toUpperCase()}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="student-name-wrap">
                                                        <span className="student-name">{s.full_name}</span>
                                                        <span className="parent-sub-name">
                                                            {s.parent_name ? `S/o or D/o: ${s.parent_name}` : 'Parent N/A'}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td><span className="class-pill-mini">{s.className}</span></td>
                                                <td><span className="reg-id-label">{s.registration_number}</span></td>
                                                <td className="num-col">₹{s.total_amount.toLocaleString('en-IN')}</td>
                                                <td className="num-col paid-amount-col">
                                                    {s.paid_amount > 0 ? (
                                                        <button
                                                            type="button"
                                                            className="inline-receipt-modal-btn"
                                                            onClick={() => handleOpenHistory(s)}
                                                            title="Click to view receipts"
                                                        >
                                                            ₹{s.paid_amount.toLocaleString('en-IN')}
                                                        </button>
                                                    ) : (
                                                        <span>₹0</span>
                                                    )}
                                                </td>
                                                <td className="num-col">
                                                    {s.pending_amount > 0 ? (
                                                        <span className="pending-badge">₹{s.pending_amount.toLocaleString('en-IN')}</span>
                                                    ) : s.total_amount > 0 ? (
                                                        <span className="paid-badge"><CheckCircle2 size={12} /> Paid</span>
                                                    ) : (
                                                        <span className="no-struct-badge">Not Set</span>
                                                    )}
                                                </td>
                                                <td>
                                                    {s.last_payment_date ? (
                                                        <div className="payment-date-wrap">
                                                            <span className="date-text">{formatDateShort(s.last_payment_date)}</span>
                                                            {isRecentlyPaid(s.last_payment_date) && <span className="recent-badge">Recent</span>}
                                                        </div>
                                                    ) : (
                                                        <span className="no-payment">Never</span>
                                                    )}
                                                </td>
                                                <td className="no-print">
                                                    <div className="quick-actions-cell">
                                                        {s.parent_phone ? (
                                                            <>
                                                                <a href={`tel:${s.parent_phone}`} className="quick-pill-btn call" title="Call Parent">
                                                                    <Phone size={13} /> Call
                                                                </a>
                                                                {s.pending_amount > 0 && (
                                                                    <a
                                                                        href={getWhatsAppLink(s.full_name, s.registration_number, s.pending_amount, s.parent_phone)}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="quick-pill-btn whatsapp"
                                                                        title="Send WhatsApp Due Reminder"
                                                                    >
                                                                        <MessageSquare size={13} /> WhatsApp
                                                                    </a>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <span className="no-phone">No Phone</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="no-print">
                                                    {s.pending_amount > 0 ? (
                                                        s.alert_active ? (
                                                            <div className="alert-active-pill-group">
                                                                <span className="alert-freq-pill">🔔 {s.alert_frequency.toUpperCase()}</span>
                                                                <button
                                                                    type="button"
                                                                    className="alert-stop-x-btn"
                                                                    onClick={() => promptDeactivateAlert(s)}
                                                                    title="Stop App Reminder"
                                                                >
                                                                    <X size={12} />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="send-alert-btn"
                                                                onClick={() => handleOpenAlertSetup(s)}
                                                            >
                                                                Send Alert
                                                            </button>
                                                        )
                                                    ) : (
                                                        <span className="muted-dash">—</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </>
                )}

                {/* ========================================================= */}
                {/* TAB 2: ACADEMIC RECEIPTS HISTORY                          */}
                {/* ========================================================= */}
                {activeTab === 'academic_receipts' && (
                    <>
                        <div className="reports-stats-grid">
                            <div className="report-stat-card total-collected">
                                <div className="stat-card-icon">
                                    <Receipt size={24} />
                                </div>
                                <div className="stat-card-info">
                                    <h3>₹{academicReceiptMetrics.revenue.toLocaleString('en-IN')}</h3>
                                    <p>Total Revenue from Receipts</p>
                                </div>
                            </div>

                            <div className="report-stat-card active-receipts-card">
                                <div className="stat-card-icon blue-icon">
                                    <CheckCircle2 size={24} />
                                </div>
                                <div className="stat-card-info">
                                    <h3>{academicReceiptMetrics.activeCount} Active</h3>
                                    <p>Total Receipts Issued: {academicReceiptMetrics.totalCount}</p>
                                </div>
                            </div>

                            <div className="report-stat-card cancelled-receipts-card">
                                <div className="stat-card-icon red-icon">
                                    <Ban size={24} />
                                </div>
                                <div className="stat-card-info">
                                    <h3 className="text-red">{academicReceiptMetrics.cancelledCount} Cancelled</h3>
                                    <p>Voided (Numbers Preserved)</p>
                                </div>
                            </div>
                        </div>

                        <div className="reports-filter-bar">
                            <div className="search-box">
                                <Search size={17} />
                                <input
                                    type="text"
                                    placeholder="Search receipt # (e.g. 3509), student name, or reg ID..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>

                            <div className="filter-dropdowns">
                                <div className="filter-group">
                                    <label>Class</label>
                                    <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)}>
                                        <option value="all">All Classes</option>
                                        {classes.map(c => (
                                            <option key={c.id} value={c.id}>
                                                {c.class_name}{c.section ? ` - ${c.section}` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="filter-group">
                                    <label>Status</label>
                                    <select value={receiptStatusFilter} onChange={(e: any) => setReceiptStatusFilter(e.target.value)}>
                                        <option value="all">All Receipts</option>
                                        <option value="active">Active Only</option>
                                        <option value="cancelled">Cancelled / Voided</option>
                                    </select>
                                </div>
                            </div>

                            <div className="action-buttons">
                                <button
                                    type="button"
                                    className={`refresh-btn ${refreshing ? 'spinning' : ''}`}
                                    onClick={() => fetchAllReportsData(true)}
                                    title="Refresh receipts"
                                >
                                    <RefreshCw size={17} />
                                </button>
                                <button type="button" className="export-btn" onClick={exportToCSV}>
                                    <FileSpreadsheet size={17} />
                                    <span>Export CSV</span>
                                </button>
                            </div>
                        </div>

                        <div className="reports-table-container">
                            {loading ? (
                                <div className="table-loading-state">
                                    <RefreshCw size={24} className="spin-icon" />
                                    <p>Loading Academic Receipts History...</p>
                                </div>
                            ) : (
                                renderReceiptsTable(filteredAcademicReceipts, false)
                            )}
                        </div>
                    </>
                )}

                {/* ========================================================= */}
                {/* TAB 3: ANCILLARY ITEMS REPORT (5 ITEMS)                   */}
                {/* ========================================================= */}
                {activeTab === 'items_report' && (
                    <>
                        {/* Top 6 Summary Cards (5 GKVS Items + Total Ancillary Revenue) */}
                        <div className="ancillary-summary-strip">
                            {itemCategorySummaries.map(card => {
                                const isSelected = selectedItemFilter === card.key;
                                return (
                                    <button
                                        key={card.key}
                                        type="button"
                                        className={`ancillary-item-card ${isSelected ? 'selected' : ''}`}
                                        style={{
                                            '--card-accent': card.accentColor,
                                            '--card-tint': card.bgTint
                                        } as React.CSSProperties}
                                        onClick={() => setSelectedItemFilter(isSelected ? 'all' : card.key)}
                                        title={`Click to filter by ${card.label}`}
                                    >
                                        <div className="item-card-top">
                                            <div className="item-card-icon-wrap">
                                                <span>{card.icon}</span>
                                            </div>
                                            <div className="item-card-headline">
                                                <div className="item-collected-amt">₹{card.collected.toLocaleString('en-IN')}</div>
                                                <span className="item-pct-badge">{card.pctPaid}% Paid</span>
                                            </div>
                                        </div>
                                        <div className="item-card-title">{card.shortLabel}</div>
                                        <div className="item-card-footer">
                                            <span className="item-due-text">Due: ₹{card.due.toLocaleString('en-IN')}</span>
                                            <span className="item-total-text">Total: ₹{card.total.toLocaleString('en-IN')}</span>
                                        </div>
                                    </button>
                                );
                            })}

                            {/* Card 6: Total Ancillary Revenue */}
                            <div className="ancillary-total-card">
                                <div className="item-card-top">
                                    <div className="item-card-icon-wrap emerald-wrap">
                                        <Package size={18} />
                                    </div>
                                    <div className="item-card-headline">
                                        <div className="item-collected-amt emerald">₹{totalAncillarySummary.collected.toLocaleString('en-IN')}</div>
                                        <span className="receipts-count-pill">
                                            {totalAncillarySummary.activeReceiptsCount} Receipts
                                        </span>
                                    </div>
                                </div>
                                <div className="item-card-title emerald-title">TOTAL ANCILLARY REVENUE</div>
                                <div className="item-card-footer">
                                    <span className="item-due-text">Total Due: ₹{totalAncillarySummary.due.toLocaleString('en-IN')}</span>
                                </div>
                            </div>
                        </div>

                        {/* Combined Sub-Tab Switcher + Filter Toolbar */}
                        <div className="items-toolbar-card">
                            <div className="items-subtab-switcher">
                                <button
                                    type="button"
                                    className={`items-subtab-btn ${itemsSubTab === 'ledger' ? 'active' : ''}`}
                                    onClick={() => setItemsSubTab('ledger')}
                                >
                                    Student Items Ledger ({filteredItemStudents.length})
                                </button>
                                <button
                                    type="button"
                                    className={`items-subtab-btn ${itemsSubTab === 'receipts' ? 'active' : ''}`}
                                    onClick={() => setItemsSubTab('receipts')}
                                >
                                    Ancillary Receipts History ({itemReceipts.length})
                                </button>
                            </div>

                            <div className="items-inline-filters">
                                <select
                                    className="compact-select"
                                    value={selectedClassId}
                                    onChange={(e) => setSelectedClassId(e.target.value)}
                                    aria-label="Filter by Class"
                                >
                                    <option value="all">All Classes</option>
                                    {classes.map(c => (
                                        <option key={c.id} value={c.id}>
                                            {c.class_name}{c.section ? ` - ${c.section}` : ''}
                                        </option>
                                    ))}
                                </select>

                                <select
                                    className="compact-select"
                                    value={selectedItemFilter}
                                    onChange={(e) => setSelectedItemFilter(e.target.value as any)}
                                    aria-label="Filter by Item"
                                >
                                    <option value="all">All 5 Items</option>
                                    {ANCILLARY_ITEMS.map(item => (
                                        <option key={item.key} value={item.key}>
                                            {item.icon} {item.label}
                                        </option>
                                    ))}
                                </select>

                                {itemsSubTab === 'ledger' ? (
                                    <select
                                        className="compact-select"
                                        value={ledgerStatusFilter}
                                        onChange={(e: any) => setLedgerStatusFilter(e.target.value)}
                                        aria-label="Filter by Payment Status"
                                    >
                                        <option value="all">All Statuses</option>
                                        <option value="paid">Fully Paid</option>
                                        <option value="pending">Partially Paid</option>
                                        <option value="unpaid">Unpaid</option>
                                    </select>
                                ) : (
                                    <select
                                        className="compact-select"
                                        value={receiptStatusFilter}
                                        onChange={(e: any) => setReceiptStatusFilter(e.target.value)}
                                        aria-label="Filter by Receipt Status"
                                    >
                                        <option value="all">All Receipts</option>
                                        <option value="active">Active Only</option>
                                        <option value="cancelled">Cancelled Only</option>
                                    </select>
                                )}

                                <div className="compact-search-box">
                                    <Search size={15} />
                                    <input
                                        type="text"
                                        placeholder="Search student, reg no..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                    />
                                </div>

                                <button
                                    type="button"
                                    className={`refresh-btn ${refreshing ? 'spinning' : ''}`}
                                    onClick={() => fetchAllReportsData(true)}
                                    title="Refresh items data"
                                >
                                    <RefreshCw size={16} />
                                </button>

                                <button type="button" className="export-btn emerald" onClick={exportToCSV}>
                                    <FileSpreadsheet size={16} />
                                    <span>Export CSV</span>
                                </button>
                            </div>
                        </div>

                        {/* Items Table Area */}
                        <div className="reports-table-container">
                            {loading ? (
                                <div className="table-loading-state">
                                    <RefreshCw size={24} className="spin-icon" />
                                    <p>Loading Ancillary Items Data...</p>
                                </div>
                            ) : itemsSubTab === 'receipts' ? (
                                renderReceiptsTable(filteredItemReceipts, true)
                            ) : filteredItemStudents.length === 0 ? (
                                <div className="table-empty-state">
                                    <Package size={44} />
                                    <h3>No item fee records found</h3>
                                    <p>Try clearing filters or configure item fees in Set Fees.</p>
                                </div>
                            ) : (
                                <table className="reports-data-table">
                                    <thead>
                                        <tr>
                                            <th>Student Name</th>
                                            <th>Reg No</th>
                                            <th>Class</th>
                                            <th>Item Particular</th>
                                            <th className="num-col">Assigned Fee (₹)</th>
                                            <th className="num-col">Paid So Far (₹)</th>
                                            <th className="num-col">Due (₹)</th>
                                            <th>Status</th>
                                            <th>Last Updated</th>
                                            <th className="no-print">Reminder</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredItemStudents.map((item, idx) => {
                                            const itemMeta = ANCILLARY_ITEMS.find(m => m.key === item.item_type);
                                            const isPaid = item.amount_total > 0 && item.amount_pending === 0;
                                            const isPartial = item.amount_paid > 0 && item.amount_pending > 0;

                                            return (
                                                <tr key={`${item.student_id}_${item.item_type}_${idx}`} className="student-report-row">
                                                    <td>
                                                        <div className="student-name-wrap">
                                                            <span className="student-name">{item.full_name}</span>
                                                            <span className="parent-sub-name">
                                                                {item.parent_name ? `S/o or D/o: ${item.parent_name}` : 'Parent N/A'}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td><span className="reg-id-label">{item.registration_number}</span></td>
                                                    <td><span className="class-pill-mini">{item.className}</span></td>
                                                    <td>
                                                        <span className="item-particular-pill">
                                                            <span>{itemMeta?.icon || '📦'}</span>
                                                            <span>{item.item_label}</span>
                                                        </span>
                                                    </td>
                                                    <td className="num-col">₹{item.amount_total.toLocaleString('en-IN')}</td>
                                                    <td className="num-col paid-amount-col">
                                                        {item.amount_paid > 0 ? (
                                                            <button
                                                                type="button"
                                                                className="inline-receipt-modal-btn"
                                                                onClick={() => handleOpenHistory(item, item.item_type)}
                                                                title="Click to inspect receipts"
                                                            >
                                                                ₹{item.amount_paid.toLocaleString('en-IN')}
                                                            </button>
                                                        ) : (
                                                            <span>₹0</span>
                                                        )}
                                                    </td>
                                                    <td className="num-col">
                                                        {item.amount_pending > 0 ? (
                                                            <span className="due-amount-red">₹{item.amount_pending.toLocaleString('en-IN')}</span>
                                                        ) : (
                                                            <span className="amt-paid-emerald">₹0</span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        {isPaid ? (
                                                            <span className="status-pill paid"><CheckCircle2 size={12} /> Paid</span>
                                                        ) : isPartial ? (
                                                            <span className="status-pill partial">Partial</span>
                                                        ) : item.amount_total > 0 ? (
                                                            <span className="status-pill pending-text">Pending</span>
                                                        ) : (
                                                            <span className="no-struct-badge">Not Set</span>
                                                        )}
                                                    </td>
                                                    <td className="date-cell">
                                                        {formatDateNumeric(item.last_payment_date || item.updated_at)}
                                                    </td>
                                                    <td className="no-print">
                                                        {item.parent_phone && item.amount_pending > 0 ? (
                                                            <a
                                                                href={getWhatsAppLink(item.full_name, item.registration_number, item.amount_pending, item.parent_phone, item.item_label)}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="quick-pill-btn whatsapp"
                                                                title="Send WhatsApp Reminder"
                                                            >
                                                                <MessageSquare size={13} /> WhatsApp
                                                            </a>
                                                        ) : (
                                                            <span className="muted-dash">—</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </>
                )}
            </div>

            {/* ========================================================= */}
            {/* MODALS                                                    */}
            {/* ========================================================= */}

            {/* In-App Reminder Setup Modal */}
            {selectedStudentForAlert && (
                <div className="reports-modal-overlay no-print" onClick={() => setSelectedStudentForAlert(null)}>
                    <div className="apple-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h3>Configure In-App Fee Reminder</h3>
                                <p className="modal-sub">{selectedStudentForAlert.full_name} ({selectedStudentForAlert.className})</p>
                            </div>
                            <button type="button" className="close-modal-btn" onClick={() => setSelectedStudentForAlert(null)}>
                                <X size={19} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="alert-amount-summary">
                                <div className="summary-field">
                                    <span>Total Academic Fee</span>
                                    <strong>₹{selectedStudentForAlert.total_amount.toLocaleString('en-IN')}</strong>
                                </div>
                                <div className="summary-field">
                                    <span>Pending Balance</span>
                                    <strong className="text-red">₹{selectedStudentForAlert.pending_amount.toLocaleString('en-IN')}</strong>
                                </div>
                            </div>

                            <div className="frequency-selector">
                                <label>Reminder Frequency on Parent Mobile App:</label>
                                <div className="frequency-options-grid">
                                    {[
                                        { value: 'once', title: 'Once Only', desc: 'Shows once and clears on dismiss' },
                                        { value: 'daily', title: 'Daily', desc: 'Reminds parent once every day' },
                                        { value: 'weekly', title: 'Weekly', desc: 'Reminds parent once a week' },
                                        { value: 'always', title: 'Every Login', desc: 'Shows whenever app opens' }
                                    ].map(opt => (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            className={`freq-option-card ${alertFrequency === opt.value ? 'selected' : ''}`}
                                            onClick={() => setAlertFrequency(opt.value as any)}
                                        >
                                            <h4>{opt.title}</h4>
                                            <p>{opt.desc}</p>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button type="button" className="cancel-modal-btn" onClick={() => setSelectedStudentForAlert(null)}>
                                Cancel
                            </button>
                            <button type="button" className="confirm-modal-btn blue" onClick={handleSubmitAlertSetup} disabled={submittingAlert}>
                                {submittingAlert ? 'Saving...' : 'Activate Reminder'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick Student Receipt History Modal (Triggered from Paid Amount Click) */}
            {selectedStudentForHistory && (
                <div className="reports-modal-overlay no-print" onClick={() => setSelectedStudentForHistory(null)}>
                    <div className="apple-modal-card wide" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h3>Receipt History</h3>
                                <p className="modal-sub">
                                    {selectedStudentForHistory.full_name} ({selectedStudentForHistory.className})
                                    {selectedStudentForHistory.itemType ? ` • ${ANCILLARY_ITEMS.find(m => m.key === selectedStudentForHistory.itemType)?.label}` : ''}
                                </p>
                            </div>
                            <button type="button" className="close-modal-btn" onClick={() => setSelectedStudentForHistory(null)}>
                                <X size={19} />
                            </button>
                        </div>
                        <div className="modal-body history-modal-body">
                            {loadingHistory ? (
                                <div className="table-loading-state">
                                    <RefreshCw size={22} className="spin-icon" />
                                    <p>Fetching receipts...</p>
                                </div>
                            ) : paymentHistory.length === 0 ? (
                                <div className="table-empty-state">
                                    <Receipt size={36} />
                                    <h3>No active receipts found</h3>
                                </div>
                            ) : (
                                <table className="history-receipts-table">
                                    <thead>
                                        <tr>
                                            <th>Receipt No</th>
                                            <th>Date</th>
                                            <th>Category</th>
                                            <th className="num-col">Paid</th>
                                            <th>Mode</th>
                                            <th>Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paymentHistory.map(rec => (
                                            <tr key={rec.id}>
                                                <td>
                                                    <span className="receipt-no-pill blue">
                                                        #{rec.receipt_type === 'item' ? (rec.item_receipt_number ?? rec.receipt_number) : rec.receipt_number}
                                                    </span>
                                                </td>
                                                <td>{formatDateShort(rec.receipt_date)}</td>
                                                <td>
                                                    <span className="mode-pill">
                                                        {rec.receipt_type === 'item'
                                                            ? (ANCILLARY_ITEMS.find(m => m.key === rec.item_type)?.label || rec.item_type)
                                                            : 'Academic'}
                                                    </span>
                                                </td>
                                                <td className="num-col amt-paid-emerald">₹{Number(rec.amount_paid).toLocaleString('en-IN')}</td>
                                                <td>{rec.payment_mode}</td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="row-action-btn view"
                                                        onClick={() => setSelectedReceiptIdForModal(rec.id)}
                                                    >
                                                        <Eye size={13} /> View & Print
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Receipt Modal */}
            {editingReceipt && (
                <div className="reports-modal-overlay no-print" onClick={() => setEditingReceipt(null)}>
                    <div className="apple-modal-card wide" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h3>
                                    Edit Receipt #{editingReceipt.receipt_type === 'item'
                                        ? (editingReceipt.item_receipt_number ?? editingReceipt.receipt_number)
                                        : editingReceipt.receipt_number}
                                </h3>
                                <p className="modal-sub">
                                    {editingReceipt.student_name} ({editingReceipt.className}) • Automatically recalculates ledger balance
                                </p>
                            </div>
                            <button type="button" className="close-modal-btn" onClick={() => setEditingReceipt(null)}>
                                <X size={19} />
                            </button>
                        </div>

                        <div className="modal-body edit-receipt-body">
                            <div className="edit-top-grid">
                                <div className="edit-field">
                                    <label>Receipt Date</label>
                                    <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
                                </div>
                                <div className="edit-field">
                                    <label>Payment Mode</label>
                                    <select value={editMode} onChange={(e) => setEditMode(e.target.value)}>
                                        <option value="Cash">Cash</option>
                                        <option value="UPI">UPI</option>
                                        <option value="Bank Transfer">Bank Transfer</option>
                                        <option value="Card">Card</option>
                                        <option value="Cheque">Cheque</option>
                                    </select>
                                </div>
                                <div className="edit-field">
                                    <label>Amount Paid (₹)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={editAmountPaid}
                                        onChange={(e) => setEditAmountPaid(Math.max(0, Number(e.target.value) || 0))}
                                    />
                                </div>
                            </div>

                            {editingReceipt.receipt_type === 'item' ? (
                                <div className="edit-top-grid" style={{ marginTop: '14px' }}>
                                    <div className="edit-field">
                                        <label>Item Particular</label>
                                        <select value={editItemType} onChange={(e) => setEditItemType(e.target.value as AncillaryKey)}>
                                            {ANCILLARY_ITEMS.map(opt => (
                                                <option key={opt.key} value={opt.key}>
                                                    {opt.icon} {opt.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="edit-field">
                                        <label>Total Billed Amount (₹)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={editTotalAmount}
                                            onChange={(e) => setEditTotalAmount(Math.max(0, Number(e.target.value) || 0))}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="edit-heads-section">
                                    <label className="edit-heads-title">Academic Fee Heads Breakdown (₹)</label>
                                    <div className="edit-heads-grid">
                                        {ACADEMIC_HEAD_FIELDS.map(f => (
                                            <div key={f.key as string} className="edit-head-row">
                                                <span>{f.label}</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={editHeads[f.key as string] ?? 0}
                                                    onChange={(e) => handleHeadAmountChange(f.key as string, e.target.value)}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="modal-footer">
                            <button type="button" className="cancel-modal-btn" onClick={() => setEditingReceipt(null)}>
                                Cancel
                            </button>
                            <button type="button" className="confirm-modal-btn blue" onClick={handleSaveReceiptEdit} disabled={savingReceiptEdit}>
                                {savingReceiptEdit ? 'Updating...' : 'Save Changes'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Apple Confirmation Modal */}
            {confirmModal && confirmModal.isOpen && (
                <div className="reports-modal-overlay no-print" onClick={() => !processingConfirm && setConfirmModal(null)}>
                    <div className="apple-modal-card compact" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3>{confirmModal.title}</h3>
                            <button type="button" className="close-modal-btn" onClick={() => !processingConfirm && setConfirmModal(null)}>
                                <X size={18} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <p className="modal-lead-text">{confirmModal.message}</p>
                        </div>
                        <div className="modal-footer">
                            <button type="button" className="cancel-modal-btn" onClick={() => setConfirmModal(null)} disabled={processingConfirm}>
                                Keep As Is
                            </button>
                            <button
                                type="button"
                                className={`confirm-modal-btn ${confirmModal.tone}`}
                                onClick={executeConfirmModal}
                                disabled={processingConfirm}
                            >
                                {processingConfirm ? 'Processing...' : confirmModal.confirmLabel}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Receipt View & Print Modal Component */}
            {selectedReceiptIdForModal && (
                <ReceiptViewModal
                    receiptId={selectedReceiptIdForModal}
                    onClose={() => setSelectedReceiptIdForModal(null)}
                />
            )}
        </div>
    );
}
