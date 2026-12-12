import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fetchAllPaginated } from '../utils/supabasePagination';
import { invalidateWebCache, invalidateWebCachePrefix } from '../utils/webDataCache';
import {
    ChevronLeft,
    ChevronRight,
    Save,
    RotateCcw,
    Layers,
    Package,
    Pencil,
    Trash2,
    Search,
    Users,
    SlidersHorizontal,
    CheckCircle2,
    AlertCircle,
    X,
    IndianRupee
} from 'lucide-react';
import './SetFeesPage.css';

interface ClassItem {
    id: string;
    class_name: string;
    section: string | null;
}

interface AcademicYear {
    id: string;
    year_name: string;
    is_current: boolean;
}

interface FeeBreakdown {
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
}

const initialFeeState: FeeBreakdown = {
    admission_fee: 0,
    tuition_fee: 0,
    betterment_fee: 0,
    sports_fee: 0,
    reading_room_fee: 0,
    medical_fee: 0,
    laboratory_fee: 0,
    ave_fee: 0,
    swf: 0,
    tbf: 0,
    examination_fee: 0,
    fines: 0,
    others: 0
};

export const ACADEMIC_FEE_HEADS: ReadonlyArray<{
    key: keyof FeeBreakdown;
    number: number;
    labelEn: string;
    labelKn: string;
    highlight?: boolean;
}> = [
    { key: 'admission_fee', number: 1, labelEn: 'Admission / Re-Admission Fee', labelKn: 'ಪ್ರವೇಶ / ಪುನಃ ಪ್ರವೇಶ ಶುಲ್ಕ' },
    { key: 'tuition_fee', number: 2, labelEn: 'Tuition Fee', labelKn: 'ಬೋಧನಾ ಶುಲ್ಕ', highlight: true },
    { key: 'betterment_fee', number: 3, labelEn: 'Betterment Fee', labelKn: 'ಅಭಿವೃದ್ಧಿ ಶುಲ್ಕ' },
    { key: 'sports_fee', number: 4, labelEn: 'Sports Fee', labelKn: 'ಕ್ರೀಡಾ ಶುಲ್ಕ' },
    { key: 'reading_room_fee', number: 5, labelEn: 'Reading Room Fee', labelKn: 'ವಾಚನಾಲಯ ಶುಲ್ಕ' },
    { key: 'medical_fee', number: 6, labelEn: 'Medical Fee', labelKn: 'ವೈದ್ಯಕೀಯ ಶುಲ್ಕ' },
    { key: 'laboratory_fee', number: 7, labelEn: 'Laboratory Fee', labelKn: 'ಪ್ರಯೋಗಶಾಲಾ ಶುಲ್ಕ' },
    { key: 'ave_fee', number: 8, labelEn: 'AVE Fee', labelKn: 'ಶ್ರವಣ-ದೃಶ್ಯ ಶಿಕ್ಷಣ ಶುಲ್ಕ' },
    { key: 'swf', number: 9, labelEn: 'SWF', labelKn: 'ವಿದ್ಯಾರ್ಥಿ ಕ್ಷೇಮಾಭಿವೃದ್ಧಿ ನಿಧಿ' },
    { key: 'tbf', number: 10, labelEn: 'TBF', labelKn: 'ಉಪಾಧ್ಯಾಯರ ಕಲ್ಯಾಣ ನಿಧಿ' },
    { key: 'examination_fee', number: 11, labelEn: 'Examination Fee', labelKn: 'ಪರೀಕ್ಷಾ ಶುಲ್ಕ' },
    { key: 'fines', number: 12, labelEn: 'Fines', labelKn: 'ದಂಡ' },
    { key: 'others', number: 13, labelEn: 'Others', labelKn: 'ಇತರೆ ಶುಲ್ಕಗಳು' }
];

export interface ItemFeeBreakdown {
    uniform: number;
    books: number;
    van: number;
    tie_belt: number;
    shoes: number;
}

const initialItemFeeState: ItemFeeBreakdown = {
    uniform: 0,
    books: 0,
    van: 0,
    tie_belt: 0,
    shoes: 0
};

export const ANCILLARY_ITEMS = [
    { key: 'uniform', shortLabel: 'Uniform', label_en: 'School Dress / Uniform', label_kn: 'ಶಾಲಾ ಸಮವಸ್ತ್ರ ಶುಲ್ಕ', icon: '👔' },
    { key: 'books', shortLabel: 'Books', label_en: 'Books Fee', label_kn: 'ಪುಸ್ತಕಗಳ ಶುಲ್ಕ', icon: '📚' },
    { key: 'van', shortLabel: 'Van', label_en: 'Van / Transport Fee', label_kn: 'ವಾಹನ / ಸಾರಿಗೆ ಶುಲ್ಕ', icon: '🚌' },
    { key: 'tie_belt', shortLabel: 'Tie & Belt', label_en: 'Tie & Belt Fee', label_kn: 'ಟೈ ಮತ್ತು ಬೆಲ್ಟ್ ಶುಲ್ಕ', icon: '🎗️' },
    { key: 'shoes', shortLabel: 'Shoes', label_en: 'Shoes Fee', label_kn: 'ಶೂಸ್ / ಪಾದರಕ್ಷೆ ಶುಲ್ಕ', icon: '👟' }
] as const;

interface AcademicCustomStudent {
    studentId: string;
    studentFeeId: string;
    fullName: string;
    rollNumber: string | number | null;
    totalAmount: number;
    amountPaid: number;
    isCustom: boolean;
    feeRow: any;
}

interface AcademicOverviewRow {
    classId: string;
    className: string;
    classFee: any | null;
    classFeeTotal: number;
    customStudents: AcademicCustomStudent[];
    assignedStudents: AcademicCustomStudent[];
}

interface ItemCustomStudent {
    studentId: string;
    fullName: string;
    rollNumber: string | number | null;
    totalAmount: number;
    amountPaid: number;
    isCustom: boolean;
    breakdown: ItemFeeBreakdown;
}

interface ItemOverviewRow {
    classId: string;
    className: string;
    classItems: any[];
    classItemTotal: number;
    classBreakdown: ItemFeeBreakdown;
    hasClassDefault: boolean;
    customStudents: ItemCustomStudent[];
    assignedStudents: ItemCustomStudent[];
}

type ToastState = {
    type: 'success' | 'error';
    message: string;
} | null;

type ConfirmAction =
    | { kind: 'reset' }
    | {
          kind: 'delete_academic_class';
          classId: string;
          className: string;
          totalAmount: number;
          assignedCount: number;
          totalPaidInClass: number;
      }
    | {
          kind: 'delete_academic_student';
          classId: string;
          className: string;
          student: AcademicCustomStudent;
          classFee: any | null;
          classFeeTotal: number;
      }
    | {
          kind: 'delete_items_class';
          classId: string;
          className: string;
          totalAmount: number;
          assignedCount: number;
          totalPaidInClass: number;
      }
    | {
          kind: 'delete_items_student';
          classId: string;
          className: string;
          student: ItemCustomStudent;
          hasClassDefault: boolean;
          classBreakdown: ItemFeeBreakdown;
          classItemTotal: number;
      }
    | null;

const sumAcademicRow = (row: any): number => {
    if (!row) return 0;
    return ACADEMIC_FEE_HEADS.reduce((sum, head) => sum + (Number(row[head.key]) || 0), 0);
};

const extractAcademicFees = (row: any): FeeBreakdown => ({
    admission_fee: Number(row?.admission_fee) || 0,
    tuition_fee: Number(row?.tuition_fee) || 0,
    betterment_fee: Number(row?.betterment_fee) || 0,
    sports_fee: Number(row?.sports_fee) || 0,
    reading_room_fee: Number(row?.reading_room_fee) || 0,
    medical_fee: Number(row?.medical_fee) || 0,
    laboratory_fee: Number(row?.laboratory_fee) || 0,
    ave_fee: Number(row?.ave_fee) || 0,
    swf: Number(row?.swf) || 0,
    tbf: Number(row?.tbf) || 0,
    examination_fee: Number(row?.examination_fee) || 0,
    fines: Number(row?.fines) || 0,
    others: Number(row?.others) || 0
});

const areAcademicFeesEqual = (a: FeeBreakdown, b: FeeBreakdown): boolean =>
    ACADEMIC_FEE_HEADS.every((head) => a[head.key] === b[head.key]);

const areItemBreakdownsEqual = (a: ItemFeeBreakdown, b: ItemFeeBreakdown): boolean =>
    ANCILLARY_ITEMS.every((item) => a[item.key] === b[item.key]);

const sumItemBreakdown = (b: ItemFeeBreakdown): number =>
    ANCILLARY_ITEMS.reduce((sum, item) => sum + (Number(b[item.key]) || 0), 0);

