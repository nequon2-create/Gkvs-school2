import React, { useCallback, useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    SafeAreaView,
    StatusBar,
    Platform,
    Modal,
    Image,
    RefreshControl
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../../config/supabase';
import { useAuthStore } from '../../store/authStore';
import { getCachedData, isCacheFresh, setCachedData } from '../../utils/localDataCache';
import { FeeReceipt } from '../../types';

const ACADEMIC_HEADS: readonly {
    id: number;
    key: keyof FeeReceipt;
    labelKn: string;
    labelEn: string;
}[] = [
    { id: 1, key: 'admission_fee', labelKn: 'ಪ್ರವೇಶ/ಪುನಃ ಪ್ರವೇಶ', labelEn: 'Admn. / Re-Admn. Fee' },
    { id: 2, key: 'tuition_fee', labelKn: 'ಬೋಧನಾ ಶುಲ್ಕ', labelEn: 'Tuition Fee' },
    { id: 3, key: 'betterment_fee', labelKn: 'ಅಭಿವೃದ್ಧಿ ಶುಲ್ಕ', labelEn: 'Betterment Fee' },
    { id: 4, key: 'sports_fee', labelKn: 'ಕ್ರೀಡಾ ಶುಲ್ಕ', labelEn: 'Sports Fee' },
    { id: 5, key: 'reading_room_fee', labelKn: 'ವಾಚನಾಲಯ ಶುಲ್ಕ', labelEn: 'Reading Room Fee' },
    { id: 6, key: 'medical_fee', labelKn: 'ವೈದ್ಯಕೀಯ ಶುಲ್ಕ', labelEn: 'Medical Fee' },
    { id: 7, key: 'laboratory_fee', labelKn: 'ಪ್ರಯೋಗಶಾಲಾ ಶುಲ್ಕ', labelEn: 'Laboratory Fee' },
    { id: 8, key: 'ave_fee', labelKn: 'ಶ್ರವಣ-ದೃಶ್ಯ ಶಿಕ್ಷಣ ಶುಲ್ಕ', labelEn: 'AVE Fee' },
    { id: 9, key: 'swf', labelKn: 'ವಿದ್ಯಾರ್ಥಿ ಕ್ಷೇಮಾಭಿವೃದ್ಧಿ ನಿಧಿ', labelEn: 'SWF' },
    { id: 10, key: 'tbf', labelKn: 'ಉಪಾಧ್ಯಾಯರ ಕಲ್ಯಾಣ ನಿಧಿ', labelEn: 'TBF' },
    { id: 11, key: 'examination_fee', labelKn: 'ಪರೀಕ್ಷಾ ಶುಲ್ಕ', labelEn: 'Examination Fee' },
    { id: 12, key: 'fines', labelKn: 'ದಂಡ', labelEn: 'Fines' },
    { id: 13, key: 'others', labelKn: 'ಇತರೆ', labelEn: 'Others' }
];

const ANCILLARY_ITEMS = [
    { key: 'uniform', labelKn: 'ಶಾಲಾ ಸಮವಸ್ತ್ರ ಶುಲ್ಕ', labelEn: 'School Dress / Uniform', icon: 'shirt-outline' },
    { key: 'books', labelKn: 'ಪುಸ್ತಕಗಳ ಶುಲ್ಕ', labelEn: 'Books Fee', icon: 'book-outline' },
    { key: 'van', labelKn: 'ವಾಹನ / ಸಾರಿಗೆ ಶುಲ್ಕ', labelEn: 'Van / Transport Fee', icon: 'bus-outline' },
    { key: 'tie_belt', labelKn: 'ಟೈ ಮತ್ತು ಬೆಲ್ಟ್ ಶುಲ್ಕ', labelEn: 'Tie & Belt Fee', icon: 'ribbon-outline' },
    { key: 'shoes', labelKn: 'ಶೂಸ್ / ಪಾದರಕ್ಷೆ ಶುಲ್ಕ', labelEn: 'Shoes Fee', icon: 'footsteps-outline' }
] as const;

interface StudentDetails {
    full_name: string;
    parent_name: string | null;
    registration_number: string | null;
    roll_number: string | null;
    classes?: {
        class_name: string;
        section: string | null;
    } | null;
}

interface ItemFeeSummary {
    item_type: string;
    labelEn: string;
    labelKn: string;
    icon: string;
    amount_total: number;
    amount_paid: number;
    amount_pending: number;
}

function numberToWords(num: number): string {
    const intNum = Math.floor(num);
    if (intNum <= 0) return 'Zero Only';
    const units = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const convert = (n: number): string => {
        if (n < 20) return units[n];
        if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + units[n % 10] : '');
        if (n < 1000) return units[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + convert(n % 100) : '');
        if (n < 100000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + convert(n % 1000) : '');
        if (n < 10000000) return convert(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + convert(n % 100000) : '');
        return convert(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 !== 0 ? ' ' + convert(n % 10000000) : '');
    };

    return convert(intNum) + ' Only';
}

function formatReceiptDate(dateStr: string): string {
    if (!dateStr) return '-';
    const parts = dateStr.split('T')[0].split('-');
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return new Date(dateStr).toLocaleDateString('en-GB');
}

