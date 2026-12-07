import { useParams, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { usePhotoLightbox } from '../context/PhotoLightboxContext';
import {
    XAxis,
    YAxis,
    ResponsiveContainer,
    Tooltip,
    LineChart as WebLineChart,
    Line
} from 'recharts';
import { MarksCard, type AdminMarksViewMode } from '../components/marks/MarksCard';
import { ReceiptViewModal } from '../components/shared/ReceiptViewModal';
import { getKarnatakaGradeInfoByPercent, buildKarnatakaMarksheets, compareKarnatakaExams } from '../utils/karnatakaBoard';
import {
    FileText,
    ReceiptText,
    Eye,
    EyeOff,
    Copy,
    Check,
    ArrowLeft,
    Layers,
    Package,
    ChevronDown,
    ChevronUp,
    AlertTriangle,
    CheckCircle2,
    Trash2
} from 'lucide-react';
import './StudentProfilePage.css';

interface Student {
    id: string;
    registration_number: string;
    full_name: string;
    gender?: string;
    date_of_birth?: string;
    photo_url?: string;
    parent_name?: string;
    parent_phone?: string;
    parent_email?: string;
    address?: string;
    roll_number?: string;
    classes?: {
        class_name: string;
        section: string | null;
    };
    aadhar_number?: string;
    is_first_admission?: boolean;
    past_school_name?: string;
    past_class?: string;
    login_id?: string;
    password?: string;
}

interface Mark {
    id: string;
    exam_id: string;
    marks_obtained: number;
    max_marks: number;
    grade: string;
    exams: {
        exam_name: string;
        exam_date: string;
    };
    created_at?: string;
}

interface AttendanceRecord {
    date: string;
    is_present: boolean;
}

interface EnrollmentHistory {
    id: string;
    status: string;
    class_name: string;
    year_name: string;
}

const ANCILLARY_META = [
    { key: 'uniform', label: 'School Dress / Uniform', icon: '👔' },
    { key: 'books', label: 'Books Fee', icon: '📚' },
    { key: 'van', label: 'Van / Transport Fee', icon: '🚌' },
    { key: 'tie_belt', label: 'Tie & Belt Fee', icon: '🎗️' },
    { key: 'shoes', label: 'Shoes Fee', icon: '👟' }
] as const;

const ACADEMIC_HEAD_LABELS: ReadonlyArray<{ key: string; label: string }> = [
    { key: 'admission_fee', label: 'Admission / Re-Admn.' },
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

export function StudentProfilePage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { openPhoto } = usePhotoLightbox();

    const [student, setStudent] = useState<Student | null>(null);
    const [marks, setMarks] = useState<Mark[]>([]);
    const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
    const [history, setHistory] = useState<EnrollmentHistory[]>([]);
    const [loading, setLoading] = useState(true);
    const [receipts, setReceipts] = useState<any[]>([]);
    const [loadingFees, setLoadingFees] = useState(false);
    const [currentAcademicYear, setCurrentAcademicYear] = useState<{ id: string; year_name: string } | null>(null);
    const [allStudentFees, setAllStudentFees] = useState<any[]>([]);
    const [allItemFees, setAllItemFees] = useState<any[]>([]);
    const [activeFeeSection, setActiveFeeSection] = useState<'academic' | 'items'>('academic');
    const [showAcademicBreakdown, setShowAcademicBreakdown] = useState(false);
    const [selectedReceiptIdForModal, setSelectedReceiptIdForModal] = useState<string | null>(null);
    const [showStudentPassword, setShowStudentPassword] = useState(false);
    const [copiedPassword, setCopiedPassword] = useState(false);

    // Real stats calculated from database
    const [stats, setStats] = useState({
        attendancePercent: 0,
        totalAttendanceDays: 0,
        presentDays: 0,
        absentDays: 0,
        totalMarks: 0,
        maxMarks: 0,
        rank: 0,
        level: 1,
    });

    const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
    const [marksCardViewMode, setMarksCardViewMode] = useState<AdminMarksViewMode>('exam');

    useEffect(() => {
        if (id) {
            fetchStudentData(id);
            fetchMarks(id);
            fetchAttendance(id);
            fetchHistory(id);
            fetchStudentBillingData(id);
        }
    }, [id]);

    const fetchHistory = async (studentId: string) => {
        try {
            const { data, error } = await supabase
                .from('student_enrollment_history')
                .select(`
                    id, 
                    status,
                    classes (class_name),
                    academic_years (year_name, start_date)
                `)
                .eq('student_id', studentId)
                .order('academic_years(start_date)', { ascending: false });

            if (error) throw error;

            const formatted = data?.map((h: any) => ({
                id: h.id,
                status: h.status,
                class_name: h.classes?.class_name || 'N/A',
                year_name: h.academic_years?.year_name || 'Unknown Year'
            })) || [];

            setHistory(formatted);
        } catch (err) {
            console.error('Error fetching history:', err);
        }
    };

    const fetchStudentBillingData = async (studentId: string) => {
        setLoadingFees(true);
        try {
            const [yearRes, studentFeesRes, itemFeesRes, receiptsRes] = await Promise.all([
                supabase
                    .from('academic_years')
                    .select('id, year_name')
                    .eq('is_current', true)
                    .maybeSingle(),
                supabase
                    .from('student_fees')
                    .select('*, academic_years(id, year_name, is_current, start_date)')
                    .eq('student_id', studentId),
                supabase
                    .from('student_item_fees')
                    .select('*, academic_years(id, year_name, is_current, start_date)')
                    .eq('student_id', studentId),
                supabase
                    .from('fee_receipts')
                    .select('*, academic_years(id, year_name, is_current)')
                    .eq('student_id', studentId)
                    .or('is_cancelled.is.null,is_cancelled.eq.false')
                    .order('receipt_date', { ascending: false })
                    .order('created_at', { ascending: false })
            ]);

            setCurrentAcademicYear(yearRes.data || null);
            setAllStudentFees(studentFeesRes.data || []);
            setAllItemFees(itemFeesRes.data || []);
            setReceipts(receiptsRes.data || []);
        } catch (err) {
            console.error('Error fetching student billing data:', err);
        } finally {
            setLoadingFees(false);
        }
    };

    // Fetch real student data from database
    const fetchStudentData = async (studentId: string) => {
        try {
            const { data, error } = await supabase
                .from('students')
                .select(`
          *,
          classes (class_name, section)
        `)
                .eq('id', studentId)
                .single();

            if (error) throw error;
            setStudent(data);
        } catch (err) {
            console.error('Error fetching student:', err);
        } finally {
            setLoading(false);
        }
    };

    // Fetch real marks from database
    const fetchMarks = async (studentId: string) => {
        try {
            const { data, error } = await supabase
                .from('marks')
                .select(`
          *,
          subjects (subject_name),
          exams (exam_name, exam_type, exam_date)
        `)
                .eq('student_id', studentId)
                .order('created_at', { ascending: false });

            if (error) throw error;
            setMarks(data || []);

            // Calculate total marks
            const total = data?.reduce((sum, m) => sum + m.marks_obtained, 0) || 0;
            const max = data?.reduce((sum, m) => sum + (m.max_marks || 100), 0) || 0;

            setStats((prev) => ({
                ...prev,
                totalMarks: total,
                maxMarks: max,
                level: Math.floor(total / 100) + 1,
            }));
        } catch (err) {
            console.error('Error fetching marks:', err);
        }
    };

    // Fetch real attendance from database
    const fetchAttendance = async (studentId: string) => {
        try {
            const { data, error } = await supabase
                .from('student_attendance')
                .select('date, is_present')
                .eq('student_id', studentId)
                .order('date', { ascending: false });

            if (error) throw error;
            setAttendance(data || []);

            // Calculate attendance percentage
            const totalDays = data?.length || 0;
            const presentDays = data?.filter((a) => a.is_present === true).length || 0;
            const absentDays = data?.filter((a) => a.is_present === false).length || 0;
            const attendancePercent = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;

            setStats((prev) => ({
                ...prev,
                attendancePercent,
                totalAttendanceDays: totalDays,
                presentDays,
                absentDays,
            }));
        } catch (err) {
            console.error('Error fetching attendance:', err);
        }
    };

    const getDatesForCurrentWeek = () => {
        const today = new Date();
        const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const day = base.getDay(); // 0 is Sunday, 1 is Monday, etc.
        const diff = base.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(base);
        monday.setDate(diff);
        const dates = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(monday);
            d.setDate(monday.getDate() + i);
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            dates.push(`${yyyy}-${mm}-${dd}`);
        }
        return dates;
    };

    const getWeeklyAttendanceStatus = () => {
        const weekDates = getDatesForCurrentWeek();
        return weekDates.map((dateStr, index) => {
            const dayName = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index];
            const record = attendance.find(a => String(a.date || '').slice(0, 10) === dateStr);
            return {
                day: dayName,
                date: dateStr,
                status: record ? (record.is_present ? 'Present' : 'Absent') : 'Unmarked'
            };
        });
    };

    const getMonthlyMarksData = () => {
        const monthlyStats: Record<string, { totalMarks: number, maxMarks: number }> = {};
        
        for (let i = 5; i >= 0; i--) {
            const d = new Date();
            d.setMonth(d.getMonth() - i);
            const monthName = d.toLocaleString('default', { month: 'short' });
            monthlyStats[monthName] = { totalMarks: 0, maxMarks: 0 };
        }
        
        marks.forEach(record => {
            const monthName = new Date(record.exams?.exam_date || record.created_at || '').toLocaleString('default', { month: 'short' });
            if (monthlyStats[monthName]) {
                monthlyStats[monthName].totalMarks += record.marks_obtained;
                monthlyStats[monthName].maxMarks += record.max_marks || 100;
            }
        });
        
        return Object.entries(monthlyStats).map(([month, stats]) => ({
            month,
            percentage: stats.maxMarks > 0 ? Math.round((stats.totalMarks / stats.maxMarks) * 100) : 84
        }));
    };



    if (loading) {
        return (
            <div style={{ padding: '80px 20px', textAlign: 'center' }}>
                <p>Loading student profile...</p>
            </div>
        );
    }

    if (!student) {
        return (
            <div style={{ padding: '80px 20px', textAlign: 'center' }}>
                <h2>Student Not Found</h2>
                <button
                    onClick={() => navigate('/students')}
                    style={{
                        marginTop: '16px',
                        padding: '10px 20px',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#0071E3',
                        color: '#fff',
                        cursor: 'pointer',
                        fontWeight: '600',
                    }}
                >
                    ← Go Back
                </button>
            </div>
        );
    }

    return (
        <div
            className="student-profile-page-container"
            style={{
                minHeight: '100vh',
                background: 'linear-gradient(180deg, #4ECDC4 0%, #44A08D 100%)',
                padding: '0 0 80px 0',
                fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
            }}
        >
            <div className="no-print">
                {/* Header */}
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '48px 20px 20px 20px',
                }}
            >
                <button
                    onClick={() => navigate('/students')}
                    style={{
                        width: '44px',
                        height: '44px',
                        background: '#fff',
                        border: 'none',
                        borderRadius: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                        transition: 'transform 0.15s ease, background-color 0.15s ease',
                    }}
                    title="Go back"
                    aria-label="Go back"
                >
                    <ArrowLeft size={20} color="#1D1D1F" />
                </button>
                <button
                    onClick={() => navigate(`/students/${id}/edit`)}
                    style={{
                        padding: '10px 18px',
                        background: '#ffffff',
                        border: 'none',
                        borderRadius: '12px',
                        fontSize: '14px',
                        fontWeight: '600',
                        color: '#1D1D1F',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    }}
                >
                    <span>✏️ Edit Profile</span>
                </button>
            </div>
            {/* Profile Photo & Name */}
            <div style={{ textAlign: 'center', padding: '20px' }}>
                <div
                    onClick={() => {
                        if (student) {
                            openPhoto({
                                photoUrl: student.photo_url,
                                title: student.full_name,
                                subtitle: `${student.registration_number} • ${student.classes?.class_name || ''}`,
                                badge: student.gender || undefined
                            });
                        }
                    }}
                    style={{
                        width: '120px',
                        height: '120px',
                        borderRadius: '50%',
                        background: student.photo_url
                            ? `url(${student.photo_url}) center/cover`
                            : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                        border: '4px solid #fff',
                        margin: '0 auto 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                        fontSize: '48px',
                        fontWeight: '700',
                        cursor: 'pointer',
                        transition: 'transform 0.15s, box-shadow 0.15s',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.15)'
                    }}
                    title="Click to view full photo (WhatsApp style)"
                    onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                >
                    {!student.photo_url && student.full_name.charAt(0).toUpperCase()}
                </div>

                <h1
                    style={{
                        fontSize: '24px',
                        fontWeight: '700',
                        color: '#fff',
                        margin: '0 0 4px 0',
                    }}
                >
                    {student.full_name}
                </h1>
                <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.8)', margin: 0 }}>
                    {student.parent_email || student.registration_number}
                </p>

                {/* Stats Row */}
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'center',
                        gap: '40px',
                        marginTop: '20px',
                    }}
                >
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '20px', fontWeight: '700', color: '#fff' }}>
                            {stats.attendancePercent}%
                        </div>
                        <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)' }}>
                            Attendance
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '16px' }}>
                    <span
                        onClick={() => navigate(`/students/${id}/report-card`)}
                        style={{
                            display: 'inline-block',
                            padding: '8px 24px',
                            background: '#44A08D',
                            borderRadius: '12px',
                            color: '#fff',
                            fontSize: '14px',
                            fontWeight: '700',
                            cursor: 'pointer',
                        }}
                    >
                        Report Card
                    </span>
                </div>
            </div>

            {/* Stats Cards */}
            <div
                style={{
                    padding: '0 20px',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '12px',
                    marginBottom: '20px',
                }}
            >
                {/* Total Marks Card */}
                <div
                    style={{
                        background: '#fff',
                        borderRadius: '16px',
                        padding: '20px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    }}
                >
                    <div style={{ fontSize: '32px', marginBottom: '8px' }}>⭐</div>
                    <div style={{ fontSize: '24px', fontWeight: '700', color: '#262626' }}>
                        {stats.totalMarks}
                    </div>
                    <div style={{ fontSize: '13px', color: '#8E8E8E' }}>Total Marks</div>
                </div>

                {/* Class Card */}
                <div
                    style={{
                        background: '#fff',
                        borderRadius: '16px',
                        padding: '20px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    }}
                >
                    <div style={{ fontSize: '32px', marginBottom: '8px' }}>👣</div>
                    <div style={{ fontSize: '18px', fontWeight: '700', color: '#262626' }}>
                        {student.classes?.class_name || 'N/A'}
                    </div>
                    <div style={{ fontSize: '13px', color: '#8E8E8E' }}>Current Class</div>
                </div>
            </div>

            {/* Redesigned Weekly Attendance Card */}
            <div
                style={{
                    background: '#fff',
                    borderRadius: '16px',
                    padding: '24px',
                    margin: '0 20px 20px 20px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
                    <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#1D1D1F', margin: 0 }}>
                        Weekly Attendance
                    </h3>
                    <div style={{ padding: '6px 14px', background: 'rgba(52,199,89,0.12)', borderRadius: '20px', color: '#34C759', fontSize: '14px', fontWeight: '700' }}>
                        {stats.attendancePercent}% Average
                    </div>
                </div>

                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        marginBottom: '20px',
                    }}
                >
                    {getWeeklyAttendanceStatus().map((day) => {
                        let pillBg = '#F3F4F6';
                        let borderStyle = '1px solid #E5E7EB';
                        
                        if (day.status === 'Present') {
                            pillBg = '#10B981';
                            borderStyle = '1px solid #059669';
                        } else if (day.status === 'Absent') {
                            pillBg = '#EF4444';
                            borderStyle = '1px solid #DC2626';
                        }
                        
                        return (
                            <div
                                key={day.date}
                                style={{
                                    flex: 1,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: '6px',
                                }}
                            >
                                <div
                                    style={{
                                        width: '100%',
                                        height: '48px',
                                        borderRadius: '24px',
                                        backgroundColor: pillBg,
                                        border: borderStyle,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        transition: 'all 0.2s',
                                    }}
                                >
                                    {day.status === 'Present' && <span style={{ color: '#fff', fontSize: '14px' }}>✓</span>}
                                    {day.status === 'Absent' && <span style={{ color: '#fff', fontSize: '14px' }}>✗</span>}
                                </div>
                                <span style={{ fontSize: '12px', fontWeight: '600', color: '#6B7280' }}>
                                    {day.day}
                                </span>
                            </div>
                        );
                    })}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
                    <div style={{ background: 'rgba(52,199,89,0.08)', borderRadius: '14px', padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '20px', fontWeight: '800', color: '#34C759' }}>{stats.presentDays}</div>
                        <div style={{ fontSize: '12px', color: '#34C759', marginTop: '2px', fontWeight: '600' }}>Presents</div>
                    </div>
                    <div style={{ background: 'rgba(255,59,48,0.08)', borderRadius: '14px', padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '20px', fontWeight: '800', color: '#FF3B30' }}>{stats.absentDays}</div>
                        <div style={{ fontSize: '12px', color: '#FF3B30', marginTop: '2px', fontWeight: '600' }}>Absents</div>
                    </div>
                </div>
            </div>

            {/* Redesigned Stock-Market Style Academic Marks Card */}
            {marks.length > 0 && (() => {
                const monthlyMarks = getMonthlyMarksData();
                const isUpTrend = monthlyMarks.length > 1
                    ? monthlyMarks[monthlyMarks.length - 1].percentage >= monthlyMarks[monthlyMarks.length - 2].percentage
                    : true;
                const trendColor = isUpTrend ? '#10B981' : '#EF4444';
                
                return (
                    <div
                        style={{
                            background: '#000000',
                            borderRadius: '16px',
                            padding: '24px',
                            margin: '0 20px 24px 20px',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                        }}
                    >
                        <div style={{ marginBottom: '16px' }}>
                            <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#FFF', margin: 0 }}>
                                📈 Academic Marks Progress
                            </h3>
                            <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.4)', margin: '4px 0 0 0' }}>
                                Monthly average marks progress (Last 6 Months)
                            </p>
                        </div>
                        <div style={{ height: '160px', width: '100%' }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <WebLineChart data={monthlyMarks} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }} />
                                    <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }} tickFormatter={(val) => `${val}%`} />
                                    <Tooltip contentStyle={{ background: '#1A1A1A', border: 'none', borderRadius: '8px', color: '#FFF' }} />
                                    <Line type="monotone" dataKey="percentage" stroke={trendColor} strokeWidth={3} dot={{ fill: '#FFF', r: 4 }} activeDot={{ r: 6 }} />
                                </WebLineChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                );
            })()}

            {/* Marks Cards */}
            {
                marks.length > 0 && (() => {
                    const { sa2Marksheet: profileSa2 } = buildKarnatakaMarksheets(
                        marks.map((m: any) => ({
                            id: m.id,
                            subject_id: m.subject_id,
                            subject_name: m.subjects?.subject_name || m.subject_id || 'Subject',
                            marks_obtained: Number(m.marks_obtained) || 0,
                            max_marks: Number(m.max_marks) > 0 ? Number(m.max_marks) : 100,
                            exam_name: m.exams?.exam_name || '',
                            exam_type: m.exams?.exam_type || '',
                        }))
                    );
                    return (
                    <div style={{ padding: '0 20px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                            <h3
                                style={{
                                    fontSize: '18px',
                                    fontWeight: '700',
                                    color: '#fff',
                                    margin: 0,
                                }}
                            >
                                Recent Exam Results
                            </h3>
                        </div>

                        {(() => {
                            const examGroups = new Map();
                            marks.forEach(m => {
                                if (!examGroups.has(m.exam_id)) {
                                    examGroups.set(m.exam_id, {
                                        exam_id: m.exam_id,
                                        exam_name: m.exams?.exam_name || 'Exam',
                                        exam_date: m.exams?.exam_date,
                                        totalObtained: 0,
                                        totalMax: 0
                                    });
                                }
                                const group = examGroups.get(m.exam_id);
                                group.totalObtained += m.marks_obtained;
                                group.totalMax += m.max_marks || 100;
                            });

                            return (
                                <>
                                    {Array.from(examGroups.values())
                                        .sort(compareKarnatakaExams)
                                        .map((group) => {
                                        const percentage = group.totalMax > 0 ? Math.round((group.totalObtained / group.totalMax) * 100) : 0;
                                        const gradeInfo = getKarnatakaGradeInfoByPercent(percentage);
                                        const grade = gradeInfo.grade;

                                        return (
                                            <div
                                                key={group.exam_id}
                                                onClick={() => {
                                                    setMarksCardViewMode('exam');
                                                    setSelectedExamId(group.exam_id);
                                                }}
                                                style={{
                                                    background: '#fff',
                                                    borderRadius: '16px',
                                                    padding: '24px',
                                                    marginBottom: '12px',
                                                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    cursor: 'pointer',
                                                    transition: 'transform 0.2s',
                                                }}
                                            >
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ fontSize: '18px', fontWeight: '800', color: '#1D1D1F', marginBottom: '4px' }}>
                                                        {group.exam_name}
                                                    </div>
                                                    <div style={{ fontSize: '14px', color: '#8E8E8E', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                        📅 {new Date(group.exam_date || '').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                        <span>• {group.totalObtained} / {group.totalMax}</span>
                                                        <span style={{ color: '#0071E3', fontWeight: '700' }}>[ View / Edit → ]</span>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                                    <div style={{ textAlign: 'right' }}>
                                                        <div style={{ fontSize: '28px', fontWeight: '800', color: '#0071E3' }}>
                                                            {percentage}%
                                                        </div>
                                                        <div
                                                            style={{
                                                                display: 'inline-block',
                                                                padding: '4px 12px',
                                                                background: gradeInfo.bg,
                                                                borderRadius: '12px',
                                                                color: gradeInfo.text,
                                                                fontSize: '12px',
                                                                fontWeight: '700',
                                                                marginTop: '4px',
                                                                textTransform: 'uppercase'
                                                            }}
                                                        >
                                                            Grade {grade}
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        title={`Delete ${group.exam_name} marks`}
                                                        onClick={async (e) => {
                                                            e.stopPropagation();
                                                            if (!student) return;
                                                            if (!window.confirm(`Delete all "${group.exam_name}" marks for ${student.full_name}?`)) return;
                                                            const { error } = await supabase
                                                                .from('marks')
                                                                .delete()
                                                                .eq('student_id', student.id)
                                                                .eq('exam_id', group.exam_id);
                                                            if (error) {
                                                                alert('Failed to delete marks.');
                                                                return;
                                                            }
                                                            const { count } = await supabase
                                                                .from('marks')
                                                                .select('id', { count: 'exact', head: true })
                                                                .eq('exam_id', group.exam_id);
                                                            if (count === 0) {
                                                                await supabase.from('exams').delete().eq('id', group.exam_id);
                                                            }
                                                            await fetchMarks(student.id);
                                                        }}
                                                        style={{
                                                            background: '#FEF2F2',
                                                            border: '1px solid #FECACA',
                                                            color: '#DC2626',
                                                            borderRadius: '10px',
                                                            padding: '10px',
                                                            cursor: 'pointer',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                        }}
                                                    >
                                                        <Trash2 size={18} />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {/* Separate Annual Marks Card (generated once SA2 marks exist) */}
                                    {profileSa2 && (
                                        <div
                                            onClick={() => {
                                                setMarksCardViewMode('annual');
                                                setSelectedExamId(marks[0].exam_id);
                                            }}
                                            style={{
                                                background: '#ECFDF5',
                                                borderRadius: '16px',
                                                padding: '24px',
                                                marginBottom: '12px',
                                                border: '1.5px solid #A7F3D0',
                                                boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                cursor: 'pointer',
                                                transition: 'transform 0.2s',
                                            }}
                                        >
                                            <div style={{ flex: 1 }}>
                                                <div style={{ fontSize: '18px', fontWeight: '800', color: '#065F46', marginBottom: '4px' }}>
                                                    Annual Marks Card
                                                </div>
                                                <div style={{ fontSize: '14px', color: '#047857', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    Total Final Marks: {profileSa2.grandTotal} / {profileSa2.grandMax}
                                                    <span style={{ color: '#059669', fontWeight: '700' }}>[ View Card → ]</span>
                                                </div>
                                            </div>
                                            <div style={{ textAlign: 'right' }}>
                                                <div style={{ fontSize: '28px', fontWeight: '800', color: '#059669' }}>
                                                    {profileSa2.percentage}%
                                                </div>
                                                <div
                                                    style={{
                                                        display: 'inline-block',
                                                        padding: '4px 12px',
                                                        background: profileSa2.gradeInfo.bg,
                                                        borderRadius: '12px',
                                                        color: profileSa2.gradeInfo.text,
                                                        fontSize: '12px',
                                                        fontWeight: '700',
                                                        marginTop: '4px',
                                                        textTransform: 'uppercase',
                                                    }}
                                                >
                                                    Grade {profileSa2.gradeInfo.grade}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                    </div>
                    );
                })()
            }

            {/* Account Credentials Section (Admin View) */}
            <div style={{ padding: '0 20px 20px 20px' }}>
                <h3
                    style={{
                        fontSize: '18px',
                        fontWeight: '700',
                        color: '#fff',
                        marginBottom: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                    }}
                >
                    🔐 Account & Login Credentials
                </h3>

                <div
                    style={{
                        background: '#fff',
                        borderRadius: '16px',
                        padding: '20px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    }}
                >
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px' }}>
                        <div>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Student Login ID
                            </div>
                            <div style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span>{student.login_id || student.registration_number}</span>
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                                Used to sign into mobile & web portals
                            </div>
                        </div>

                        <div>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Student Password
                            </div>
                            <div style={{ fontSize: '16px', fontWeight: '700', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span style={{ fontFamily: showStudentPassword ? 'inherit' : 'monospace', letterSpacing: showStudentPassword ? 'normal' : '2px' }}>
                                    {showStudentPassword ? (student.password || '123456') : '••••••••'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowStudentPassword(!showStudentPassword)}
                                    style={{
                                        background: '#F1F5F9',
                                        border: '1px solid #E2E8F0',
                                        borderRadius: '8px',
                                        padding: '4px 10px',
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px',
                                        fontSize: '12px',
                                        color: '#2563EB',
                                        fontWeight: '600',
                                    }}
                                    title={showStudentPassword ? 'Hide Password' : 'Show Password'}
                                >
                                    {showStudentPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                                    <span>{showStudentPassword ? 'Hide' : 'View'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        navigator.clipboard.writeText(student.password || '123456');
                                        setCopiedPassword(true);
                                        setTimeout(() => setCopiedPassword(false), 2000);
                                    }}
                                    style={{
                                        background: '#F1F5F9',
                                        border: '1px solid #E2E8F0',
                                        borderRadius: '8px',
                                        padding: '4px 10px',
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px',
                                        fontSize: '12px',
                                        color: copiedPassword ? '#10B981' : '#64748B',
                                        fontWeight: '600',
                                    }}
                                    title="Copy Password"
                                >
                                    {copiedPassword ? <Check size={14} /> : <Copy size={14} />}
                                    <span>{copiedPassword ? 'Copied' : 'Copy'}</span>
                                </button>
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                                Default is 123456 if not modified
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Student Details */}
            <div style={{ padding: '20px' }}>
                <h3
                    style={{
                        fontSize: '18px',
                        fontWeight: '700',
                        color: '#fff',
                        marginBottom: '12px',
                    }}
                >
                    Personal Information
                </h3>

                <div
                    style={{
                        background: '#fff',
                        borderRadius: '16px',
                        padding: '20px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    }}
                >
                    <div style={{ marginBottom: '16px' }}>
                        <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                            Registration Number
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                            {student.registration_number}
                        </div>
                    </div>

                    {student.date_of_birth && (
                        <div style={{ marginBottom: '16px' }}>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Date of Birth
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                                {new Date(student.date_of_birth).toLocaleDateString()}
                            </div>
                        </div>
                    )}

                    {student.parent_name && (
                        <div style={{ marginBottom: '16px' }}>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Parent Name
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                                {student.parent_name}
                            </div>
                        </div>
                    )}

                    {student.parent_phone && (
                        <div style={{ marginBottom: '16px' }}>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Parent Phone
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                                {student.parent_phone}
                            </div>
                        </div>
                    )}

                    {student.address && (
                        <div style={{ marginBottom: '16px' }}>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Address
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                                {student.address}
                            </div>
                        </div>
                    )}

                    {student.aadhar_number && (
                        <div style={{ marginBottom: '16px', paddingTop: '16px', borderTop: '1px solid #F0F0F0' }}>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Aadhar Number
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                                {student.aadhar_number}
                            </div>
                        </div>
                    )}

                    <div style={{ marginBottom: '16px' }}>
                        <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                            Admission Type
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                            {student.is_first_admission ? 'First School Admission' : 'Transfer Student'}
                        </div>
                    </div>

                    {!student.is_first_admission && student.past_school_name && (
                        <div style={{ marginBottom: '16px' }}>
                            <div style={{ fontSize: '13px', color: '#8E8E8E', marginBottom: '4px' }}>
                                Past School Information
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#262626' }}>
                                {student.past_school_name}
                                {student.past_class ? ` (From ${student.past_class})` : ''}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Billing & Fee History Card (Dynamic Academic + Items Sections) */}
            {(() => {
                const activeYearId = currentAcademicYear?.id;

                const academicReceipts = receipts.filter(
                    (r) => !r.receipt_type || r.receipt_type === 'academic'
                );
                const itemReceipts = receipts.filter((r) => r.receipt_type === 'item');

                const currentAcademicFeeRow =
                    allStudentFees.find((sf) =>
                        activeYearId ? sf.academic_year_id === activeYearId : sf.academic_years?.is_current
                    ) || null;

                const previousAcademicFeeRows = allStudentFees
                    .filter((sf) =>
                        activeYearId ? sf.academic_year_id !== activeYearId : !sf.academic_years?.is_current
                    )
                    .sort((a, b) => {
                        const da = a.academic_years?.start_date || '';
                        const db = b.academic_years?.start_date || '';
                        return db.localeCompare(da);
                    });

                const previousYearDueTotal = previousAcademicFeeRows.reduce(
                    (sum, row) => sum + Math.max(0, Number(row.amount_pending) || 0),
                    0
                );

                const currentYearAcademicReceiptsSum = academicReceipts
                    .filter((r) => !activeYearId || r.academic_year_id === activeYearId)
                    .reduce((sum, r) => sum + (Number(r.amount_paid) || 0), 0);

                const currentAcademicTotal = Number(currentAcademicFeeRow?.total_amount) || 0;
                const currentAcademicPaid = currentAcademicFeeRow
                    ? Number(currentAcademicFeeRow.amount_paid) || 0
                    : currentYearAcademicReceiptsSum;
                const currentAcademicPending = currentAcademicFeeRow
                    ? Math.max(
                          0,
                          Number(
                              currentAcademicFeeRow.amount_pending ??
                                  currentAcademicTotal - currentAcademicPaid
                          )
                      )
                    : 0;

                const totalAcademicDueAllYears = currentAcademicPending + previousYearDueTotal;

                // Ancillary Items (Current Year + Any Past Item Dues)
                const currentItemFeeRows = allItemFees.filter((row) =>
                    activeYearId ? row.academic_year_id === activeYearId : row.academic_years?.is_current
                );
                const previousItemDueTotal = allItemFees
                    .filter((row) =>
                        activeYearId ? row.academic_year_id !== activeYearId : !row.academic_years?.is_current
                    )
                    .reduce((sum, row) => sum + Math.max(0, Number(row.amount_pending) || 0), 0);

                const itemBreakdown = ANCILLARY_META.map((meta) => {
                    const row = currentItemFeeRows.find((r) => r.item_type === meta.key);
                    const receiptsForItemSum = itemReceipts
                        .filter(
                            (r) =>
                                r.item_type === meta.key &&
                                (!activeYearId || r.academic_year_id === activeYearId)
                        )
                        .reduce((sum, r) => sum + (Number(r.amount_paid) || 0), 0);

                    const total = Number(row?.amount_total) || 0;
                    const paid = row ? Number(row.amount_paid) || 0 : receiptsForItemSum;
                    const pending = row ? Math.max(0, Number(row.amount_pending ?? total - paid)) : 0;

                    return {
                        ...meta,
                        hasRow: !!row,
                        total,
                        paid,
                        pending
                    };
                });

                const itemsTotalAssigned = itemBreakdown.reduce((sum, i) => sum + i.total, 0);
                const itemsTotalPaid = itemBreakdown.reduce((sum, i) => sum + i.paid, 0);
                const itemsTotalPending = itemBreakdown.reduce((sum, i) => sum + i.pending, 0) + previousItemDueTotal;

                const totalCollectedAll = receipts.reduce(
                    (sum, r) => sum + (Number(r.amount_paid) || 0),
                    0
                );
                const totalPendingAll = totalAcademicDueAllYears + itemsTotalPending;

                const configuredAcademicHeads = currentAcademicFeeRow
                    ? ACADEMIC_HEAD_LABELS.filter(
                          (h) => (Number(currentAcademicFeeRow[h.key]) || 0) > 0
                      )
                    : [];

                return (
                    <div style={{ padding: '0 20px', marginTop: '20px', marginBottom: '20px' }}>
                        <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#fff', marginBottom: '12px' }}>
                            💳 Billing & Fee History
                        </h3>
                        <div className="sp-fees-card">
                            <div className="sp-fees-top">
                                <div className="sp-overall-pills">
                                    <span className="sp-summary-pill collected">
                                        Total Collected: ₹{totalCollectedAll.toLocaleString('en-IN')}
                                    </span>
                                    <span className={`sp-summary-pill ${totalPendingAll > 0 ? 'due' : 'clear'}`}>
                                        {totalPendingAll > 0
                                            ? `Total Due: ₹${totalPendingAll.toLocaleString('en-IN')}`
                                            : 'All Dues Cleared'}
                                    </span>
                                </div>
                            </div>

                            {/* Apple Segmented Control: Academic Fees vs 5 Ancillary Items */}
                            <div className="sp-segmented" role="tablist" aria-label="Student Fee Categories">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeFeeSection === 'academic'}
                                    className={`sp-seg-btn ${activeFeeSection === 'academic' ? 'active' : ''}`}
                                    onClick={() => setActiveFeeSection('academic')}
                                >
                                    <Layers size={16} />
                                    <span>Academic Fees</span>
                                    <span
                                        className={`sp-seg-badge ${
                                            totalAcademicDueAllYears > 0
                                                ? 'due'
                                                : currentAcademicTotal > 0 || academicReceipts.length > 0
                                                    ? 'clear'
                                                    : 'neutral'
                                        }`}
                                    >
                                        {totalAcademicDueAllYears > 0
                                            ? `Due ₹${totalAcademicDueAllYears.toLocaleString('en-IN')}`
                                            : currentAcademicTotal > 0 || academicReceipts.length > 0
                                                ? 'Cleared'
                                                : '₹0'}
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeFeeSection === 'items'}
                                    className={`sp-seg-btn ${activeFeeSection === 'items' ? 'active' : ''}`}
                                    onClick={() => setActiveFeeSection('items')}
                                >
                                    <Package size={16} />
                                    <span>5 Ancillary Items</span>
                                    <span
                                        className={`sp-seg-badge ${
                                            itemsTotalPending > 0
                                                ? 'due'
                                                : itemsTotalAssigned > 0 || itemReceipts.length > 0
                                                    ? 'clear'
                                                    : 'neutral'
                                        }`}
                                    >
                                        {itemsTotalPending > 0
                                            ? `Due ₹${itemsTotalPending.toLocaleString('en-IN')}`
                                            : itemsTotalAssigned > 0 || itemReceipts.length > 0
                                                ? 'Cleared'
                                                : '₹0'}
                                    </span>
                                </button>
                            </div>

                            {loadingFees ? (
                                <div className="sp-empty-state">Loading fee records & receipts...</div>
                            ) : activeFeeSection === 'academic' ? (
                                <div>
                                    {/* Last / Previous Year Due Fees */}
                                    <div className={`sp-lastyear-box ${previousYearDueTotal > 0 ? 'has-due' : 'clear'}`}>
                                        <div className="sp-lastyear-header">
                                            <span className="sp-lastyear-title">
                                                {previousYearDueTotal > 0 ? (
                                                    <AlertTriangle size={16} />
                                                ) : (
                                                    <CheckCircle2 size={16} />
                                                )}
                                                <span>Last / Previous Academic Year Due</span>
                                            </span>
                                            <span className="sp-lastyear-amount">
                                                {previousYearDueTotal > 0
                                                    ? `₹${previousYearDueTotal.toLocaleString('en-IN')} Pending`
                                                    : '₹0 (No Previous Due)'}
                                            </span>
                                        </div>

                                        {previousAcademicFeeRows.length > 0 && (
                                            <div className="sp-lastyear-rows">
                                                {previousAcademicFeeRows.map((row) => {
                                                    const rowTotal = Number(row.total_amount) || 0;
                                                    const rowPaid = Number(row.amount_paid) || 0;
                                                    const rowPending = Math.max(0, Number(row.amount_pending) || 0);
                                                    return (
                                                        <div key={row.id} className="sp-lastyear-row">
                                                            <strong>
                                                                {row.academic_years?.year_name || 'Previous Year'}
                                                            </strong>
                                                            <span>
                                                                Total: <strong>₹{rowTotal.toLocaleString('en-IN')}</strong> •{' '}
                                                                Paid: <strong style={{ color: '#15803D' }}>₹{rowPaid.toLocaleString('en-IN')}</strong> •{' '}
                                                                Due:{' '}
                                                                <strong style={{ color: rowPending > 0 ? '#DC2626' : '#15803D' }}>
                                                                    ₹{rowPending.toLocaleString('en-IN')}
                                                                </strong>
                                                            </span>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Current Year Academic Fee */}
                                    <div className="sp-subhead">
                                        <h4>Current Academic Year Fee</h4>
                                        {currentAcademicYear?.year_name && (
                                            <span className="sp-year-chip">{currentAcademicYear.year_name}</span>
                                        )}
                                    </div>

                                    <div className="sp-metrics-grid">
                                        <div className="sp-metric-tile total">
                                            <div className="sp-metric-lbl">Current Year Total</div>
                                            <div className="sp-metric-val">
                                                ₹{currentAcademicTotal.toLocaleString('en-IN')}
                                            </div>
                                        </div>
                                        <div className="sp-metric-tile paid">
                                            <div className="sp-metric-lbl">Amount Paid</div>
                                            <div className="sp-metric-val">
                                                ₹{currentAcademicPaid.toLocaleString('en-IN')}
                                            </div>
                                        </div>
                                        <div
                                            className={`sp-metric-tile pending ${
                                                currentAcademicPending === 0 ? 'cleared' : ''
                                            }`}
                                        >
                                            <div className="sp-metric-lbl">Current Year Due</div>
                                            <div className="sp-metric-val">
                                                ₹{currentAcademicPending.toLocaleString('en-IN')}
                                            </div>
                                        </div>
                                    </div>

                                    {configuredAcademicHeads.length > 0 && (
                                        <div>
                                            <button
                                                type="button"
                                                className="sp-breakdown-toggle"
                                                onClick={() => setShowAcademicBreakdown((prev) => !prev)}
                                            >
                                                <span>
                                                    {showAcademicBreakdown
                                                        ? 'Hide Fee Heads Breakdown'
                                                        : `View ${configuredAcademicHeads.length} Configured Fee Heads`}
                                                </span>
                                                {showAcademicBreakdown ? (
                                                    <ChevronUp size={15} />
                                                ) : (
                                                    <ChevronDown size={15} />
                                                )}
                                            </button>

                                            {showAcademicBreakdown && (
                                                <div className="sp-breakdown-grid">
                                                    {configuredAcademicHeads.map((head) => (
                                                        <div key={head.key} className="sp-head-chip">
                                                            <span>{head.label}</span>
                                                            <strong>
                                                                ₹
                                                                {Number(
                                                                    currentAcademicFeeRow[head.key]
                                                                ).toLocaleString('en-IN')}
                                                            </strong>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* All Academic Receipts */}
                                    <div className="sp-subhead" style={{ marginTop: '8px' }}>
                                        <h4>All Academic Receipts ({academicReceipts.length})</h4>
                                    </div>

                                    {academicReceipts.length === 0 ? (
                                        <div className="sp-empty-state">
                                            <FileText size={28} style={{ color: '#CBD5E1' }} />
                                            <span>No academic fee receipts issued for this student yet.</span>
                                        </div>
                                    ) : (
                                        <div className="sp-receipts-list">
                                            {academicReceipts.map((receipt) => (
                                                <div key={receipt.id} className="sp-receipt-row">
                                                    <div>
                                                        <div className="sp-receipt-meta">
                                                            <span className="sp-receipt-no">
                                                                Receipt #
                                                                {String(receipt.receipt_number || 0).padStart(4, '0')}
                                                            </span>
                                                            {receipt.academic_years?.year_name && (
                                                                <span className="sp-receipt-badge year">
                                                                    {receipt.academic_years.year_name}
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`sp-receipt-badge ${
                                                                    receipt.payment_mode === 'Cash' ? 'cash' : 'online'
                                                                }`}
                                                            >
                                                                {receipt.payment_mode}
                                                            </span>
                                                        </div>
                                                        <div className="sp-receipt-sub">
                                                            Paid:{' '}
                                                            <strong>
                                                                ₹{Number(receipt.amount_paid || 0).toLocaleString('en-IN')}
                                                            </strong>{' '}
                                                            on{' '}
                                                            {new Date(receipt.receipt_date).toLocaleDateString('en-IN', {
                                                                day: 'numeric',
                                                                month: 'short',
                                                                year: 'numeric'
                                                            })}
                                                        </div>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        className="sp-view-receipt-btn"
                                                        onClick={() => setSelectedReceiptIdForModal(receipt.id)}
                                                    >
                                                        <ReceiptText size={14} />
                                                        <span>View Receipt</span>
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div>
                                    {previousItemDueTotal > 0 && (
                                        <div className="sp-lastyear-box has-due">
                                            <div className="sp-lastyear-header">
                                                <span className="sp-lastyear-title">
                                                    <AlertTriangle size={16} />
                                                    <span>Previous Year Ancillary Item Due</span>
                                                </span>
                                                <span className="sp-lastyear-amount">
                                                    ₹{previousItemDueTotal.toLocaleString('en-IN')} Pending
                                                </span>
                                            </div>
                                        </div>
                                    )}

                                    <div className="sp-subhead">
                                        <h4>Ancillary Items Summary</h4>
                                        {currentAcademicYear?.year_name && (
                                            <span className="sp-year-chip">{currentAcademicYear.year_name}</span>
                                        )}
                                    </div>

                                    <div className="sp-metrics-grid">
                                        <div className="sp-metric-tile total">
                                            <div className="sp-metric-lbl">Total Item Fees</div>
                                            <div className="sp-metric-val">
                                                ₹{itemsTotalAssigned.toLocaleString('en-IN')}
                                            </div>
                                        </div>
                                        <div className="sp-metric-tile paid">
                                            <div className="sp-metric-lbl">Items Paid</div>
                                            <div className="sp-metric-val">
                                                ₹{itemsTotalPaid.toLocaleString('en-IN')}
                                            </div>
                                        </div>
                                        <div
                                            className={`sp-metric-tile pending ${
                                                itemsTotalPending === 0 ? 'cleared' : ''
                                            }`}
                                        >
                                            <div className="sp-metric-lbl">Items Pending</div>
                                            <div className="sp-metric-val">
                                                ₹{itemsTotalPending.toLocaleString('en-IN')}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Per-Item Dynamic Breakdown */}
                                    <div className="sp-subhead">
                                        <h4>Item-Wise Status (5 Items)</h4>
                                    </div>

                                    <div className="sp-items-list">
                                        {itemBreakdown.map((item) => (
                                            <div key={item.key} className="sp-item-row">
                                                <div className="sp-item-left">
                                                    <span className="sp-item-emoji" aria-hidden="true">
                                                        {item.icon}
                                                    </span>
                                                    <span className="sp-item-name">{item.label}</span>
                                                </div>

                                                <div className="sp-item-nums">
                                                    <span>
                                                        Total: <strong>₹{item.total.toLocaleString('en-IN')}</strong>
                                                    </span>
                                                    <span>
                                                        Paid:{' '}
                                                        <strong className="green">
                                                            ₹{item.paid.toLocaleString('en-IN')}
                                                        </strong>
                                                    </span>
                                                    <span>
                                                        Pending:{' '}
                                                        <strong className={item.pending > 0 ? 'red' : 'green'}>
                                                            ₹{item.pending.toLocaleString('en-IN')}
                                                        </strong>
                                                    </span>
                                                    <span
                                                        className={`sp-status-pill ${
                                                            !item.hasRow && item.paid === 0
                                                                ? 'unassigned'
                                                                : item.pending > 0
                                                                    ? 'due'
                                                                    : 'paid'
                                                        }`}
                                                    >
                                                        {!item.hasRow && item.paid === 0
                                                            ? 'Not Assigned'
                                                            : item.pending > 0
                                                                ? 'Due'
                                                                : 'Paid'}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* All Item Receipts */}
                                    <div className="sp-subhead">
                                        <h4>All Item Receipts ({itemReceipts.length})</h4>
                                    </div>

                                    {itemReceipts.length === 0 ? (
                                        <div className="sp-empty-state">
                                            <Package size={28} style={{ color: '#CBD5E1' }} />
                                            <span>No ancillary item receipts issued for this student yet.</span>
                                        </div>
                                    ) : (
                                        <div className="sp-receipts-list">
                                            {itemReceipts.map((receipt) => {
                                                const itemMeta = ANCILLARY_META.find(
                                                    (m) => m.key === receipt.item_type
                                                );
                                                const displayNo =
                                                    receipt.item_receipt_number || receipt.receipt_number;
                                                return (
                                                    <div key={receipt.id} className="sp-receipt-row">
                                                        <div>
                                                            <div className="sp-receipt-meta">
                                                                <span className="sp-receipt-no">
                                                                    Item Receipt #{displayNo}
                                                                </span>
                                                                <span className="sp-receipt-badge item">
                                                                    {itemMeta?.icon} {itemMeta?.label || receipt.item_type}
                                                                </span>
                                                                {receipt.academic_years?.year_name && (
                                                                    <span className="sp-receipt-badge year">
                                                                        {receipt.academic_years.year_name}
                                                                    </span>
                                                                )}
                                                                <span
                                                                    className={`sp-receipt-badge ${
                                                                        receipt.payment_mode === 'Cash'
                                                                            ? 'cash'
                                                                            : 'online'
                                                                    }`}
                                                                >
                                                                    {receipt.payment_mode}
                                                                </span>
                                                            </div>
                                                            <div className="sp-receipt-sub">
                                                                Paid:{' '}
                                                                <strong>
                                                                    ₹
                                                                    {Number(receipt.amount_paid || 0).toLocaleString(
                                                                        'en-IN'
                                                                    )}
                                                                </strong>{' '}
                                                                on{' '}
                                                                {new Date(receipt.receipt_date).toLocaleDateString(
                                                                    'en-IN',
                                                                    {
                                                                        day: 'numeric',
                                                                        month: 'short',
                                                                        year: 'numeric'
                                                                    }
                                                                )}
                                                            </div>
                                                        </div>

                                                        <button
                                                            type="button"
                                                            className="sp-view-receipt-btn"
                                                            onClick={() => setSelectedReceiptIdForModal(receipt.id)}
                                                        >
                                                            <ReceiptText size={14} />
                                                            <span>View Receipt</span>
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                );
            })()}

            {/* Academic History */}
            {history.length > 0 && (
                <div style={{ padding: '0 20px', marginTop: '20px' }}>
                    <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#fff', marginBottom: '12px' }}>
                        Academic History
                    </h3>
                    <div style={{ background: '#fff', borderRadius: '16px', padding: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                        {history.map((record, index) => (
                            <div key={record.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: index < history.length - 1 ? '1px solid #F0F0F0' : 'none' }}>
                                <div>
                                    <div style={{ fontSize: '15px', fontWeight: '600', color: '#1D1D1F' }}>{record.year_name}</div>
                                    <div style={{ fontSize: '13px', color: '#8E8E8E' }}>{record.class_name}</div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center' }}>
                                    <span style={{
                                        padding: '4px 12px',
                                        borderRadius: '12px',
                                        fontSize: '12px',
                                        fontWeight: '600',
                                        backgroundColor: record.status === 'active' ? '#E8F5E9' : '#F3E5F5',
                                        color: record.status === 'active' ? '#2E7D32' : '#7B1FA2',
                                        textTransform: 'capitalize'
                                    }}>
                                        {record.status}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Marks Card Modal */}
            {selectedExamId && student && (
                <MarksCard
                    studentId={student.id}
                    examId={selectedExamId}
                    initialViewMode={marksCardViewMode}
                    onClose={() => {
                        setSelectedExamId(null);
                        setMarksCardViewMode('exam');
                    }}
                    onUpdate={() => fetchMarks(student.id)}
                />
            )}
            </div>

            {/* Reusable Receipt View Modal */}
            {selectedReceiptIdForModal && (
                <ReceiptViewModal
                    receiptId={selectedReceiptIdForModal}
                    onClose={() => setSelectedReceiptIdForModal(null)}
                />
            )}
        </div >
    );
}