export function SetFeesPage() {
    const navigate = useNavigate();
    const editorTopRef = useRef<HTMLDivElement | null>(null);
    const pendingStudentSelectionRef = useRef<string | null>(null);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [classes, setClasses] = useState<ClassItem[]>([]);
    const [currentYear, setCurrentYear] = useState<AcademicYear | null>(null);

    // Category: Academic Year Fee vs 5 Ancillary Items Fee
    const [feeCategory, setFeeCategory] = useState<'academic' | 'items'>('academic');

    const [selectedClassId, setSelectedClassId] = useState<string>('');
    const [fees, setFees] = useState<FeeBreakdown>(initialFeeState);
    const [itemFees, setItemFees] = useState<ItemFeeBreakdown>(initialItemFeeState);

    // Whole Class vs Individual Students
    const [applyTo, setApplyTo] = useState<'class' | 'students'>('class');
    const [students, setStudents] = useState<any[]>([]);
    const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
    const [studentSearchQuery, setStudentSearchQuery] = useState<string>('');
    const [fetchingStudents, setFetchingStudents] = useState(false);

    // Accordion / Overview states
    const [publishedOverview, setPublishedOverview] = useState<AcademicOverviewRow[]>([]);
    const [itemPublishedOverview, setItemPublishedOverview] = useState<ItemOverviewRow[]>([]);
    const [expandedAcademicClasses, setExpandedAcademicClasses] = useState<Record<string, boolean>>({});
    const [expandedItemClasses, setExpandedItemClasses] = useState<Record<string, boolean>>({});

    // Feedback & Confirmation Modal
    const [toast, setToast] = useState<ToastState>(null);
    const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        if (type === 'success') {
            invalidateWebCache('dashboard_overview', 'billing_metrics');
            invalidateWebCachePrefix('fee_reports_');
        }
        setToast({ type, message });
    };

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 4000);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
        fetchInitialData();
    }, []);

    useEffect(() => {
        if (selectedClassId && currentYear) {
            if (feeCategory === 'academic') {
                fetchExistingFees();
            } else {
                fetchExistingItemFees();
            }
            fetchStudents(selectedClassId);
        }
    }, [selectedClassId, currentYear, feeCategory]);

    useEffect(() => {
        if (currentYear) {
            fetchPublishedOverview();
            fetchItemOverview();
        }
    }, [currentYear]);

    // When exactly one student is selected in individual mode, load custom structure
    useEffect(() => {
        if (applyTo === 'students' && selectedStudentIds.length === 1) {
            if (feeCategory === 'academic') {
                fetchStudentCustomFees(selectedStudentIds[0]);
            } else {
                fetchStudentCustomItemFees(selectedStudentIds[0]);
            }
        } else {
            if (feeCategory === 'academic') {
                fetchExistingFees();
            } else {
                fetchExistingItemFees();
            }
        }
    }, [selectedStudentIds, applyTo, feeCategory]);

    const fetchInitialData = async () => {
        try {
            const [classesRes, yearsRes] = await Promise.all([
                supabase.from('classes').select('*').order('numeric_value', { ascending: true }),
                supabase.from('academic_years').select('*').eq('is_current', true).single()
            ]);

            if (classesRes.data) setClasses(classesRes.data);
            if (yearsRes.data) {
                setCurrentYear(yearsRes.data);
            }

            if (classesRes.data?.length) setSelectedClassId(classesRes.data[0].id);
        } catch (error) {
            console.error('Error fetching initial data:', error);
            showToast('error', 'Failed to load classes or academic year.');
        } finally {
            setLoading(false);
        }
    };

    const fetchStudents = async (classId: string) => {
        if (!currentYear) return;
        setFetchingStudents(true);
        try {
            const { data, error } = await supabase
                .from('students')
                .select('id, full_name, roll_number, registration_number')
                .eq('class_id', classId)
                .or(`academic_year_id.eq.${currentYear.id},academic_year_id.is.null`)
                .eq('is_active', true)
                .order('roll_number', { ascending: true });

            if (error) throw error;
            setStudents(data || []);

            const pendingId = pendingStudentSelectionRef.current;
            if (pendingId && (data || []).some((s: any) => s.id === pendingId)) {
                setSelectedStudentIds([pendingId]);
                pendingStudentSelectionRef.current = null;
            } else {
                setSelectedStudentIds([]);
            }
        } catch (error) {
            console.error('Error fetching students:', error);
        } finally {
            setFetchingStudents(false);
        }
    };

    const fetchExistingFees = async () => {
        if (!selectedClassId || !currentYear) return;
        try {
            const { data } = await supabase
                .from('class_fees')
                .select('*')
                .eq('class_id', selectedClassId)
                .eq('academic_year_id', currentYear.id)
                .maybeSingle();

            if (data) {
                setFees(extractAcademicFees(data));
            } else {
                setFees(initialFeeState);
            }
        } catch {
            setFees(initialFeeState);
        }
    };

    const fetchExistingItemFees = async () => {
        if (!selectedClassId || !currentYear) return;
        try {
            const { data } = await supabase
                .from('class_item_fees')
                .select('*')
                .eq('class_id', selectedClassId)
                .eq('academic_year_id', currentYear.id);

            const nextItems: ItemFeeBreakdown = { ...initialItemFeeState };
            if (data && data.length > 0) {
                data.forEach((row: any) => {
                    if (row.item_type in nextItems) {
                        (nextItems as any)[row.item_type] = Number(row.amount) || 0;
                    }
                });
            }
            setItemFees(nextItems);
        } catch {
            setItemFees(initialItemFeeState);
        }
    };

    const fetchStudentCustomFees = async (studentId: string) => {
        if (!currentYear) return;
        try {
            const { data } = await supabase
                .from('student_fees')
                .select('*')
                .eq('student_id', studentId)
                .eq('academic_year_id', currentYear.id)
                .maybeSingle();

            if (data) {
                setFees(extractAcademicFees(data));
            } else {
                fetchExistingFees();
            }
        } catch {
            fetchExistingFees();
        }
    };

    const fetchStudentCustomItemFees = async (studentId: string) => {
        if (!currentYear) return;
        try {
            const { data } = await supabase
                .from('student_item_fees')
                .select('*')
                .eq('student_id', studentId)
                .eq('academic_year_id', currentYear.id);

            if (data && data.length > 0) {
                const nextItems: ItemFeeBreakdown = { ...initialItemFeeState };
                data.forEach((row: any) => {
                    if (row.item_type in nextItems) {
                        (nextItems as any)[row.item_type] = Number(row.amount_total) || 0;
                    }
                });
                setItemFees(nextItems);
            } else {
                fetchExistingItemFees();
            }
        } catch {
            fetchExistingItemFees();
        }
    };

    const fetchPublishedOverview = async () => {
        if (!currentYear) return;
        try {
            const [classesRes, classFeesRes, studentFeesData, studentsData] = await Promise.all([
                supabase.from('classes').select('*').order('numeric_value', { ascending: true }),
                supabase.from('class_fees').select('*').eq('academic_year_id', currentYear.id),
                fetchAllPaginated<any>((from, to) =>
                    supabase.from('student_fees').select('*').eq('academic_year_id', currentYear.id).range(from, to)
                ),
                fetchAllPaginated<any>((from, to) =>
                    supabase
                        .from('students')
                        .select('id, full_name, roll_number, class_id')
                        .or(`academic_year_id.eq.${currentYear.id},academic_year_id.is.null`)
                        .eq('is_active', true)
                        .order('roll_number', { ascending: true })
                        .range(from, to)
                )
            ]);

            const classesData = classesRes.data || [];
            const classFeesData = classFeesRes.data || [];
            const studentMap = new Map(studentsData.map((s: any) => [s.id, s]));

            const overviewList: AcademicOverviewRow[] = classesData.map((cls: any) => {
                const classFee = classFeesData.find((cf: any) => cf.class_id === cls.id) || null;
                const classFeeTotal = classFee
                    ? Number(classFee.total_fee) || sumAcademicRow(classFee)
                    : 0;
                const classBreakdown = classFee ? extractAcademicFees(classFee) : initialFeeState;

                const classStudentFees = studentFeesData.filter((sf: any) => {
                    const student = studentMap.get(sf.student_id);
                    if (!student) return false;
                    return (student.class_id || sf.class_id) === cls.id;
                });

                const customStudents: AcademicCustomStudent[] = [];
                const assignedStudents: AcademicCustomStudent[] = [];
                for (const sf of classStudentFees) {
                    const student = studentMap.get(sf.student_id);
                    if (!student) continue;

                    const sfTotal = Number(sf.total_amount) || sumAcademicRow(sf);
                    const sfBreakdown = extractAcademicFees(sf);

                    const isCustom = !classFee
                        ? sfTotal > 0
                        : sfTotal !== classFeeTotal || !areAcademicFeesEqual(sfBreakdown, classBreakdown);

                    const entry: AcademicCustomStudent = {
                        studentId: student.id,
                        studentFeeId: sf.id,
                        fullName: student.full_name,
                        rollNumber: student.roll_number,
                        totalAmount: sfTotal,
                        amountPaid: Number(sf.amount_paid) || 0,
                        isCustom,
                        feeRow: sf
                    };

                    if (sfTotal > 0 || entry.amountPaid > 0) {
                        assignedStudents.push(entry);
                    }
                    if (isCustom) {
                        customStudents.push(entry);
                    }
                }

                customStudents.sort((a, b) => a.fullName.localeCompare(b.fullName));
                assignedStudents.sort((a, b) => a.fullName.localeCompare(b.fullName));

                return {
                    classId: cls.id,
                    className: `${cls.class_name}${cls.section ? ` - ${cls.section}` : ''}`,
                    classFee,
                    classFeeTotal,
                    customStudents,
                    assignedStudents
                };
            });

            setPublishedOverview(overviewList);
        } catch (error) {
            console.error('Error fetching overview:', error);
        }
    };

    const fetchItemOverview = async () => {
        if (!currentYear) return;
        try {
            const [classesRes, classItemRes, studentItemRes, studentsRes] = await Promise.all([
                supabase.from('classes').select('*').order('numeric_value', { ascending: true }),
                supabase.from('class_item_fees').select('*').eq('academic_year_id', currentYear.id),
                supabase.from('student_item_fees').select('*').eq('academic_year_id', currentYear.id),
                supabase
                    .from('students')
                    .select('id, full_name, roll_number, class_id')
                    .or(`academic_year_id.eq.${currentYear.id},academic_year_id.is.null`)
                    .eq('is_active', true)
                    .order('roll_number', { ascending: true })
            ]);

            const classesData = classesRes.data || [];
            const classItemData = classItemRes.data || [];
            const studentItemData = studentItemRes.data || [];
            const studentsData = studentsRes.data || [];
            const studentMap = new Map(studentsData.map((s: any) => [s.id, s]));

            const overviewList: ItemOverviewRow[] = classesData.map((cls: any) => {
                const classItems = classItemData.filter((ci: any) => ci.class_id === cls.id);
                const classBreakdown: ItemFeeBreakdown = { ...initialItemFeeState };
                classItems.forEach((ci: any) => {
                    if (ci.item_type in classBreakdown) {
                        (classBreakdown as any)[ci.item_type] = Number(ci.amount) || 0;
                    }
                });
                const classItemTotal = sumItemBreakdown(classBreakdown);
                const hasClassDefault = classItems.length > 0 && classItemTotal > 0;

                // Group student_item_fees rows by student_id for this class
                const perStudentRows = new Map<string, any[]>();
                studentItemData.forEach((si: any) => {
                    const student = studentMap.get(si.student_id);
                    if (!student) return;
                    if ((student.class_id || si.class_id) !== cls.id) return;
                    const existing = perStudentRows.get(si.student_id) || [];
                    existing.push(si);
                    perStudentRows.set(si.student_id, existing);
                });

                const customStudents: ItemCustomStudent[] = [];
                const assignedStudents: ItemCustomStudent[] = [];
                perStudentRows.forEach((rows, studentId) => {
                    const student = studentMap.get(studentId);
                    if (!student) return;
                    const breakdown: ItemFeeBreakdown = { ...initialItemFeeState };
                    let amountPaid = 0;
                    rows.forEach((r: any) => {
                        if (r.item_type in breakdown) {
                            (breakdown as any)[r.item_type] = Number(r.amount_total) || 0;
                        }
                        amountPaid += Number(r.amount_paid) || 0;
                    });
                    const totalAmount = sumItemBreakdown(breakdown);

                    const isCustom = !hasClassDefault
                        ? totalAmount > 0
                        : !areItemBreakdownsEqual(breakdown, classBreakdown);

                    const entry: ItemCustomStudent = {
                        studentId: student.id,
                        fullName: student.full_name,
                        rollNumber: student.roll_number,
                        totalAmount,
                        amountPaid,
                        isCustom,
                        breakdown
                    };

                    if (totalAmount > 0 || amountPaid > 0) {
                        assignedStudents.push(entry);
                    }
                    if (isCustom) {
                        customStudents.push(entry);
                    }
                });

                customStudents.sort((a, b) => a.fullName.localeCompare(b.fullName));
                assignedStudents.sort((a, b) => a.fullName.localeCompare(b.fullName));

                return {
                    classId: cls.id,
                    className: `${cls.class_name}${cls.section ? ` - ${cls.section}` : ''}`,
                    classItems,
                    classItemTotal,
                    classBreakdown,
                    hasClassDefault,
                    customStudents,
                    assignedStudents
                };
            });

            setItemPublishedOverview(overviewList);
        } catch (error) {
            console.error('Error fetching item overview:', error);
        }
    };

    const handleInputChange = (field: keyof FeeBreakdown, value: string) => {
        const numValue = value === '' ? 0 : parseFloat(value);
        setFees(prev => ({
            ...prev,
            [field]: isNaN(numValue) ? 0 : Math.max(0, numValue)
        }));
    };

    const handleItemInputChange = (itemKey: keyof ItemFeeBreakdown, value: string) => {
        const numValue = value === '' ? 0 : parseFloat(value);
        setItemFees(prev => ({
            ...prev,
            [itemKey]: isNaN(numValue) ? 0 : Math.max(0, numValue)
        }));
    };

    const calculateTotal = () => Object.values(fees).reduce((sum, val) => sum + val, 0);
    const calculateItemTotal = () => Object.values(itemFees).reduce((sum, val) => sum + val, 0);

    const scrollToEditor = () => {
        editorTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const handleEditClassStructure = (classId: string, category: 'academic' | 'items') => {
        pendingStudentSelectionRef.current = null;
        setFeeCategory(category);
        setApplyTo('class');
        setSelectedStudentIds([]);
        setSelectedClassId(classId);
        scrollToEditor();
    };

    const handleEditStudentStructure = (
        classId: string,
        studentId: string,
        category: 'academic' | 'items'
    ) => {
        pendingStudentSelectionRef.current = studentId;
        setFeeCategory(category);
        setApplyTo('students');
        if (selectedClassId === classId) {
            setSelectedStudentIds([studentId]);
        } else {
            setSelectedClassId(classId);
        }
        scrollToEditor();
    };

    const toggleAccordion = (category: 'academic' | 'items', classId: string) => {
        if (category === 'academic') {
            setExpandedAcademicClasses(prev => ({ ...prev, [classId]: !prev[classId] }));
        } else {
            setExpandedItemClasses(prev => ({ ...prev, [classId]: !prev[classId] }));
        }
    };

    const fetchActiveAcademicPaidMap = async (
        studentIds: string[],
        academicYearId: string
    ): Promise<Map<string, number>> => {
        const paidMap = new Map<string, number>();
        if (studentIds.length === 0) return paidMap;
        const { data } = await supabase
            .from('fee_receipts')
            .select('student_id, amount_paid')
            .in('student_id', studentIds)
            .eq('academic_year_id', academicYearId)
            .or('receipt_type.eq.academic,receipt_type.is.null')
            .or('is_cancelled.is.null,is_cancelled.eq.false');

        (data || []).forEach((r: any) => {
            paidMap.set(r.student_id, (paidMap.get(r.student_id) || 0) + (Number(r.amount_paid) || 0));
        });
        return paidMap;
    };

    const fetchActiveItemPaidMap = async (
        studentIds: string[],
        academicYearId: string,
        itemType: string
    ): Promise<Map<string, number>> => {
        const paidMap = new Map<string, number>();
        if (studentIds.length === 0) return paidMap;
        const { data } = await supabase
            .from('fee_receipts')
            .select('student_id, amount_paid')
            .in('student_id', studentIds)
            .eq('academic_year_id', academicYearId)
            .eq('receipt_type', 'item')
            .eq('item_type', itemType)
            .or('is_cancelled.is.null,is_cancelled.eq.false');

        (data || []).forEach((r: any) => {
            paidMap.set(r.student_id, (paidMap.get(r.student_id) || 0) + (Number(r.amount_paid) || 0));
        });
        return paidMap;
    };

    // Save Academic Year Fees
    const handleSaveAcademicFees = async () => {
        if (!selectedClassId || !currentYear) return;
        const totalAmount = calculateTotal();
        if (totalAmount === 0) {
            showToast('error', 'Please enter at least one fee amount before publishing.');
            return;
        }

        setSaving(true);
        try {
            if (applyTo === 'class') {
                const { error: classFeeErr } = await supabase
                    .from('class_fees')
                    .upsert({
                        class_id: selectedClassId,
                        academic_year_id: currentYear.id,
                        ...fees,
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'class_id,academic_year_id' });

                if (classFeeErr) throw classFeeErr;

                if (students.length > 0) {
                    const studentIds = students.map(s => s.id);
                    const existingFeeMap = await fetchActiveAcademicPaidMap(studentIds, currentYear.id);

                    const studentFeesToUpsert = studentIds.map(studentId => {
                        const paidAmount = existingFeeMap.get(studentId) || 0;
                        const pendingAmount = Math.max(0, totalAmount - paidAmount);
                        return {
                            student_id: studentId,
                            class_id: selectedClassId,
                            academic_year_id: currentYear.id,
                            total_amount: totalAmount,
                            amount_paid: paidAmount,
                            amount_pending: pendingAmount,
                            payment_status:
                                paidAmount >= totalAmount && totalAmount > 0
                                    ? 'Paid'
                                    : paidAmount > 0
                                        ? 'Partial'
                                        : 'Pending',
                            ...fees,
                            updated_at: new Date().toISOString()
                        };
                    });

                    const { error: studentFeeErr } = await supabase
                        .from('student_fees')
                        .upsert(studentFeesToUpsert, { onConflict: 'student_id,academic_year_id' });

                    if (studentFeeErr) throw studentFeeErr;
                }
                showToast('success', 'Academic fee structure saved and applied to whole class.');
            } else {
                if (selectedStudentIds.length === 0) {
                    showToast('error', 'Please select at least one student.');
                    setSaving(false);
                    return;
                }

                const existingFeeMap = await fetchActiveAcademicPaidMap(selectedStudentIds, currentYear.id);

                const studentFeesToUpsert = selectedStudentIds.map(studentId => {
                    const paidAmount = existingFeeMap.get(studentId) || 0;
                    const pendingAmount = Math.max(0, totalAmount - paidAmount);
                    return {
                        student_id: studentId,
                        class_id: selectedClassId,
                        academic_year_id: currentYear.id,
                        total_amount: totalAmount,
                        amount_paid: paidAmount,
                        amount_pending: pendingAmount,
                        payment_status:
                            paidAmount >= totalAmount && totalAmount > 0
                                ? 'Paid'
                                : paidAmount > 0
                                    ? 'Partial'
                                    : 'Pending',
                        ...fees,
                        updated_at: new Date().toISOString()
                    };
                });

                const { error: studentFeeErr } = await supabase
                    .from('student_fees')
                    .upsert(studentFeesToUpsert, { onConflict: 'student_id,academic_year_id' });

                if (studentFeeErr) throw studentFeeErr;

                showToast('success', `Custom academic fees published for ${selectedStudentIds.length} student(s).`);
            }
            await fetchPublishedOverview();
        } catch (error: any) {
            console.error('Error saving fees:', error);
            showToast('error', `Error saving fees: ${error.message}`);
        } finally {
            setSaving(false);
        }
    };

    // Save 5 Ancillary Items Fees
    const handleSaveItemFees = async () => {
        if (!selectedClassId || !currentYear) return;
        const totalItemsAmount = calculateItemTotal();
        if (totalItemsAmount === 0) {
            showToast('error', 'Please enter at least one ancillary item fee amount.');
            return;
        }

        setSaving(true);
        try {
            if (applyTo === 'class') {
                for (const item of ANCILLARY_ITEMS) {
                    const amount = itemFees[item.key as keyof ItemFeeBreakdown];
                    const { error } = await supabase
                        .from('class_item_fees')
                        .upsert({
                            class_id: selectedClassId,
                            academic_year_id: currentYear.id,
                            item_type: item.key,
                            amount: amount,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'class_id,academic_year_id,item_type' });

                    if (error) throw error;
                }

                if (students.length > 0) {
                    const studentIds = students.map(s => s.id);
                    for (const item of ANCILLARY_ITEMS) {
                        const amount = itemFees[item.key as keyof ItemFeeBreakdown];
                        const existingPaidMap = await fetchActiveItemPaidMap(studentIds, currentYear.id, item.key);

                        const rowsToUpsert = studentIds.map(studentId => {
                            const paid = existingPaidMap.get(studentId) || 0;
                            return {
                                student_id: studentId,
                                class_id: selectedClassId,
                                academic_year_id: currentYear.id,
                                item_type: item.key,
                                amount_total: amount,
                                amount_paid: paid,
                                amount_pending: Math.max(0, amount - paid),
                                updated_at: new Date().toISOString()
                            };
                        });

                        const { error: upsertErr } = await supabase
                            .from('student_item_fees')
                            .upsert(rowsToUpsert, { onConflict: 'student_id,academic_year_id,item_type' });

                        if (upsertErr) throw upsertErr;
                    }
                }
                showToast('success', 'Ancillary item fees saved for whole class.');
            } else {
                if (selectedStudentIds.length === 0) {
                    showToast('error', 'Please select at least one student.');
                    setSaving(false);
                    return;
                }

                for (const item of ANCILLARY_ITEMS) {
                    const amount = itemFees[item.key as keyof ItemFeeBreakdown];
                    const existingPaidMap = await fetchActiveItemPaidMap(selectedStudentIds, currentYear.id, item.key);

                    const rowsToUpsert = selectedStudentIds.map(studentId => {
                        const paid = existingPaidMap.get(studentId) || 0;
                        return {
                            student_id: studentId,
                            class_id: selectedClassId,
                            academic_year_id: currentYear.id,
                            item_type: item.key,
                            amount_total: amount,
                            amount_paid: paid,
                            amount_pending: Math.max(0, amount - paid),
                            updated_at: new Date().toISOString()
                        };
                    });

                    const { error: upsertErr } = await supabase
                        .from('student_item_fees')
                        .upsert(rowsToUpsert, { onConflict: 'student_id,academic_year_id,item_type' });

                    if (upsertErr) throw upsertErr;
                }

                showToast('success', `Custom item fees published for ${selectedStudentIds.length} student(s).`);
            }
            await fetchItemOverview();
        } catch (error: any) {
            console.error('Error saving item fees:', error);
            showToast('error', `Error saving item fees: ${error.message}`);
        } finally {
            setSaving(false);
        }
    };

    const handleSave = () => {
        if (feeCategory === 'academic') {
            handleSaveAcademicFees();
        } else {
            handleSaveItemFees();
        }
    };

    // Execute confirmed modal actions
    const executeConfirmAction = async (mode: 'primary' | 'revert' | 'default_only' = 'primary') => {
        if (!confirmAction || !currentYear) return;

        if (confirmAction.kind === 'reset') {
            if (feeCategory === 'academic') {
                setFees(initialFeeState);
            } else {
                setItemFees(initialItemFeeState);
            }
            setConfirmAction(null);
            showToast('success', 'Fee fields reset to ₹0.');
            return;
        }

        setDeleting(true);
        try {
            if (confirmAction.kind === 'delete_academic_class') {
                const { error } = await supabase
                    .from('class_fees')
                    .delete()
                    .eq('class_id', confirmAction.classId)
                    .eq('academic_year_id', currentYear.id);

                if (error) throw error;

                if (mode === 'primary') {
                    const { data: classStudents } = await supabase
                        .from('students')
                        .select('id')
                        .eq('class_id', confirmAction.classId);

                    const classStudentIds = (classStudents || []).map((s: any) => s.id);
                    if (classStudentIds.length > 0) {
                        const { error: studentDelErr } = await supabase
                            .from('student_fees')
                            .delete()
                            .in('student_id', classStudentIds)
                            .eq('academic_year_id', currentYear.id);

                        if (studentDelErr) throw studentDelErr;
                    }

                    const { error: byClassDelErr } = await supabase
                        .from('student_fees')
                        .delete()
                        .eq('class_id', confirmAction.classId)
                        .eq('academic_year_id', currentYear.id);

                    if (byClassDelErr) throw byClassDelErr;
                }

                if (selectedClassId === confirmAction.classId) {
                    setFees(initialFeeState);
                }
                await fetchPublishedOverview();
                showToast(
                    'success',
                    mode === 'primary'
                        ? `Academic fees deleted for ${confirmAction.className} and all students in this class.`
                        : `Class-wide default fee deleted for ${confirmAction.className}.`
                );
            } else if (confirmAction.kind === 'delete_academic_student') {
                const { student, classId, classFee, classFeeTotal } = confirmAction;

                if (mode === 'revert' && classFee) {
                    const defaultFees = extractAcademicFees(classFee);
                    const paidMap = await fetchActiveAcademicPaidMap([student.studentId], currentYear.id);
                    const actualPaid = paidMap.get(student.studentId) || 0;
                    const pendingAmount = Math.max(0, classFeeTotal - actualPaid);
                    const { error } = await supabase
                        .from('student_fees')
                        .update({
                            class_id: classId,
                            total_amount: classFeeTotal,
                            amount_paid: actualPaid,
                            amount_pending: pendingAmount,
                            payment_status:
                                actualPaid >= classFeeTotal && classFeeTotal > 0
                                    ? 'Paid'
                                    : actualPaid > 0
                                        ? 'Partial'
                                        : 'Pending',
                            ...defaultFees,
                            updated_at: new Date().toISOString()
                        })
                        .eq('id', student.studentFeeId);

                    if (error) throw error;
                    if (selectedStudentIds.includes(student.studentId)) {
                        setFees(defaultFees);
                    }
                    showToast('success', `${student.fullName} reverted to class default (₹${classFeeTotal.toLocaleString('en-IN')}).`);
                } else {
                    const { error } = await supabase
                        .from('student_fees')
                        .delete()
                        .eq('id', student.studentFeeId);

                    if (error) throw error;
                    if (selectedStudentIds.includes(student.studentId)) {
                        fetchExistingFees();
                    }
                    showToast('success', `Academic fee deleted for ${student.fullName}.`);
                }
                await fetchPublishedOverview();
            } else if (confirmAction.kind === 'delete_items_class') {
                const { error } = await supabase
                    .from('class_item_fees')
                    .delete()
                    .eq('class_id', confirmAction.classId)
                    .eq('academic_year_id', currentYear.id);

                if (error) throw error;

                if (mode === 'primary') {
                    const { data: classStudents } = await supabase
                        .from('students')
                        .select('id')
                        .eq('class_id', confirmAction.classId);

                    const classStudentIds = (classStudents || []).map((s: any) => s.id);
                    if (classStudentIds.length > 0) {
                        const { error: studentItemDelErr } = await supabase
                            .from('student_item_fees')
                            .delete()
                            .in('student_id', classStudentIds)
                            .eq('academic_year_id', currentYear.id);

                        if (studentItemDelErr) throw studentItemDelErr;
                    }

                    const { error: byClassDelErr } = await supabase
                        .from('student_item_fees')
                        .delete()
                        .eq('class_id', confirmAction.classId)
                        .eq('academic_year_id', currentYear.id);

                    if (byClassDelErr) throw byClassDelErr;
                }

                if (selectedClassId === confirmAction.classId) {
                    setItemFees(initialItemFeeState);
                }
                await fetchItemOverview();
                showToast(
                    'success',
                    mode === 'primary'
                        ? `Ancillary item fees deleted for ${confirmAction.className} and all students in this class.`
                        : `Class-wide ancillary item fees deleted for ${confirmAction.className}.`
                );
            } else if (confirmAction.kind === 'delete_items_student') {
                const { student, classId, hasClassDefault, classBreakdown } = confirmAction;

                if (mode === 'revert' && hasClassDefault) {
                    for (const item of ANCILLARY_ITEMS) {
                        const amount = classBreakdown[item.key];
                        const paidMap = await fetchActiveItemPaidMap([student.studentId], currentYear.id, item.key);
                        const paid = paidMap.get(student.studentId) || 0;
                        const { error } = await supabase
                            .from('student_item_fees')
                            .upsert({
                                student_id: student.studentId,
                                class_id: classId,
                                academic_year_id: currentYear.id,
                                item_type: item.key,
                                amount_total: amount,
                                amount_paid: paid,
                                amount_pending: Math.max(0, amount - paid),
                                updated_at: new Date().toISOString()
                            }, { onConflict: 'student_id,academic_year_id,item_type' });

                        if (error) throw error;
                    }
                    if (selectedStudentIds.includes(student.studentId)) {
                        setItemFees(classBreakdown);
                    }
                    showToast('success', `${student.fullName} item fees reverted to class default.`);
                } else {
                    const { error } = await supabase
                        .from('student_item_fees')
                        .delete()
                        .eq('student_id', student.studentId)
                        .eq('academic_year_id', currentYear.id);

                    if (error) throw error;
                    if (selectedStudentIds.includes(student.studentId)) {
                        fetchExistingItemFees();
                    }
                    showToast('success', `Ancillary item fees deleted for ${student.fullName}.`);
                }
                await fetchItemOverview();
            }
        } catch (error: any) {
            console.error('Error deleting fee configuration:', error);
            showToast('error', `Operation failed: ${error.message}`);
        } finally {
            setDeleting(false);
            setConfirmAction(null);
        }
    };

    const currentAcademicOverview = publishedOverview.find(o => o.classId === selectedClassId);
    const currentItemOverview = itemPublishedOverview.find(o => o.classId === selectedClassId);
    const customStudentIdSet = new Set(
        feeCategory === 'academic'
            ? (currentAcademicOverview?.customStudents.map(s => s.studentId) || [])
            : (currentItemOverview?.customStudents.map(s => s.studentId) || [])
    );

    const filteredStudents = students.filter(
        s =>
            s.full_name.toLowerCase().includes(studentSearchQuery.toLowerCase()) ||
            (s.roll_number && s.roll_number.toString().includes(studentSearchQuery))
    );

    const activeTotal = feeCategory === 'academic' ? calculateTotal() : calculateItemTotal();

    return (
        <div className="set-fees-page" ref={editorTopRef}>
            {/* Floating Toast Notification */}
            {toast && (
                <div className={`sf-toast ${toast.type}`} role="status" aria-live="polite">
                    {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                    <span>{toast.message}</span>
                    <button
                        type="button"
                        className="sf-toast-close"
                        onClick={() => setToast(null)}
                        aria-label="Dismiss notification"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {/* Top Navigation & Primary Action Bar */}
            <header className="sf-topbar">
                <div className="sf-topbar-left">
                    <button type="button" className="sf-back-pill" onClick={() => navigate('/billing')}>
                        <ChevronLeft size={16} />
                        <span>Back to Billing</span>
                    </button>
                    <div className="sf-title-block">
                        <h1>Fee Structure Management</h1>
                        <p>
                            Configure Academic Year Fees and 5 Ancillary Items for{' '}
                            {currentYear ? currentYear.year_name : 'current session'}
                        </p>
                    </div>
                </div>

                <div className="sf-topbar-actions">
                    <button
                        type="button"
                        className="sf-btn-secondary"
                        onClick={() => setConfirmAction({ kind: 'reset' })}
                        disabled={saving}
                    >
                        <RotateCcw size={16} />
                        <span>Reset Changes</span>
                    </button>
                    <button
                        type="button"
                        className="sf-btn-primary"
                        onClick={handleSave}
                        disabled={saving || loading}
                    >
                        <Save size={16} />
                        <span>
                            {saving
                                ? 'Publishing...'
                                : feeCategory === 'academic'
                                    ? 'Publish Fee Structure'
                                    : 'Publish Item Structure'}
                        </span>
                    </button>
                </div>
            </header>

            {/* Dual Category Switcher Cards */}
            <section className="sf-category-grid" aria-label="Fee Category">
                <button
                    type="button"
                    className={`sf-category-card ${feeCategory === 'academic' ? 'active' : ''}`}
                    onClick={() => setFeeCategory('academic')}
                >
                    <div className="sf-category-icon academic">
                        <Layers size={22} />
                    </div>
                    <div className="sf-category-copy">
                        <strong>Academic Year Fees</strong>
                        <span>13 Fee Heads • Class Default & Custom Student Overrides</span>
                    </div>
                </button>

                <button
                    type="button"
                    className={`sf-category-card ${feeCategory === 'items' ? 'active' : ''}`}
                    onClick={() => setFeeCategory('items')}
                >
                    <div className="sf-category-icon items">
                        <Package size={22} />
                    </div>
                    <div className="sf-category-copy">
                        <strong>5 Ancillary Items</strong>
                        <span>Uniform, Books, Van, Tie & Belt, Shoes</span>
                    </div>
                </button>
            </section>

            {/* Main Two-Column Editor Workspace */}
            <section className="sf-workspace-grid">
                {/* Left Column: Target Configuration */}
                <div className="sf-surface-card sf-target-card">
                    <div className="sf-card-header">
                        <div className="sf-card-title-row">
                            <SlidersHorizontal size={18} className="sf-card-icon" />
                            <h2>Configure Target</h2>
                        </div>
                        <span className={`sf-mode-badge ${applyTo === 'students' ? 'custom' : 'default'}`}>
                            {applyTo === 'class' ? 'WHOLE CLASS' : 'INDIVIDUAL'}
                        </span>
                    </div>

                    <div className="sf-form-stack">
                        <div className="sf-field">
                            <label htmlFor="sf-academic-year">Academic Year</label>
                            <div id="sf-academic-year" className="sf-readonly-field">
                                <span>{currentYear ? currentYear.year_name : 'No Active Year'}</span>
                                <span className="sf-year-pill">Current</span>
                            </div>
                        </div>

                        <div className="sf-field">
                            <label htmlFor="sf-target-class">Select Target Class</label>
                            <select
                                id="sf-target-class"
                                className="sf-select"
                                value={selectedClassId}
                                onChange={(e) => {
                                    pendingStudentSelectionRef.current = null;
                                    setSelectedClassId(e.target.value);
                                    setSelectedStudentIds([]);
                                }}
                                disabled={loading || saving}
                            >
                                {classes.map((cls) => (
                                    <option key={cls.id} value={cls.id}>
                                        {cls.class_name} {cls.section ? `(${cls.section})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="sf-field">
                            <label>Apply Fees To</label>
                            <div className="sf-segmented-control" role="tablist" aria-label="Apply scope">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={applyTo === 'class'}
                                    className={`sf-segment-btn ${applyTo === 'class' ? 'active' : ''}`}
                                    onClick={() => setApplyTo('class')}
                                >
                                    Whole Class
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={applyTo === 'students'}
                                    className={`sf-segment-btn ${applyTo === 'students' ? 'active' : ''}`}
                                    onClick={() => setApplyTo('students')}
                                >
                                    Individual Students
                                </button>
                            </div>
                        </div>

                        {applyTo === 'students' && (
                            <div className="sf-student-picker">
                                <div className="sf-student-picker-header">
                                    <div className="sf-student-picker-title">
                                        <Users size={15} />
                                        <span>Select Students ({selectedStudentIds.length})</span>
                                    </div>
                                    <label className="sf-select-all">
                                        <input
                                            type="checkbox"
                                            checked={
                                                students.length > 0 &&
                                                selectedStudentIds.length === students.length
                                            }
                                            onChange={(e) => {
                                                if (e.target.checked) {
                                                    setSelectedStudentIds(students.map(s => s.id));
                                                } else {
                                                    setSelectedStudentIds([]);
                                                }
                                            }}
                                        />
                                        <span>Select All</span>
                                    </label>
                                </div>

                                <div className="sf-search-box">
                                    <Search size={15} />
                                    <input
                                        type="text"
                                        placeholder="Search student by name or roll..."
                                        value={studentSearchQuery}
                                        onChange={(e) => setStudentSearchQuery(e.target.value)}
                                    />
                                </div>

                                {fetchingStudents ? (
                                    <div className="sf-student-empty">Loading students...</div>
                                ) : filteredStudents.length === 0 ? (
                                    <div className="sf-student-empty">
                                        {students.length === 0
                                            ? 'No students enrolled in this class.'
                                            : 'No matching students found.'}
                                    </div>
                                ) : (
                                    <div className="sf-student-list">
                                        {filteredStudents.map((student) => {
                                            const checked = selectedStudentIds.includes(student.id);
                                            const isCustomized = customStudentIdSet.has(student.id);
                                            return (
                                                <label
                                                    key={student.id}
                                                    className={`sf-student-row ${checked ? 'selected' : ''}`}
                                                >
                                                    <div className="sf-student-row-left">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    setSelectedStudentIds(prev => [...prev, student.id]);
                                                                } else {
                                                                    setSelectedStudentIds(prev =>
                                                                        prev.filter(id => id !== student.id)
                                                                    );
                                                                }
                                                            }}
                                                        />
                                                        <span className="sf-student-name">
                                                            {student.roll_number ? `#${student.roll_number} ` : ''}
                                                            {student.full_name}
                                                        </span>
                                                    </div>
                                                    {isCustomized && (
                                                        <span className="sf-custom-dot-badge">Custom</span>
                                                    )}
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="sf-summary-box">
                            <span className="sf-summary-label">
                                {feeCategory === 'academic' ? 'Total Academic Fee' : 'Total Item Fees'}
                            </span>
                            <strong className="sf-summary-amount">
                                ₹{activeTotal.toLocaleString('en-IN')}
                            </strong>
                            <span className="sf-summary-hint">
                                {applyTo === 'class'
                                    ? 'Applies to class default and all enrolled students'
                                    : selectedStudentIds.length === 1
                                        ? 'Editing custom structure for 1 selected student'
                                        : `Applies to ${selectedStudentIds.length} selected student(s)`}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Right Column: Fee Particulars List */}
                <div className="sf-surface-card sf-particulars-card">
                    <div className="sf-card-header">
                        <div className="sf-card-title-row">
                            <IndianRupee size={18} className="sf-card-icon" />
                            <h2>
                                {feeCategory === 'academic'
                                    ? 'Enter Fee Particulars (13 Items)'
                                    : 'Enter Ancillary Item Particulars (5 Items)'}
                            </h2>
                        </div>
                        <span className="sf-total-pill">
                            Total: ₹{activeTotal.toLocaleString('en-IN')}
                        </span>
                    </div>

                    {feeCategory === 'academic' ? (
                        <div className="sf-particulars-list">
                            {ACADEMIC_FEE_HEADS.map((head) => (
                                <div
                                    key={head.key}
                                    className={`sf-particular-row ${head.highlight ? 'highlight' : ''}`}
                                >
                                    <div className="sf-particular-label">
                                        <span className="sf-particular-title">
                                            {head.number}. {head.labelEn}
                                        </span>
                                        <span className="sf-particular-sub">{head.labelKn}</span>
                                    </div>
                                    <div className="sf-amount-input">
                                        <span>₹</span>
                                        <input
                                            type="number"
                                            min="0"
                                            value={fees[head.key] || ''}
                                            onChange={(e) => handleInputChange(head.key, e.target.value)}
                                            placeholder="0"
                                            aria-label={head.labelEn}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="sf-particulars-list">
                            {ANCILLARY_ITEMS.map((item, idx) => (
                                <div key={item.key} className="sf-particular-row">
                                    <div className="sf-particular-label with-icon">
                                        <span className="sf-item-emoji" aria-hidden="true">
                                            {item.icon}
                                        </span>
                                        <div>
                                            <span className="sf-particular-title">
                                                {idx + 1}. {item.label_en}
                                            </span>
                                            <span className="sf-particular-sub">{item.label_kn}</span>
                                        </div>
                                    </div>
                                    <div className="sf-amount-input">
                                        <span>₹</span>
                                        <input
                                            type="number"
                                            min="0"
                                            value={itemFees[item.key as keyof ItemFeeBreakdown] || ''}
                                            onChange={(e) =>
                                                handleItemInputChange(
                                                    item.key as keyof ItemFeeBreakdown,
                                                    e.target.value
                                                )
                                            }
                                            placeholder="0"
                                            aria-label={item.label_en}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="sf-card-footer">
                        <div className="sf-footer-total">
                            <span>{feeCategory === 'academic' ? 'Total Academic Fee' : 'Total Item Fees'}</span>
                            <strong>₹{activeTotal.toLocaleString('en-IN')}</strong>
                        </div>
                        <div className="sf-footer-actions">
                            {applyTo === 'students' &&
                                selectedStudentIds.length === 1 &&
                                (() => {
                                    const targetId = selectedStudentIds[0];
                                    if (feeCategory === 'academic' && currentAcademicOverview) {
                                        const found = currentAcademicOverview.assignedStudents.find(
                                            s => s.studentId === targetId
                                        );
                                        if (!found) return null;
                                        return (
                                            <button
                                                type="button"
                                                className="sf-btn-danger"
                                                onClick={() =>
                                                    setConfirmAction({
                                                        kind: 'delete_academic_student',
                                                        classId: currentAcademicOverview.classId,
                                                        className: currentAcademicOverview.className,
                                                        student: found,
                                                        classFee: currentAcademicOverview.classFee,
                                                        classFeeTotal: currentAcademicOverview.classFeeTotal
                                                    })
                                                }
                                                disabled={saving || deleting}
                                            >
                                                <Trash2 size={16} />
                                                <span>Delete Student Fee</span>
                                            </button>
                                        );
                                    }
                                    if (feeCategory === 'items' && currentItemOverview) {
                                        const found = currentItemOverview.assignedStudents.find(
                                            s => s.studentId === targetId
                                        );
                                        if (!found) return null;
                                        return (
                                            <button
                                                type="button"
                                                className="sf-btn-danger"
                                                onClick={() =>
                                                    setConfirmAction({
                                                        kind: 'delete_items_student',
                                                        classId: currentItemOverview.classId,
                                                        className: currentItemOverview.className,
                                                        student: found,
                                                        hasClassDefault: currentItemOverview.hasClassDefault,
                                                        classBreakdown: currentItemOverview.classBreakdown,
                                                        classItemTotal: currentItemOverview.classItemTotal
                                                    })
                                                }
                                                disabled={saving || deleting}
                                            >
                                                <Trash2 size={16} />
                                                <span>Delete Student Fee</span>
                                            </button>
                                        );
                                    }
                                    return null;
                                })()}
                            <button
                                type="button"
                                className="sf-btn-secondary"
                                onClick={() => setConfirmAction({ kind: 'reset' })}
                                disabled={saving}
                            >
                                <RotateCcw size={16} />
                                <span>Reset Changes</span>
                            </button>
                            <button
                                type="button"
                                className="sf-btn-primary"
                                onClick={handleSave}
                                disabled={saving || loading}
                            >
                                <Save size={16} />
                                <span>
                                    {saving
                                        ? 'Publishing...'
                                        : feeCategory === 'academic'
                                            ? 'Publish Fee Structure'
                                            : 'Publish Item Structure'}
                                </span>
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            {/* Published Structures Overview (Expandable Class Accordions) */}
            <section className="sf-surface-card sf-overview-card">
                <div className="sf-overview-header">
                    <h2>
                        {feeCategory === 'academic'
                            ? 'Current Academic Fee Structures'
                            : 'Current Ancillary Item Structures'}
                    </h2>
                    <p>
                        View class-wide structures and individual student custom configurations for{' '}
                        {currentYear ? currentYear.year_name : 'current session'}
                    </p>
                </div>

                {feeCategory === 'academic' ? (
                    <div className="sf-accordion-list">
                        {publishedOverview.map((item) => {
                            const isExpanded = !!expandedAcademicClasses[item.classId];
                            const hasAny = !!item.classFee || item.assignedStudents.length > 0;
                            const totalPaidInClass = item.assignedStudents.reduce((s, st) => s + st.amountPaid, 0);

                            return (
                                <div key={item.classId} className={`sf-accordion-item ${isExpanded ? 'expanded' : ''}`}>
                                    <button
                                        type="button"
                                        className="sf-accordion-trigger"
                                        onClick={() => toggleAccordion('academic', item.classId)}
                                        aria-expanded={isExpanded}
                                    >
                                        <div className="sf-accordion-title-group">
                                            <span className="sf-class-name">{item.className}</span>
                                            {!hasAny && (
                                                <span className="sf-muted-empty">No fees configured</span>
                                            )}
                                            {item.classFee && (
                                                <span className="sf-badge-blue">
                                                    Class Default: ₹{item.classFeeTotal.toLocaleString('en-IN')}
                                                </span>
                                            )}
                                            {item.assignedStudents.length > 0 && (
                                                <span className="sf-badge-neutral">
                                                    {item.assignedStudents.length}{' '}
                                                    {item.assignedStudents.length === 1 ? 'Student' : 'Students'}
                                                </span>
                                            )}
                                            {item.customStudents.length > 0 && (
                                                <span className="sf-badge-amber">
                                                    {item.customStudents.length} Customized{' '}
                                                    {item.customStudents.length === 1 ? 'Student' : 'Students'}
                                                </span>
                                            )}
                                        </div>
                                        <ChevronRight
                                            size={16}
                                            className={`sf-accordion-chevron ${isExpanded ? 'rotated' : ''}`}
                                        />
                                    </button>

                                    {isExpanded && (
                                        <div className="sf-accordion-body">
                                            {/* Class-Wide Default Fee */}
                                            <div className="sf-overview-section">
                                                <div className="sf-overview-section-label">CLASS-WIDE DEFAULT FEE</div>
                                                {item.classFee ? (
                                                    <div className="sf-class-default-box">
                                                        <div className="sf-class-default-info">
                                                            <strong>
                                                                ₹{item.classFeeTotal.toLocaleString('en-IN')}
                                                            </strong>
                                                            <div className="sf-breakdown-chips">
                                                                {ACADEMIC_FEE_HEADS.filter(
                                                                    (h) => Number(item.classFee[h.key]) > 0
                                                                ).map((h) => (
                                                                    <span key={h.key} className="sf-chip">
                                                                        {h.labelEn}: ₹
                                                                        {Number(item.classFee[h.key]).toLocaleString(
                                                                            'en-IN'
                                                                        )}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                        <div className="sf-row-actions">
                                                            <button
                                                                type="button"
                                                                className="sf-action-edit"
                                                                onClick={() =>
                                                                    handleEditClassStructure(item.classId, 'academic')
                                                                }
                                                            >
                                                                <Pencil size={13} />
                                                                <span>Edit</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="sf-action-delete"
                                                                onClick={() =>
                                                                    setConfirmAction({
                                                                        kind: 'delete_academic_class',
                                                                        classId: item.classId,
                                                                        className: item.className,
                                                                        totalAmount: item.classFeeTotal,
                                                                        assignedCount: item.assignedStudents.length,
                                                                        totalPaidInClass
                                                                    })
                                                                }
                                                            >
                                                                <Trash2 size={13} />
                                                                <span>Delete</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="sf-dashed-empty">
                                                        <span>No class-wide default fee is currently configured.</span>
                                                        <button
                                                            type="button"
                                                            className="sf-inline-set-btn"
                                                            onClick={() =>
                                                                handleEditClassStructure(item.classId, 'academic')
                                                            }
                                                        >
                                                            Set Class Default
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Assigned & Custom Student Fees */}
                                            <div className="sf-overview-section">
                                                <div className="sf-overview-section-label">
                                                    STUDENT FEES ASSIGNED ({item.assignedStudents.length})
                                                </div>
                                                {item.assignedStudents.length === 0 ? (
                                                    <div className="sf-dashed-empty">
                                                        <span>No students currently have academic fees assigned in this class.</span>
                                                    </div>
                                                ) : (
                                                    <div className="sf-custom-student-list">
                                                        {item.assignedStudents.map((student) => (
                                                            <div
                                                                key={student.studentId}
                                                                className={`sf-custom-student-row ${student.isCustom ? '' : 'default-row'}`}
                                                            >
                                                                <div className="sf-custom-student-info">
                                                                    <span className="sf-custom-student-name">
                                                                        {student.fullName}
                                                                    </span>
                                                                    <span className={`sf-badge-mini ${student.isCustom ? 'custom' : 'default'}`}>
                                                                        {student.isCustom ? 'Custom' : 'Class Default'}
                                                                    </span>
                                                                    <span className="sf-custom-student-total">
                                                                        Total: ₹{student.totalAmount.toLocaleString('en-IN')}
                                                                        {student.amountPaid > 0
                                                                            ? ` • Paid: ₹${student.amountPaid.toLocaleString('en-IN')}`
                                                                            : ''}
                                                                    </span>
                                                                </div>
                                                                <div className="sf-row-actions">
                                                                    <button
                                                                        type="button"
                                                                        className="sf-action-edit"
                                                                        onClick={() =>
                                                                            handleEditStudentStructure(
                                                                                item.classId,
                                                                                student.studentId,
                                                                                'academic'
                                                                            )
                                                                        }
                                                                    >
                                                                        <Pencil size={13} />
                                                                        <span>Edit</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="sf-action-delete"
                                                                        onClick={() =>
                                                                            setConfirmAction({
                                                                                kind: 'delete_academic_student',
                                                                                classId: item.classId,
                                                                                className: item.className,
                                                                                student,
                                                                                classFee: item.classFee,
                                                                                classFeeTotal: item.classFeeTotal
                                                                            })
                                                                        }
                                                                    >
                                                                        <Trash2 size={13} />
                                                                        <span>Delete</span>
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="sf-accordion-list">
                        {itemPublishedOverview.map((item) => {
                            const isExpanded = !!expandedItemClasses[item.classId];
                            const hasAny = item.hasClassDefault || item.assignedStudents.length > 0;
                            const totalPaidInClass = item.assignedStudents.reduce((s, st) => s + st.amountPaid, 0);

                            return (
                                <div key={item.classId} className={`sf-accordion-item ${isExpanded ? 'expanded' : ''}`}>
                                    <button
                                        type="button"
                                        className="sf-accordion-trigger"
                                        onClick={() => toggleAccordion('items', item.classId)}
                                        aria-expanded={isExpanded}
                                    >
                                        <div className="sf-accordion-title-group">
                                            <span className="sf-class-name">{item.className}</span>
                                            {!hasAny && (
                                                <span className="sf-muted-empty">No item fees configured</span>
                                            )}
                                            {item.hasClassDefault && (
                                                <span className="sf-badge-blue">
                                                    Total Item Fees: ₹{item.classItemTotal.toLocaleString('en-IN')}
                                                </span>
                                            )}
                                            {item.assignedStudents.length > 0 && (
                                                <span className="sf-badge-neutral">
                                                    {item.assignedStudents.length}{' '}
                                                    {item.assignedStudents.length === 1 ? 'Student' : 'Students'}
                                                </span>
                                            )}
                                            {item.customStudents.length > 0 && (
                                                <span className="sf-badge-amber">
                                                    {item.customStudents.length} Customized{' '}
                                                    {item.customStudents.length === 1 ? 'Student' : 'Students'}
                                                </span>
                                            )}
                                        </div>
                                        <ChevronRight
                                            size={16}
                                            className={`sf-accordion-chevron ${isExpanded ? 'rotated' : ''}`}
                                        />
                                    </button>

                                    {isExpanded && (
                                        <div className="sf-accordion-body">
                                            {/* Class-Wide Default Item Fees */}
                                            <div className="sf-overview-section">
                                                <div className="sf-overview-section-label">
                                                    CLASS-WIDE DEFAULT ITEM FEES
                                                </div>
                                                {item.hasClassDefault ? (
                                                    <div className="sf-class-default-box">
                                                        <div className="sf-class-default-info">
                                                            <strong>
                                                                Total Item Fees: ₹
                                                                {item.classItemTotal.toLocaleString('en-IN')}
                                                            </strong>
                                                            <div className="sf-breakdown-chips">
                                                                {ANCILLARY_ITEMS.filter(
                                                                    (ai) => item.classBreakdown[ai.key] > 0
                                                                ).map((ai) => (
                                                                    <span key={ai.key} className="sf-chip">
                                                                        {ai.icon} {ai.shortLabel}: ₹
                                                                        {item.classBreakdown[ai.key].toLocaleString(
                                                                            'en-IN'
                                                                        )}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                        <div className="sf-row-actions">
                                                            <button
                                                                type="button"
                                                                className="sf-action-edit"
                                                                onClick={() =>
                                                                    handleEditClassStructure(item.classId, 'items')
                                                                }
                                                            >
                                                                <Pencil size={13} />
                                                                <span>Edit</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="sf-action-delete"
                                                                onClick={() =>
                                                                    setConfirmAction({
                                                                        kind: 'delete_items_class',
                                                                        classId: item.classId,
                                                                        className: item.className,
                                                                        totalAmount: item.classItemTotal,
                                                                        assignedCount: item.assignedStudents.length,
                                                                        totalPaidInClass
                                                                    })
                                                                }
                                                            >
                                                                <Trash2 size={13} />
                                                                <span>Delete</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="sf-dashed-empty">
                                                        <span>
                                                            No class-wide default item fees are currently configured.
                                                        </span>
                                                        <button
                                                            type="button"
                                                            className="sf-inline-set-btn"
                                                            onClick={() =>
                                                                handleEditClassStructure(item.classId, 'items')
                                                            }
                                                        >
                                                            Set Class Item Fees
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Assigned & Custom Student Item Fees */}
                                            <div className="sf-overview-section">
                                                <div className="sf-overview-section-label">
                                                    STUDENT ITEM FEES ASSIGNED ({item.assignedStudents.length})
                                                </div>
                                                {item.assignedStudents.length === 0 ? (
                                                    <div className="sf-dashed-empty">
                                                        <span>No students currently have item fees assigned in this class.</span>
                                                    </div>
                                                ) : (
                                                    <div className="sf-custom-student-list">
                                                        {item.assignedStudents.map((student) => (
                                                            <div
                                                                key={student.studentId}
                                                                className={`sf-custom-student-row ${student.isCustom ? '' : 'default-row'}`}
                                                            >
                                                                <div className="sf-custom-student-info-col">
                                                                    <div className="sf-custom-student-info">
                                                                        <span className="sf-custom-student-name">
                                                                            {student.fullName}
                                                                        </span>
                                                                        <span className={`sf-badge-mini ${student.isCustom ? 'custom' : 'default'}`}>
                                                                            {student.isCustom ? 'Custom' : 'Class Default'}
                                                                        </span>
                                                                        <span className="sf-custom-student-total">
                                                                            Total: ₹{student.totalAmount.toLocaleString('en-IN')}
                                                                            {student.amountPaid > 0
                                                                                ? ` • Paid: ₹${student.amountPaid.toLocaleString('en-IN')}`
                                                                                : ''}
                                                                        </span>
                                                                    </div>
                                                                    <div className="sf-breakdown-chips">
                                                                        {ANCILLARY_ITEMS.filter(
                                                                            (ai) => student.breakdown[ai.key] > 0
                                                                        ).map((ai) => (
                                                                            <span key={ai.key} className={`sf-chip ${student.isCustom ? 'warm' : ''}`}>
                                                                                {ai.icon} {ai.shortLabel}: ₹
                                                                                {student.breakdown[
                                                                                    ai.key
                                                                                ].toLocaleString('en-IN')}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                                <div className="sf-row-actions">
                                                                    <button
                                                                        type="button"
                                                                        className="sf-action-edit"
                                                                        onClick={() =>
                                                                            handleEditStudentStructure(
                                                                                item.classId,
                                                                                student.studentId,
                                                                                'items'
                                                                            )
                                                                        }
                                                                    >
                                                                        <Pencil size={13} />
                                                                        <span>Edit</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="sf-action-delete"
                                                                        onClick={() =>
                                                                            setConfirmAction({
                                                                                kind: 'delete_items_student',
                                                                                classId: item.classId,
                                                                                className: item.className,
                                                                                student,
                                                                                hasClassDefault: item.hasClassDefault,
                                                                                classBreakdown: item.classBreakdown,
                                                                                classItemTotal: item.classItemTotal
                                                                            })
                                                                        }
                                                                    >
                                                                        <Trash2 size={13} />
                                                                        <span>Delete</span>
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Apple-Style Confirmation Modal */}
            {confirmAction && (
                <div
                    className="sf-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onClick={() => !deleting && setConfirmAction(null)}
                >
                    <div className="sf-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="sf-modal-header">
                            <h3>
                                {confirmAction.kind === 'reset'
                                    ? 'Reset Fee Fields?'
                                    : confirmAction.kind === 'delete_academic_class' ||
                                        confirmAction.kind === 'delete_items_class'
                                        ? `Delete ${confirmAction.className} Class Fee?`
                                        : `Delete Fee for ${confirmAction.student.fullName}?`}
                            </h3>
                            <button
                                type="button"
                                className="sf-modal-close"
                                onClick={() => !deleting && setConfirmAction(null)}
                                aria-label="Close modal"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <p className="sf-modal-body">
                            {confirmAction.kind === 'reset' &&
                                'All fee inputs currently in the editor will be cleared to ₹0. This will not change published structures until you click Publish.'}

                            {confirmAction.kind === 'delete_academic_class' && (
                                <>
                                    Class-wide default academic fee: <strong>₹{confirmAction.totalAmount.toLocaleString('en-IN')}</strong> ({confirmAction.assignedCount} student fee records in {confirmAction.className}).{' '}
                                    {confirmAction.totalPaidInClass > 0 && (
                                        <span className="sf-modal-warning">
                                            Warning: ₹{confirmAction.totalPaidInClass.toLocaleString('en-IN')} has already been paid by students in this class.{' '}
                                        </span>
                                    )}
                                    Delete both the class default and all students&apos; fee records, or remove only the class default template.
                                </>
                            )}

                            {confirmAction.kind === 'delete_items_class' && (
                                <>
                                    Class-wide default item fees: <strong>₹{confirmAction.totalAmount.toLocaleString('en-IN')}</strong> ({confirmAction.assignedCount} student item fee records in {confirmAction.className}).{' '}
                                    {confirmAction.totalPaidInClass > 0 && (
                                        <span className="sf-modal-warning">
                                            Warning: ₹{confirmAction.totalPaidInClass.toLocaleString('en-IN')} has already been paid toward item fees in this class.{' '}
                                        </span>
                                    )}
                                    Delete both the class item default and all students&apos; item fee records, or remove only the class default template.
                                </>
                            )}

                            {confirmAction.kind === 'delete_academic_student' && (
                                <>
                                    Assigned total: <strong>₹{confirmAction.student.totalAmount.toLocaleString('en-IN')}</strong>.{' '}
                                    {confirmAction.student.amountPaid > 0 && (
                                        <span className="sf-modal-warning">
                                            Warning: ₹{confirmAction.student.amountPaid.toLocaleString('en-IN')} has already been paid by this student.{' '}
                                        </span>
                                    )}
                                    {confirmAction.student.isCustom && confirmAction.classFee
                                        ? `You can revert this student to the ${confirmAction.className} class default (₹${confirmAction.classFeeTotal.toLocaleString('en-IN')}) or delete their fee record completely.`
                                        : 'This will delete their academic fee record for the current academic year.'}
                                </>
                            )}

                            {confirmAction.kind === 'delete_items_student' && (
                                <>
                                    Assigned item fees total: <strong>₹{confirmAction.student.totalAmount.toLocaleString('en-IN')}</strong>.{' '}
                                    {confirmAction.student.amountPaid > 0 && (
                                        <span className="sf-modal-warning">
                                            Warning: ₹{confirmAction.student.amountPaid.toLocaleString('en-IN')} has already been paid toward item fees.{' '}
                                        </span>
                                    )}
                                    {confirmAction.student.isCustom && confirmAction.hasClassDefault
                                        ? `You can revert this student to the ${confirmAction.className} class item default (₹${confirmAction.classItemTotal.toLocaleString('en-IN')}) or delete their item fee records completely.`
                                        : 'This will delete their ancillary item fee records for the current academic year.'}
                                </>
                            )}
                        </p>

                        <div className="sf-modal-actions">
                            <button
                                type="button"
                                className="sf-btn-secondary"
                                onClick={() => setConfirmAction(null)}
                                disabled={deleting}
                            >
                                Cancel
                            </button>

                            {(confirmAction.kind === 'delete_academic_class' ||
                                confirmAction.kind === 'delete_items_class') && (
                                <button
                                    type="button"
                                    className="sf-btn-revert"
                                    onClick={() => executeConfirmAction('default_only')}
                                    disabled={deleting}
                                >
                                    {deleting ? 'Applying...' : 'Delete Default Only'}
                                </button>
                            )}

                            {((confirmAction.kind === 'delete_academic_student' &&
                                confirmAction.student.isCustom &&
                                confirmAction.classFee) ||
                                (confirmAction.kind === 'delete_items_student' &&
                                    confirmAction.student.isCustom &&
                                    confirmAction.hasClassDefault)) && (
                                <button
                                    type="button"
                                    className="sf-btn-revert"
                                    onClick={() => executeConfirmAction('revert')}
                                    disabled={deleting}
                                >
                                    {deleting ? 'Applying...' : 'Revert to Class Default'}
                                </button>
                            )}

                            <button
                                type="button"
                                className={confirmAction.kind === 'reset' ? 'sf-btn-primary' : 'sf-btn-danger'}
                                onClick={() => executeConfirmAction('primary')}
                                disabled={deleting}
                            >
                                {deleting
                                    ? 'Deleting...'
                                    : confirmAction.kind === 'reset'
                                        ? 'Reset Fields'
                                        : confirmAction.kind === 'delete_academic_class' ||
                                            confirmAction.kind === 'delete_items_class'
                                            ? 'Delete Class & Students'
                                            : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