export default function ReceiptsScreen() {
    const navigation = useNavigation<any>();
    const route = useRoute<any>();
    const { user } = useAuthStore();

    const studentId = route.params?.studentId ?? user?.id;
    const initialTab: 'academic' | 'items' =
        route.params?.initialTab === 'items' || route.params?.itemType ? 'items' : 'academic';

    const [activeTab, setActiveTab] = useState<'academic' | 'items'>(initialTab);
    const [selectedItemFilter, setSelectedItemFilter] = useState<string | null>(
        route.params?.itemType || null
    );
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const [studentDetails, setStudentDetails] = useState<StudentDetails | null>(null);
    const [currentYear, setCurrentYear] = useState<{ id: string; year_name: string } | null>(null);
    const [academicFee, setAcademicFee] = useState<{ total: number; paid: number; pending: number }>({
        total: 0,
        paid: 0,
        pending: 0
    });
    const [previousYearDue, setPreviousYearDue] = useState<number>(0);
    const [itemFees, setItemFees] = useState<ItemFeeSummary[]>([]);
    const [receipts, setReceipts] = useState<FeeReceipt[]>([]);
    const [viewingReceipt, setViewingReceipt] = useState<FeeReceipt | null>(null);

    const fetchAllFeeData = useCallback(async (forceRefresh = false) => {
        if (!studentId) {
            setLoading(false);
            setRefreshing(false);
            return;
        }
        try {
            const cached = await getCachedData<{
                currentYear: { id: string; year_name: string } | null;
                studentDetails: StudentDetails | null;
                academicFee: { total: number; paid: number; pending: number };
                previousYearDue: number;
                itemFees: ItemFeeSummary[];
                receipts: FeeReceipt[];
            }>(studentId, 'receipts_fees');
            if (cached?.data) {
                setCurrentYear(cached.data.currentYear);
                if (cached.data.studentDetails) setStudentDetails(cached.data.studentDetails);
                setAcademicFee(cached.data.academicFee);
                setPreviousYearDue(cached.data.previousYearDue);
                setItemFees(cached.data.itemFees);
                setReceipts(cached.data.receipts);
                setLoading(false);
                if (!forceRefresh && isCacheFresh(cached.updatedAt, 3 * 60 * 1000)) {
                    setRefreshing(false);
                    return;
                }
            }

            const [yearRes, studentRes, feesRes, itemFeesRes, receiptsRes] = await Promise.all([
                supabase
                    .from('academic_years')
                    .select('id, year_name')
                    .eq('is_current', true)
                    .maybeSingle(),
                supabase
                    .from('students')
                    .select('full_name, parent_name, registration_number, roll_number, classes(class_name, section)')
                    .eq('id', studentId)
                    .maybeSingle(),
                supabase
                    .from('student_fees')
                    .select('*')
                    .eq('student_id', studentId),
                supabase
                    .from('student_item_fees')
                    .select('*')
                    .eq('student_id', studentId),
                supabase
                    .from('fee_receipts')
                    .select('*, academic_years(year_name)')
                    .eq('student_id', studentId)
                    .or('is_cancelled.is.null,is_cancelled.eq.false')
                    .order('receipt_date', { ascending: false })
                    .order('created_at', { ascending: false })
            ]);

            const activeYear = yearRes.data || null;
            setCurrentYear(activeYear);
            if (studentRes.data) {
                setStudentDetails(studentRes.data as any);
            }

            const allReceipts: FeeReceipt[] = (receiptsRes.data as any) || [];
            setReceipts(allReceipts);

            // Academic Fees (Current Year + Previous Year Dues)
            const allStudentFees = feesRes.data || [];
            const currentAcadRow = activeYear
                ? allStudentFees.find((f: any) => f.academic_year_id === activeYear.id)
                : allStudentFees[0];

            const pastDue = activeYear
                ? allStudentFees
                      .filter((f: any) => f.academic_year_id !== activeYear.id)
                      .reduce((sum: number, f: any) => sum + Math.max(0, Number(f.amount_pending) || 0), 0)
                : 0;
            setPreviousYearDue(pastDue);

            const currentAcadReceiptsPaid = allReceipts
                .filter(
                    (r) =>
                        (!r.receipt_type || r.receipt_type === 'academic') &&
                        (!activeYear || r.academic_year_id === activeYear.id)
                )
                .reduce((sum, r) => sum + (Number(r.amount_paid) || 0), 0);

            const acadTotal = Number(currentAcadRow?.total_amount) || 0;
            const acadPaid = currentAcadReceiptsPaid;
            const acadPending = currentAcadRow
                ? Math.max(0, acadTotal - acadPaid)
                : 0;
            setAcademicFee({ total: acadTotal, paid: acadPaid, pending: acadPending });

            // Ancillary 5 Items Summary (Current Year)
            const allItemRows = itemFeesRes.data || [];
            const currentItemRows = activeYear
                ? allItemRows.filter((r: any) => r.academic_year_id === activeYear.id)
                : allItemRows;

            const mappedItems: ItemFeeSummary[] = ANCILLARY_ITEMS.map((meta) => {
                const row = currentItemRows.find((r: any) => r.item_type === meta.key);
                const receiptPaid = allReceipts
                    .filter(
                        (r) =>
                            r.receipt_type === 'item' &&
                            r.item_type === meta.key &&
                            (!activeYear || r.academic_year_id === activeYear.id)
                    )
                    .reduce((sum, r) => sum + (Number(r.amount_paid) || 0), 0);

                const total = Number(row?.amount_total) || 0;
                const paid = receiptPaid;
                const pending = row ? Math.max(0, total - paid) : 0;

                return {
                    item_type: meta.key,
                    labelEn: meta.labelEn,
                    labelKn: meta.labelKn,
                    icon: meta.icon,
                    amount_total: total,
                    amount_paid: paid,
                    amount_pending: pending
                };
            });
            setItemFees(mappedItems);
            await setCachedData(studentId, 'receipts_fees', {
                currentYear: activeYear,
                studentDetails: (studentRes.data as any) || null,
                academicFee: { total: acadTotal, paid: acadPaid, pending: acadPending },
                previousYearDue: pastDue,
                itemFees: mappedItems,
                receipts: allReceipts,
            });
        } catch (error) {
            console.error('Error fetching student fees & receipts:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [studentId]);

    useEffect(() => {
        let isMounted = true;
        const loadInitial = async () => {
            if (isMounted) {
                await fetchAllFeeData();
            }
        };
        void loadInitial();
        return () => {
            isMounted = false;
        };
    }, [fetchAllFeeData]);

    const onRefresh = () => {
        setRefreshing(true);
        void fetchAllFeeData(true);
    };

    const academicReceipts = receipts.filter(
        (r) => !r.receipt_type || r.receipt_type === 'academic'
    );
    const allItemReceipts = receipts.filter((r) => r.receipt_type === 'item');
    const visibleItemReceipts = selectedItemFilter
        ? allItemReceipts.filter((r) => r.item_type === selectedItemFilter)
        : allItemReceipts;

    const itemsTotalAssigned = itemFees.reduce((sum, i) => sum + i.amount_total, 0);
    const itemsTotalPaid = itemFees.reduce((sum, i) => sum + i.amount_paid, 0);
    const itemsTotalPending = itemFees.reduce((sum, i) => sum + i.amount_pending, 0);

    const renderReceiptCard = (item: FeeReceipt) => {
        const isItem = item.receipt_type === 'item';
        const itemMeta = isItem ? ANCILLARY_ITEMS.find((m) => m.key === item.item_type) : null;
        const displaySeq = isItem
            ? `#${item.item_receipt_number || item.receipt_number}`
            : `#${String(item.receipt_number || 0).padStart(4, '0')}`;

        return (
            <TouchableOpacity
                key={item.id}
                style={styles.receiptCard}
                activeOpacity={0.85}
                onPress={() => setViewingReceipt(item)}
            >
                <View style={styles.cardHeader}>
                    <View style={styles.cardHeaderLeft}>
                        <View style={[styles.receiptNoBadge, isItem && styles.receiptNoBadgeItem]}>
                            <Text style={[styles.receiptNoText, isItem && styles.receiptNoTextItem]}>
                                {isItem ? `Item Receipt ${displaySeq}` : `Receipt ${displaySeq}`}
                            </Text>
                        </View>
                        {itemMeta && (
                            <View style={styles.itemChip}>
                                <Text style={styles.itemChipText}>{itemMeta.labelEn}</Text>
                            </View>
                        )}
                    </View>
                    <Text style={styles.receiptDate}>
                        {new Date(item.receipt_date).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                        })}
                    </Text>
                </View>

                <View style={styles.cardBody}>
                    <View style={styles.row}>
                        <Text style={styles.label}>Amount Paid</Text>
                        <Text style={styles.paidValue}>
                            ₹{Number(item.amount_paid || 0).toLocaleString('en-IN')}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Payment Mode</Text>
                        <Text style={styles.value}>{item.payment_mode}</Text>
                    </View>
                    {item.academic_years?.year_name && (
                        <View style={styles.row}>
                            <Text style={styles.label}>Academic Year</Text>
                            <Text style={styles.value}>{item.academic_years.year_name}</Text>
                        </View>
                    )}
                </View>

                <View style={styles.cardFooter}>
                    <View
                        style={[
                            styles.statusBadge,
                            item.payment_status === 'Paid' ? styles.statusPaid : styles.statusPartial
                        ]}
                    >
                        <Text
                            style={[
                                styles.statusText,
                                item.payment_status === 'Paid'
                                    ? styles.statusTextPaid
                                    : styles.statusTextPartial
                            ]}
                        >
                            {item.payment_status || 'Paid'}
                        </Text>
                    </View>

                    <View style={styles.viewBtn}>
                        <Ionicons name="document-text-outline" size={15} color="#C084FC" />
                        <Text style={styles.viewBtnText}>View Receipt</Text>
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    const renderOfficialReceiptModal = () => {
        if (!viewingReceipt) return null;

        const isItem = viewingReceipt.receipt_type === 'item';
        const itemMeta = isItem
            ? ANCILLARY_ITEMS.find((m) => m.key === viewingReceipt.item_type)
            : null;
        const displayNo = isItem
            ? String(viewingReceipt.item_receipt_number || viewingReceipt.receipt_number)
            : String(viewingReceipt.receipt_number || 0).padStart(4, '0');

        const studentName = studentDetails?.full_name || user?.full_name || '-';
        const fatherName = studentDetails?.parent_name || '';
        const fullNameLine = fatherName ? `${studentName} S/o or D/o ${fatherName}` : studentName;
        const classLine = studentDetails?.classes
            ? `${studentDetails.classes.class_name}${studentDetails.classes.section ? ` (${studentDetails.classes.section})` : ''}`
            : '-';
        const regNo = studentDetails?.registration_number || user?.registration_number || '-';
        const rollNo = studentDetails?.roll_number || user?.roll_number || '-';
        const sessionName = viewingReceipt.academic_years?.year_name || currentYear?.year_name || '2026-27';

        const paidAmt = Number(viewingReceipt.amount_paid) || 0;
        const totalAmt = Number(viewingReceipt.total_amount) || paidAmt;
        const matchedItemRow = isItem
            ? itemFees.find((f) => f.item_type === viewingReceipt.item_type)
            : null;
        const itemAssignedTotal = matchedItemRow && matchedItemRow.amount_total > 0
            ? matchedItemRow.amount_total
            : totalAmt;

        return (
            <Modal
                visible={true}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setViewingReceipt(null)}
            >
                <View style={styles.sheetOverlay}>
                    <View style={styles.sheetTopBar}>
                        <Text style={styles.sheetTopTitle}>Official Receipt #{displayNo}</Text>
                        <TouchableOpacity
                            style={styles.sheetCloseBtn}
                            onPress={() => setViewingReceipt(null)}
                        >
                            <Ionicons name="close" size={22} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        contentContainerStyle={styles.sheetScrollContent}
                        showsVerticalScrollIndicator={false}
                    >
                        {/* Navy & Gold Printed Receipt Card (Same as Admin Web) */}
                        <View style={styles.officialCard}>
                            {/* Header */}
                            <View style={styles.rcHeader}>
                                <Image
                                    source={require('../../../assets/images/logo.jpeg')}
                                    style={styles.rcLogo}
                                />
                                <View style={styles.rcHeaderCenter}>
                                    <Text style={styles.rcTrustText}>
                                        ಅಪ್ಪಾಜಿ ಶಿಕ್ಷಣ ಸಂಸ್ಥೆ (ರಿ.) / Appaji Education Trust (R.)
                                    </Text>
                                    <Text style={styles.rcSchoolKn}>ಗ್ರಾಮೀಣ ಕ್ರೀಡಾ ವಸತಿ ಶಾಲೆ</Text>
                                    <Text style={styles.rcSchoolEn}>GRAMEENA KRIDA VASATI SHALE</Text>
                                    <View style={styles.rcGoldPill}>
                                        <Text style={styles.rcGoldPillText}>SHARAN SIRASAGI, KALABURAGI</Text>
                                    </View>
                                    <View style={styles.rcNavyPill}>
                                        <Text style={styles.rcNavyPillText}>
                                            {isItem
                                                ? 'ANCILLARY ITEMS RECEIPT • ವಿಶೇಷ ಶುಲ್ಕ ರಸೀದಿ'
                                                : 'FEE RECEIPT • ಶುಲ್ಕ ರಸೀದಿ'}
                                        </Text>
                                    </View>
                                </View>
                            </View>

                            <View style={styles.rcRule} />

                            {/* Rounded Student Info Box */}
                            <View style={styles.rcInfoBox}>
                                <View style={styles.rcInfoRow}>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Receipt No. : </Text>
                                        <Text style={styles.rcInfoVal}>#{displayNo}</Text>
                                    </Text>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Date : </Text>
                                        <Text style={styles.rcInfoVal}>
                                            {formatReceiptDate(viewingReceipt.receipt_date)}
                                        </Text>
                                    </Text>
                                </View>

                                <View style={styles.rcInfoRow}>
                                    <Text style={[styles.rcInfoText, { flex: 1 }]}>
                                        <Text style={styles.rcInfoLbl}>Name : </Text>
                                        <Text style={styles.rcInfoVal}>{fullNameLine}</Text>
                                    </Text>
                                </View>

                                <View style={styles.rcInfoRow}>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Class : </Text>
                                        <Text style={styles.rcInfoVal}>{classLine}</Text>
                                    </Text>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Reg No. : </Text>
                                        <Text style={styles.rcInfoVal}>{regNo}</Text>
                                    </Text>
                                </View>

                                <View style={styles.rcInfoRow}>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Roll No. : </Text>
                                        <Text style={styles.rcInfoVal}>{rollNo}</Text>
                                    </Text>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Session : </Text>
                                        <Text style={styles.rcInfoVal}>{sessionName}</Text>
                                    </Text>
                                    <Text style={styles.rcInfoText}>
                                        <Text style={styles.rcInfoLbl}>Mode : </Text>
                                        <Text style={styles.rcInfoVal}>{viewingReceipt.payment_mode}</Text>
                                    </Text>
                                </View>
                            </View>

                            {/* Navy Table */}
                            {!isItem ? (
                                <View style={styles.rcTable}>
                                    <View style={styles.rcTableHead}>
                                        <Text style={[styles.rcTh, { width: '13%', textAlign: 'center' }]}>Sl.</Text>
                                        <Text style={[styles.rcTh, { width: '59%' }]}>Particulars of Fee / ವಿವರಗಳು</Text>
                                        <Text style={[styles.rcTh, { width: '20%', textAlign: 'right' }]}>Rs.</Text>
                                        <Text style={[styles.rcTh, { width: '8%', textAlign: 'right' }]}>Ps.</Text>
                                    </View>

                                    {ACADEMIC_HEADS.map((head, index) => {
                                        const val = Number(viewingReceipt[head.key]) || 0;
                                        const rs = Math.floor(val);
                                        const ps = Math.round((val - rs) * 100);
                                        return (
                                            <View
                                                key={head.id}
                                                style={[
                                                    styles.rcTr,
                                                    index % 2 === 1 && styles.rcTrAlt
                                                ]}
                                            >
                                                <Text style={[styles.rcTdCenter, { width: '13%' }]}>
                                                    {String(head.id).padStart(2, '0')}.
                                                </Text>
                                                <View style={{ width: '59%' }}>
                                                    <Text style={styles.rcTdLabel}>{head.labelEn}</Text>
                                                    <Text style={styles.rcTdKn}>{head.labelKn}</Text>
                                                </View>
                                                <Text style={[styles.rcTdNum, { width: '20%' }]}>
                                                    {val > 0 ? rs.toLocaleString('en-IN') : ''}
                                                </Text>
                                                <Text style={[styles.rcTdNum, { width: '8%' }]}>
                                                    {val > 0 ? String(ps).padStart(2, '0') : ''}
                                                </Text>
                                            </View>
                                        );
                                    })}

                                    <View style={styles.rcTotalRow}>
                                        <Text style={[styles.rcTotalLabel, { width: '72%' }]}>
                                            TOTAL ({String(viewingReceipt.payment_mode || 'CASH').toUpperCase()})
                                        </Text>
                                        <Text style={[styles.rcTotalNum, { width: '20%' }]}>
                                            {Math.floor(paidAmt).toLocaleString('en-IN')}
                                        </Text>
                                        <Text style={[styles.rcTotalNum, { width: '8%' }]}>
                                            {String(Math.round((paidAmt - Math.floor(paidAmt)) * 100)).padStart(2, '0')}
                                        </Text>
                                    </View>
                                </View>
                            ) : (
                                <View style={styles.rcTable}>
                                    <View style={styles.rcTableHead}>
                                        <Text style={[styles.rcTh, { width: '12%', textAlign: 'center' }]}>Sl.</Text>
                                        <Text style={[styles.rcTh, { width: '48%' }]}>Item / Service Particulars</Text>
                                        <Text style={[styles.rcTh, { width: '20%', textAlign: 'right' }]}>Total (₹)</Text>
                                        <Text style={[styles.rcTh, { width: '20%', textAlign: 'right' }]}>Paid (₹)</Text>
                                    </View>

                                    <View style={styles.rcTr}>
                                        <Text style={[styles.rcTdCenter, { width: '12%' }]}>01.</Text>
                                        <View style={{ width: '48%' }}>
                                            <Text style={styles.rcTdLabel}>
                                                {itemMeta?.labelEn || viewingReceipt.item_type}
                                            </Text>
                                            {itemMeta?.labelKn ? (
                                                <Text style={styles.rcTdKn}>{itemMeta.labelKn}</Text>
                                            ) : null}
                                        </View>
                                        <Text style={[styles.rcTdNum, { width: '20%' }]}>
                                            ₹{itemAssignedTotal.toLocaleString('en-IN')}
                                        </Text>
                                        <Text style={[styles.rcTdNum, { width: '20%' }]}>
                                            ₹{paidAmt.toLocaleString('en-IN')}
                                        </Text>
                                    </View>

                                    <View style={styles.rcTotalRow}>
                                        <Text style={[styles.rcTotalLabel, { width: '80%' }]}>
                                            TOTAL PAID NOW
                                        </Text>
                                        <Text style={[styles.rcTotalNum, { width: '20%' }]}>
                                            ₹{paidAmt.toLocaleString('en-IN')}
                                        </Text>
                                    </View>
                                </View>
                            )}

                            {/* Rupees in Words */}
                            <View style={styles.rcWordsRow}>
                                <View style={styles.rcWordsPill}>
                                    <Text style={styles.rcWordsPillText}>Rupees in words :</Text>
                                </View>
                                <Text style={styles.rcWordsVal}>{numberToWords(paidAmt)}</Text>
                            </View>

                            {/* Signature Footer */}
                            <View style={styles.rcFooter}>
                                <View style={styles.rcParentSignBox}>
                                    <Text style={styles.rcParentSignText}>Parents Signature</Text>
                                </View>
                                <View style={styles.rcSeal}>
                                    <Text style={styles.rcSealTitle}>GKVS</Text>
                                    <Text style={styles.rcSealSub}>SHARAN SIRASAGI</Text>
                                </View>
                                <View style={styles.rcAuthSign}>
                                    <View style={styles.rcAuthLine} />
                                    <Text style={styles.rcAuthTitle}>Signature</Text>
                                    <Text style={styles.rcAuthSub}>(Authorised Signatory)</Text>
                                </View>
                            </View>
                        </View>
                    </ScrollView>
                </View>
            </Modal>
        );
    };

    return (
        <LinearGradient colors={['#090514', '#150E28', '#07040E']} style={{ flex: 1 }}>
            <StatusBar barStyle="light-content" />
            <SafeAreaView style={styles.safeArea}>
                {/* Header */}
                <View style={styles.header}>
                    <TouchableOpacity
                        style={styles.backBtn}
                        onPress={() => navigation.goBack()}
                    >
                        <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Fees & Receipts</Text>
                    <View style={{ width: 40 }} />
                </View>

                {/* Top Two-Section Switcher (Academic vs Items) */}
                <View style={styles.segmentContainer}>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setActiveTab('academic')}
                        style={[
                            styles.segmentBtn,
                            activeTab === 'academic' && styles.segmentBtnActiveAcademic
                        ]}
                    >
                        <Ionicons
                            name="school-outline"
                            size={16}
                            color={activeTab === 'academic' ? '#FFFFFF' : 'rgba(255,255,255,0.55)'}
                        />
                        <Text
                            style={[
                                styles.segmentText,
                                activeTab === 'academic' && styles.segmentTextActive
                            ]}
                        >
                            Academic Fees
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setActiveTab('items')}
                        style={[
                            styles.segmentBtn,
                            activeTab === 'items' && styles.segmentBtnActiveItems
                        ]}
                    >
                        <Ionicons
                            name="bag-handle-outline"
                            size={16}
                            color={activeTab === 'items' ? '#FFFFFF' : 'rgba(255,255,255,0.55)'}
                        />
                        <Text
                            style={[
                                styles.segmentText,
                                activeTab === 'items' && styles.segmentTextActive
                            ]}
                        >
                            Items (5)
                        </Text>
                    </TouchableOpacity>
                </View>

                {loading ? (
                    <View style={styles.centered}>
                        <ActivityIndicator size="large" color="#A855F7" />
                    </View>
                ) : (
                    <ScrollView
                        contentContainerStyle={styles.list}
                        showsVerticalScrollIndicator={false}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={onRefresh}
                                tintColor="#A855F7"
                            />
                        }
                    >
                        {activeTab === 'academic' ? (
                            <>
                                {/* Previous Year Due Banner */}
                                {previousYearDue > 0 && (
                                    <View style={styles.pastDueCard}>
                                        <Ionicons name="warning" size={18} color="#F87171" />
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.pastDueTitle}>
                                                Last Academic Year Due
                                            </Text>
                                            <Text style={styles.pastDueSub}>
                                                Unpaid Carryover: ₹{previousYearDue.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                    </View>
                                )}

                                {/* Current Year Academic Fee Summary */}
                                <View style={styles.summaryCard}>
                                    <View style={styles.summaryTopRow}>
                                        <Text style={styles.summaryHeading}>Academic Fee Status</Text>
                                        {currentYear?.year_name ? (
                                            <View style={styles.yearBadge}>
                                                <Text style={styles.yearBadgeText}>{currentYear.year_name}</Text>
                                            </View>
                                        ) : null}
                                    </View>
                                    <View style={styles.metricsRow}>
                                        <View style={styles.metricBox}>
                                            <Text style={styles.metricLabel}>Total</Text>
                                            <Text style={styles.metricValue}>
                                                ₹{academicFee.total.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                        <View style={styles.metricBox}>
                                            <Text style={styles.metricLabel}>Paid</Text>
                                            <Text style={[styles.metricValue, { color: '#34D399' }]}>
                                                ₹{academicFee.paid.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                        <View style={styles.metricBox}>
                                            <Text style={styles.metricLabel}>Pending</Text>
                                            <Text
                                                style={[
                                                    styles.metricValue,
                                                    { color: academicFee.pending > 0 ? '#FBBF24' : '#34D399' }
                                                ]}
                                            >
                                                ₹{academicFee.pending.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                    </View>
                                </View>

                                <Text style={styles.sectionLabel}>
                                    ACADEMIC RECEIPTS ({academicReceipts.length})
                                </Text>

                                {academicReceipts.length === 0 ? (
                                    <View style={styles.emptyCard}>
                                        <Ionicons name="receipt-outline" size={40} color="rgba(255,255,255,0.18)" />
                                        <Text style={styles.emptyText}>No academic receipts issued yet</Text>
                                    </View>
                                ) : (
                                    academicReceipts.map(renderReceiptCard)
                                )}
                            </>
                        ) : (
                            <>
                                {/* 5 Items Summary Card */}
                                <View style={styles.summaryCard}>
                                    <View style={styles.summaryTopRow}>
                                        <Text style={styles.summaryHeading}>5 Ancillary Items</Text>
                                        {currentYear?.year_name ? (
                                            <View style={[styles.yearBadge, { backgroundColor: 'rgba(16, 185, 129, 0.16)' }]}>
                                                <Text style={[styles.yearBadgeText, { color: '#34D399' }]}>
                                                    {currentYear.year_name}
                                                </Text>
                                            </View>
                                        ) : null}
                                    </View>
                                    <View style={styles.metricsRow}>
                                        <View style={styles.metricBox}>
                                            <Text style={styles.metricLabel}>Total</Text>
                                            <Text style={styles.metricValue}>
                                                ₹{itemsTotalAssigned.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                        <View style={styles.metricBox}>
                                            <Text style={styles.metricLabel}>Paid</Text>
                                            <Text style={[styles.metricValue, { color: '#34D399' }]}>
                                                ₹{itemsTotalPaid.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                        <View style={styles.metricBox}>
                                            <Text style={styles.metricLabel}>Pending</Text>
                                            <Text
                                                style={[
                                                    styles.metricValue,
                                                    { color: itemsTotalPending > 0 ? '#FBBF24' : '#34D399' }
                                                ]}
                                            >
                                                ₹{itemsTotalPending.toLocaleString('en-IN')}
                                            </Text>
                                        </View>
                                    </View>
                                </View>

                                {/* 5 Item Status List (Tap any item to filter its receipts) */}
                                <Text style={styles.sectionLabel}>ITEM-WISE STATUS (TAP TO FILTER)</Text>
                                <View style={styles.itemsListWrap}>
                                    {itemFees.map((item) => {
                                        const isSelected = selectedItemFilter === item.item_type;
                                        return (
                                            <TouchableOpacity
                                                key={item.item_type}
                                                activeOpacity={0.8}
                                                onPress={() =>
                                                    setSelectedItemFilter(isSelected ? null : item.item_type)
                                                }
                                                style={[
                                                    styles.itemStatusRow,
                                                    isSelected && styles.itemStatusRowActive
                                                ]}
                                            >
                                                <View style={styles.itemStatusLeft}>
                                                    <View style={styles.itemIconCircle}>
                                                        <Ionicons name={item.icon as any} size={17} color="#34D399" />
                                                    </View>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={styles.itemStatusName}>{item.labelEn}</Text>
                                                        <Text style={styles.itemStatusSub}>
                                                            Total: ₹{item.amount_total.toLocaleString('en-IN')} • Paid: ₹
                                                            {item.amount_paid.toLocaleString('en-IN')}
                                                        </Text>
                                                    </View>
                                                </View>
                                                <Text
                                                    style={[
                                                        styles.itemStatusDue,
                                                        {
                                                            color:
                                                                item.amount_pending > 0
                                                                    ? '#FBBF24'
                                                                    : item.amount_total > 0 || item.amount_paid > 0
                                                                        ? '#34D399'
                                                                        : 'rgba(255,255,255,0.4)'
                                                        }
                                                    ]}
                                                >
                                                    {item.amount_pending > 0
                                                        ? `Due ₹${item.amount_pending.toLocaleString('en-IN')}`
                                                        : item.amount_total > 0 || item.amount_paid > 0
                                                            ? 'Paid'
                                                            : '₹0'}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <View style={styles.receiptsHeaderRow}>
                                    <Text style={styles.sectionLabel}>
                                        ITEM RECEIPTS ({visibleItemReceipts.length})
                                    </Text>
                                    {selectedItemFilter && (
                                        <TouchableOpacity onPress={() => setSelectedItemFilter(null)}>
                                            <Text style={styles.clearFilterText}>Show All Items</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>

                                {visibleItemReceipts.length === 0 ? (
                                    <View style={styles.emptyCard}>
                                        <Ionicons name="bag-handle-outline" size={40} color="rgba(255,255,255,0.18)" />
                                        <Text style={styles.emptyText}>No item receipts found</Text>
                                    </View>
                                ) : (
                                    visibleItemReceipts.map(renderReceiptCard)
                                )}
                            </>
                        )}
                    </ScrollView>
                )}

                {renderOfficialReceiptModal()}
            </SafeAreaView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: Platform.OS === 'android' ? 12 : 6,
        paddingBottom: 12
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    headerTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },

    // Two-Section Top Switcher
    segmentContainer: {
        flexDirection: 'row',
        marginHorizontal: 20,
        marginBottom: 14,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderRadius: 14,
        padding: 4,
        gap: 4
    },
    segmentBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        paddingVertical: 10,
        borderRadius: 11
    },
    segmentBtnActiveAcademic: {
        backgroundColor: '#A855F7'
    },
    segmentBtnActiveItems: {
        backgroundColor: '#10B981'
    },
    segmentText: {
        fontSize: 13.5,
        fontWeight: '700',
        color: 'rgba(255,255,255,0.55)'
    },
    segmentTextActive: {
        color: '#FFFFFF'
    },

    centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    list: { paddingHorizontal: 20, paddingBottom: 40 },

    pastDueCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: 'rgba(239, 68, 68, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(239, 68, 68, 0.3)',
        borderRadius: 14,
        padding: 12,
        marginBottom: 12
    },
    pastDueTitle: { fontSize: 13, fontWeight: '700', color: '#FCA5A5' },
    pastDueSub: { fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 2 },

    summaryCard: {
        backgroundColor: 'rgba(255, 255, 255, 0.04)',
        borderRadius: 18,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
        padding: 16,
        marginBottom: 18
    },
    summaryTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12
    },
    summaryHeading: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
    yearBadge: {
        backgroundColor: 'rgba(168, 85, 247, 0.16)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10
    },
    yearBadgeText: { fontSize: 11.5, fontWeight: '700', color: '#C084FC' },
    metricsRow: { flexDirection: 'row', gap: 10 },
    metricBox: {
        flex: 1,
        backgroundColor: 'rgba(255,255,255,0.03)',
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 8,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)'
    },
    metricLabel: { fontSize: 11.5, color: 'rgba(255,255,255,0.55)', fontWeight: '600' },
    metricValue: { fontSize: 15, fontWeight: '800', color: '#FFFFFF', marginTop: 3 },

    sectionLabel: {
        fontSize: 11.5,
        fontWeight: '700',
        letterSpacing: 0.7,
        color: 'rgba(255,255,255,0.55)',
        marginBottom: 10
    },
    receiptsHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center'
    },
    clearFilterText: { fontSize: 12, fontWeight: '700', color: '#34D399', marginBottom: 10 },

    itemsListWrap: { gap: 8, marginBottom: 18 },
    itemStatusRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(255,255,255,0.03)',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.07)',
        padding: 12,
        gap: 10
    },
    itemStatusRowActive: {
        borderColor: '#10B981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)'
    },
    itemStatusLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
    itemIconCircle: {
        width: 34,
        height: 34,
        borderRadius: 10,
        backgroundColor: 'rgba(16, 185, 129, 0.12)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    itemStatusName: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
    itemStatusSub: { fontSize: 11.5, color: 'rgba(255,255,255,0.5)', marginTop: 2 },
    itemStatusDue: { fontSize: 13, fontWeight: '700' },

    emptyCard: {
        backgroundColor: 'rgba(255,255,255,0.02)',
        borderRadius: 18,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        paddingVertical: 32,
        alignItems: 'center',
        gap: 10
    },
    emptyText: { fontSize: 14, color: 'rgba(255,255,255,0.45)' },

    receiptCard: {
        backgroundColor: 'rgba(255, 255, 255, 0.03)',
        borderRadius: 18,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
        padding: 16,
        marginBottom: 12
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255, 255, 255, 0.06)'
    },
    cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 },
    receiptNoBadge: {
        backgroundColor: 'rgba(168, 85, 247, 0.15)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 8
    },
    receiptNoBadgeItem: { backgroundColor: 'rgba(16, 185, 129, 0.15)' },
    receiptNoText: { fontSize: 11.5, fontWeight: '700', color: '#C084FC' },
    receiptNoTextItem: { color: '#34D399' },
    itemChip: {
        backgroundColor: 'rgba(255,255,255,0.08)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 7
    },
    itemChipText: { fontSize: 10.5, fontWeight: '600', color: '#E2E8F0' },
    receiptDate: { fontSize: 12.5, color: 'rgba(255, 255, 255, 0.5)' },
    cardBody: { gap: 8, marginBottom: 12 },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    label: { fontSize: 13, color: 'rgba(255,255,255,0.5)' },
    value: { fontSize: 13.5, fontWeight: '600', color: '#FFFFFF' },
    paidValue: { fontSize: 15, fontWeight: '800', color: '#34D399' },
    cardFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: 'rgba(255, 255, 255, 0.06)'
    },
    statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
    statusPaid: { backgroundColor: 'rgba(52, 211, 153, 0.14)' },
    statusPartial: { backgroundColor: 'rgba(251, 191, 36, 0.14)' },
    statusText: { fontSize: 11, fontWeight: '700' },
    statusTextPaid: { color: '#34D399' },
    statusTextPartial: { color: '#FBBF24' },
    viewBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: 'rgba(168, 85, 247, 0.35)',
        backgroundColor: 'rgba(168, 85, 247, 0.12)'
    },
    viewBtnText: { fontSize: 12, fontWeight: '700', color: '#E9D5FF' },

    // Official Printed Receipt Preview Modal
    sheetOverlay: {
        flex: 1,
        backgroundColor: 'rgba(5, 8, 22, 0.92)'
    },
    sheetTopBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: Platform.OS === 'ios' ? 54 : 18,
        paddingBottom: 12
    },
    sheetTopTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    sheetCloseBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: 'rgba(255,255,255,0.12)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    sheetScrollContent: {
        padding: 14,
        paddingBottom: 40
    },
    officialCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 10,
        borderWidth: 2,
        borderColor: '#0F3460',
        padding: 14
    },
    rcHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 8
    },
    rcLogo: {
        width: 48,
        height: 48,
        borderRadius: 24,
        borderWidth: 1.5,
        borderColor: '#C89B3C'
    },
    rcHeaderCenter: {
        flex: 1,
        alignItems: 'center'
    },
    rcTrustText: { fontSize: 9.5, fontWeight: '600', color: '#334155', textAlign: 'center' },
    rcSchoolKn: { fontSize: 13.5, fontWeight: '900', color: '#0F3460', textAlign: 'center', marginTop: 1 },
    rcSchoolEn: { fontSize: 11.5, fontWeight: '800', color: '#0F3460', textAlign: 'center', letterSpacing: 0.4 },
    rcGoldPill: {
        backgroundColor: '#D4A23E',
        paddingHorizontal: 10,
        paddingVertical: 2,
        borderRadius: 99,
        marginTop: 3
    },
    rcGoldPillText: { fontSize: 8.5, fontWeight: '800', color: '#0F172A' },
    rcNavyPill: {
        backgroundColor: '#0F3460',
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 99,
        marginTop: 4
    },
    rcNavyPillText: { fontSize: 9, fontWeight: '800', color: '#FFFFFF' },
    rcRule: { height: 2, backgroundColor: '#0F3460', marginBottom: 10 },

    rcInfoBox: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 8,
        padding: 10,
        gap: 5,
        marginBottom: 10
    },
    rcInfoRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8
    },
    rcInfoText: { fontSize: 11 },
    rcInfoLbl: { fontWeight: '700', color: '#334155' },
    rcInfoVal: { fontWeight: '700', color: '#0F3460' },

    rcTable: {
        borderWidth: 1.5,
        borderColor: '#0F3460',
        marginBottom: 10
    },
    rcTableHead: {
        flexDirection: 'row',
        backgroundColor: '#0F3460',
        paddingVertical: 6,
        paddingHorizontal: 6
    },
    rcTh: { fontSize: 10, fontWeight: '700', color: '#FFFFFF' },
    rcTr: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 5,
        paddingHorizontal: 6,
        borderTopWidth: 1,
        borderTopColor: '#CBD5E1',
        backgroundColor: '#FFFFFF'
    },
    rcTrAlt: { backgroundColor: '#F4F7FB' },
    rcTdCenter: { fontSize: 10, fontWeight: '700', color: '#334155', textAlign: 'center' },
    rcTdLabel: { fontSize: 10.5, fontWeight: '600', color: '#0F172A' },
    rcTdKn: { fontSize: 9, color: '#475569' },
    rcTdNum: { fontSize: 10.5, fontWeight: '700', color: '#0F3460', textAlign: 'right' },

    rcTotalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FEF9E7',
        borderTopWidth: 1.5,
        borderTopColor: '#C89B3C',
        paddingVertical: 7,
        paddingHorizontal: 6
    },
    rcTotalLabel: { fontSize: 11, fontWeight: '800', color: '#0F3460', textAlign: 'right', paddingRight: 8 },
    rcTotalNum: { fontSize: 11, fontWeight: '800', color: '#0F3460', textAlign: 'right' },

    rcWordsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 14
    },
    rcWordsPill: {
        backgroundColor: '#0F3460',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 4
    },
    rcWordsPillText: { fontSize: 9.5, fontWeight: '700', color: '#FFFFFF' },
    rcWordsVal: {
        flex: 1,
        fontSize: 10.5,
        fontWeight: '700',
        fontStyle: 'italic',
        color: '#0F3460',
        borderBottomWidth: 1,
        borderBottomColor: '#94A3B8',
        paddingBottom: 2
    },

    rcFooter: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        marginTop: 6
    },
    rcParentSignBox: {
        borderWidth: 1,
        borderColor: '#94A3B8',
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 5
    },
    rcParentSignText: { fontSize: 9, fontWeight: '600', color: '#334155' },
    rcSeal: {
        width: 48,
        height: 48,
        borderRadius: 24,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: '#4338CA',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.75
    },
    rcSealTitle: { fontSize: 8.5, fontWeight: '800', color: '#4338CA' },
    rcSealSub: { fontSize: 5.5, fontWeight: '700', color: '#4338CA', textAlign: 'center' },
    rcAuthSign: { alignItems: 'center', width: 110 },
    rcAuthLine: { width: '100%', borderTopWidth: 1, borderTopColor: '#0F3460', marginBottom: 3 },
    rcAuthTitle: { fontSize: 10, fontWeight: '800', color: '#0F3460' },
    rcAuthSub: { fontSize: 8, color: '#475569' }
});
