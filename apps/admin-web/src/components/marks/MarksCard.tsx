import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { usePhotoLightbox } from '../../context/PhotoLightboxContext';
import { CachedImage } from '../common/CachedImage';
import { Edit2, Save, X, Printer, Trash2, CheckCircle2, AlertTriangle, Award } from 'lucide-react';
import { buildStudentDocumentTitle } from '../../utils/printDocumentTitle';
import { executePrintWithLayout, type PrintLayoutSettings } from '../../utils/printLayout';
import { PrintOptionsModal } from '../shared/PrintOptionsModal';
import {
    buildKarnatakaMarksheets,
    compareKarnatakaExams,
    formatKarnatakaExamLabel,
    getKarnatakaGradeInfo,
    getKarnatakaPercentage,
    type RawKarnatakaMarkInput,
} from '../../utils/karnatakaBoard';

export type AdminMarksViewMode = 'exam' | 'annual';

interface MarksCardProps {
    studentId: string;
    examId: string;
    initialViewMode?: AdminMarksViewMode;
    onClose: () => void;
    onUpdate?: () => void;
}

interface SubjectMark extends RawKarnatakaMarkInput {
    exam_id: string;
    exam_date?: string | null;
    academic_year_id?: string | null;
    grade: string;
}

interface ExamTabItem {
    id: string;
    exam_name: string;
    exam_type: string | null;
    exam_date: string | null;
    academic_year_id: string | null;
}

export function MarksCard({
    studentId,
    examId,
    initialViewMode = 'exam',
    onClose,
    onUpdate,
}: MarksCardProps) {
    const { openPhoto } = usePhotoLightbox();
    const [student, setStudent] = useState<any>(null);
    const [allExams, setAllExams] = useState<ExamTabItem[]>([]);
    const [activeExamId, setActiveExamId] = useState<string>('');
    const [viewMode, setViewMode] = useState<AdminMarksViewMode>(initialViewMode);
    const [allStudentMarks, setAllStudentMarks] = useState<SubjectMark[]>([]);
    const [loading, setLoading] = useState(true);
    const [isEditing, setIsEditing] = useState(false);
    const [editedMarks, setEditedMarks] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [showPrintOptions, setShowPrintOptions] = useState(false);

    useEffect(() => {
        setViewMode(initialViewMode);
    }, [initialViewMode]);

    useEffect(() => {
        fetchMarksCardData();
    }, [studentId, examId]);

    const fetchMarksCardData = async () => {
        setLoading(true);
        try {
            const { data: studentData, error: studentError } = await supabase
                .from('students')
                .select(`
                    id,
                    full_name,
                    registration_number,
                    parent_name,
                    date_of_birth,
                    photo_url,
                    classes (class_name, section)
                `)
                .eq('id', studentId)
                .single();

            if (studentError) throw studentError;
            setStudent(studentData);

            const { data: marksData, error: marksError } = await supabase
                .from('marks')
                .select(`
                    id,
                    exam_id,
                    subject_id,
                    marks_obtained,
                    max_marks,
                    grade,
                    remarks,
                    subjects (subject_name),
                    exams (id, exam_name, exam_type, exam_date, academic_year_id)
                `)
                .eq('student_id', studentId);

            if (marksError) throw marksError;

            const examMap = new Map<string, ExamTabItem>();
            const formatted: SubjectMark[] = (marksData || []).map((m: any) => {
                const ex = Array.isArray(m.exams) ? m.exams[0] : m.exams;
                const sub = Array.isArray(m.subjects) ? m.subjects[0] : m.subjects;
                if (ex?.id && !examMap.has(ex.id)) {
                    examMap.set(ex.id, {
                        id: ex.id,
                        exam_name: ex.exam_name || 'Exam',
                        exam_type: ex.exam_type || null,
                        exam_date: ex.exam_date || null,
                        academic_year_id: ex.academic_year_id || null,
                    });
                }
                return {
                    id: m.id,
                    exam_id: m.exam_id,
                    subject_id: m.subject_id,
                    subject_name: sub?.subject_name || 'Unknown',
                    marks_obtained: Number(m.marks_obtained) || 0,
                    max_marks: Number(m.max_marks) > 0 ? Number(m.max_marks) : 100,
                    grade: m.grade || getKarnatakaGradeInfo(Number(m.marks_obtained) || 0, Number(m.max_marks) || 100).grade,
                    remarks: m.remarks || null,
                    exam_name: ex?.exam_name || '',
                    exam_type: ex?.exam_type || null,
                    exam_date: ex?.exam_date || null,
                    academic_year_id: ex?.academic_year_id || null,
                };
            });

            const sortedExams = Array.from(examMap.values()).sort(compareKarnatakaExams);

            setAllStudentMarks(formatted);
            setAllExams(sortedExams);

            const isUUID = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str);
            if (examId && isUUID(examId) && examMap.has(examId)) {
                setActiveExamId(examId);
            } else if (examId && sortedExams.length > 0) {
                const matched = sortedExams.find(
                    (ex) =>
                        ex.exam_name.toUpperCase() === examId.toUpperCase() ||
                        (ex.exam_type && ex.exam_type.toUpperCase() === examId.toUpperCase())
                );
                setActiveExamId(matched?.id || sortedExams[0].id);
            } else {
                setActiveExamId(sortedExams[0]?.id || '');
            }
        } catch (err) {
            console.error('Error fetching marks card data:', err);
        } finally {
            setLoading(false);
        }
    };

    const activeExam = useMemo(
        () => allExams.find((e) => e.id === activeExamId) || allExams[0] || null,
        [allExams, activeExamId]
    );

    const examMarks = useMemo(
        () =>
            allStudentMarks
                .filter((m) => m.exam_id === activeExam?.id)
                .sort((a, b) => (a.subject_name || '').localeCompare(b.subject_name || '')),
        [allStudentMarks, activeExam]
    );

    const scopedYearMarks = useMemo(() => {
        if (!activeExam?.academic_year_id) return allStudentMarks;
        return allStudentMarks.filter((m) => m.academic_year_id === activeExam.academic_year_id);
    }, [allStudentMarks, activeExam]);

    const { sa2Marksheet } = useMemo(
        () => buildKarnatakaMarksheets(scopedYearMarks),
        [scopedYearMarks]
    );

    const effectiveViewMode: AdminMarksViewMode =
        viewMode === 'annual' && !sa2Marksheet ? 'exam' : viewMode;

    const getPrintTitle = () => {
        let label = activeExam?.exam_name ? formatKarnatakaExamLabel(activeExam.exam_name) : 'Exam';
        if (effectiveViewMode === 'annual') label = 'Annual_Marks_Card';
        return buildStudentDocumentTitle('Marksheet', student?.full_name, label);
    };

    const handleConfirmPrint = (settings: PrintLayoutSettings) => {
        setShowPrintOptions(false);
        executePrintWithLayout({
            docKind: 'marks_card',
            title: getPrintTitle(),
            settings,
        });
    };

    const handleMarkChange = (mark: SubjectMark, value: string) => {
        if (value === '') {
            setEditedMarks((prev) => ({ ...prev, [mark.id]: '' }));
            return;
        }
        const cleaned = value.replace(/[^0-9.]/g, '');
        const parsed = parseFloat(cleaned);
        if (!isNaN(parsed) && parsed > mark.max_marks) {
            setEditedMarks((prev) => ({ ...prev, [mark.id]: String(mark.max_marks) }));
            return;
        }
        setEditedMarks((prev) => ({ ...prev, [mark.id]: cleaned }));
    };

    const handleSaveMarks = async () => {
        setSaving(true);
        try {
            for (const mark of examMarks) {
                const rawEdited = editedMarks[mark.id];
                if (rawEdited === undefined) continue;
                const parsed = parseFloat(rawEdited);
                if (isNaN(parsed) || parsed < 0 || parsed > mark.max_marks) {
                    alert(`Invalid marks for ${mark.subject_name} (must be between 0 and ${mark.max_marks}).`);
                    setSaving(false);
                    return;
                }
                if (parsed !== mark.marks_obtained) {
                    const pct = getKarnatakaPercentage(parsed, mark.max_marks);
                    const grade = getKarnatakaGradeInfo(parsed, mark.max_marks).grade;
                    const { error } = await supabase
                        .from('marks')
                        .update({
                            marks_obtained: parsed,
                            percentage: pct,
                            grade,
                            updated_at: new Date().toISOString(),
                        })
                        .eq('id', mark.id);
                    if (error) throw error;
                }
            }
            setIsEditing(false);
            setEditedMarks({});
            await fetchMarksCardData();
            onUpdate?.();
        } catch (error) {
            console.error('Failed to save marks:', error);
            alert('Failed to save updated marks.');
        } finally {
            setSaving(false);
        }
    };

    const cleanupOrphanedExam = async (targetExamId: string) => {
        const { count } = await supabase
            .from('marks')
            .select('id', { count: 'exact', head: true })
            .eq('exam_id', targetExamId);
        if (count === 0) {
            await supabase.from('exams').delete().eq('id', targetExamId);
        }
    };

    const handleDeleteSingleMark = async (mark: SubjectMark) => {
        if (!window.confirm(`Delete ${mark.subject_name} (${mark.marks_obtained}/${mark.max_marks}) for ${student?.full_name}?`)) {
            return;
        }
        setDeletingId(mark.id);
        try {
            const { error } = await supabase.from('marks').delete().eq('id', mark.id);
            if (error) throw error;
            await cleanupOrphanedExam(mark.exam_id);
            await fetchMarksCardData();
            onUpdate?.();
        } catch (err) {
            console.error('Error deleting single mark:', err);
            alert('Failed to delete mark.');
        } finally {
            setDeletingId(null);
        }
    };

    const handleDeleteWholeExamForStudent = async () => {
        if (!activeExam) return;
        if (!window.confirm(`Delete ALL marks in "${activeExam.exam_name}" for ${student?.full_name}? It will be removed from Student Profile, App History, Report Card, and Arena.`)) {
            return;
        }
        setSaving(true);
        try {
            const { error } = await supabase
                .from('marks')
                .delete()
                .eq('student_id', studentId)
                .eq('exam_id', activeExam.id);
            if (error) throw error;
            await cleanupOrphanedExam(activeExam.id);
            setIsEditing(false);
            setEditedMarks({});
            onUpdate?.();
            await fetchMarksCardData();
        } catch (err) {
            console.error('Error deleting exam marks card:', err);
            alert('Failed to delete exam marks.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div
                style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.45)',
                    backdropFilter: 'blur(8px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 1000,
                }}
            >
                <div style={{ background: '#fff', padding: '24px 32px', borderRadius: '16px', color: '#1D1D1F', fontWeight: 600 }}>
                    Loading marks card...
                </div>
            </div>
        );
    }

    const displayedMarks = examMarks.map((m) => {
        const editStr = editedMarks[m.id];
        const obtained = isEditing && editStr !== undefined ? (parseFloat(editStr) || 0) : m.marks_obtained;
        const gradeInfo = getKarnatakaGradeInfo(obtained, m.max_marks);
        return {
            ...m,
            obtainedValue: obtained,
            editString: editStr !== undefined ? editStr : String(m.marks_obtained),
            percentage: getKarnatakaPercentage(obtained, m.max_marks),
            gradeInfo,
        };
    });

    const totalMarks = displayedMarks.reduce((sum, m) => sum + m.obtainedValue, 0);
    const totalMaxMarks = displayedMarks.reduce((sum, m) => sum + m.max_marks, 0);
    const totalPct = getKarnatakaPercentage(totalMarks, totalMaxMarks);
    const finalGradeInfo = getKarnatakaGradeInfo(totalMarks, totalMaxMarks);

    return (
        <>
        <div
            id="marks-card-overlay"
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.48)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1000,
                padding: '20px',
            }}
            onClick={onClose}
        >
            <div
                className="marks-card-container"
                onClick={(e) => e.stopPropagation()}
                style={{
                    background: '#fff',
                    borderRadius: '24px',
                    padding: '32px',
                    maxWidth: '960px',
                    width: '100%',
                    maxHeight: '94vh',
                    overflowY: 'auto',
                    position: 'relative',
                    boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
                }}
            >
                {/* Admin Actions Bar (No Print) */}
                <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        {allExams.map((ex) => {
                            const selected = effectiveViewMode === 'exam' && ex.id === activeExam?.id;
                            return (
                                <button
                                    key={ex.id}
                                    onClick={() => {
                                        setIsEditing(false);
                                        setEditedMarks({});
                                        setViewMode('exam');
                                        setActiveExamId(ex.id);
                                    }}
                                    style={{
                                        padding: '7px 13px',
                                        borderRadius: '20px',
                                        fontSize: '12px',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        border: selected ? '1px solid #0071E3' : '1px solid #E5E7EB',
                                        background: selected ? '#0071E3' : '#F9FAFB',
                                        color: selected ? '#fff' : '#374151',
                                    }}
                                >
                                    {ex.exam_name}
                                    {ex.exam_date ? ` • ${new Date(ex.exam_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}` : ''}
                                </button>
                            );
                        })}
                        {sa2Marksheet && (
                            <button
                                onClick={() => {
                                    setIsEditing(false);
                                    setEditedMarks({});
                                    setViewMode('annual');
                                }}
                                style={{
                                    padding: '7px 14px',
                                    borderRadius: '20px',
                                    border: effectiveViewMode === 'annual' ? '1px solid #059669' : '1px solid #A7F3D0',
                                    cursor: 'pointer',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    background: effectiveViewMode === 'annual' ? '#059669' : '#ECFDF5',
                                    color: effectiveViewMode === 'annual' ? '#fff' : '#059669',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                }}
                            >
                                <Award size={14} /> Annual Marks Card
                            </button>
                        )}
                    </div>

                    {effectiveViewMode === 'exam' && examMarks.length > 0 && (
                        <div style={{ display: 'flex', gap: '8px' }}>
                            {isEditing ? (
                                <>
                                    <button
                                        onClick={() => { setIsEditing(false); setEditedMarks({}); }}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: '10px',
                                            background: '#F5F5F7',
                                            border: '1px solid #DBDBDB',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                        }}
                                    >
                                        <X size={15} /> Cancel
                                    </button>
                                    <button
                                        onClick={handleSaveMarks}
                                        disabled={saving}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: '10px',
                                            background: '#0071E3',
                                            color: '#fff',
                                            border: 'none',
                                            cursor: saving ? 'wait' : 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                        }}
                                    >
                                        <Save size={15} /> {saving ? 'Saving...' : 'Save'}
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        onClick={() => setIsEditing(true)}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: '10px',
                                            background: '#EFF6FF',
                                            color: '#0071E3',
                                            border: '1px solid #BFDBFE',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                        }}
                                    >
                                        <Edit2 size={15} /> Edit Marks
                                    </button>
                                    <button
                                        onClick={handleDeleteWholeExamForStudent}
                                        disabled={saving}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: '10px',
                                            background: '#FEF2F2',
                                            color: '#DC2626',
                                            border: '1px solid #FECACA',
                                            cursor: saving ? 'wait' : 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                        }}
                                    >
                                        <Trash2 size={15} /> Delete Card
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* Header with School Logo and Name */}
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '24px',
                        borderBottom: '2px solid #0071E3',
                        paddingBottom: '20px',
                        marginBottom: '20px',
                    }}
                >
                    <div
                        style={{
                            width: '76px',
                            height: '76px',
                            borderRadius: '50%',
                            overflow: 'hidden',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                            flexShrink: 0,
                        }}
                    >
                        <img
                            src="/logo.jpeg"
                            alt="School Logo"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                    </div>
                    <div style={{ textAlign: 'center' }}>
                        <h1 style={{ margin: '0 0 4px 0', fontSize: '22px', color: '#1a202c', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Grameen Krida vasati shale sharan sirasagi
                        </h1>
                        <p style={{ fontSize: '14px', color: '#6E6E73', margin: 0 }}>
                            Karnataka State Board (KSEAB) CCE Progress Report
                        </p>
                    </div>
                </div>

                {/* Title */}
                <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                    <h2 style={{ fontSize: '19px', fontWeight: 700, color: '#1D1D1F', margin: '0 0 6px 0', textTransform: 'uppercase' }}>
                        {effectiveViewMode === 'annual'
                            ? 'ANNUAL MARKS CARD'
                            : `MARKS CARD - ${formatKarnatakaExamLabel(activeExam?.exam_name || 'EXAM')}`}
                    </h2>
                    {effectiveViewMode === 'exam' && (
                        <p style={{ fontSize: '14px', color: '#86868B', margin: 0 }}>
                            Date: {activeExam?.exam_date ? new Date(activeExam.exam_date).toLocaleDateString('en-IN') : 'N/A'}
                        </p>
                    )}
                </div>

                {/* Student Info Grid */}
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'auto 1fr',
                        gap: '20px',
                        padding: '18px',
                        background: '#F8F9FA',
                        borderRadius: '16px',
                        marginBottom: '24px',
                        border: '1px solid #E5E7EB',
                    }}
                >
                    <div
                        onClick={() => {
                            if (student) {
                                openPhoto({
                                    photoUrl: student.photo_url,
                                    title: student.full_name,
                                    subtitle: `${student.registration_number || ''} • ${student.classes?.class_name || ''}`,
                                    badge: student.classes?.section ? `Section ${student.classes.section}` : undefined,
                                });
                            }
                        }}
                        style={{
                            width: '82px',
                            height: '82px',
                            borderRadius: '16px',
                            overflow: 'hidden',
                            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                            fontSize: '32px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            flexShrink: 0,
                        }}
                    >
                        {student?.photo_url ? (
                            <CachedImage
                                src={student.photo_url}
                                alt={student.full_name}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                        ) : (
                            student?.full_name?.charAt(0).toUpperCase()
                        )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', alignItems: 'center', width: '100%' }}>
                        <div>
                            <p style={{ fontSize: '11px', color: '#86868B', margin: '0 0 2px 0', textTransform: 'uppercase' }}>Student Name</p>
                            <p style={{ fontSize: '15px', fontWeight: 600, color: '#1D1D1F', margin: 0 }}>{student?.full_name}</p>
                        </div>
                        <div>
                            <p style={{ fontSize: '11px', color: '#86868B', margin: '0 0 2px 0', textTransform: 'uppercase' }}>Registration ID</p>
                            <p style={{ fontSize: '15px', fontWeight: 600, color: '#1D1D1F', margin: 0 }}>{student?.registration_number}</p>
                        </div>
                        <div>
                            <p style={{ fontSize: '11px', color: '#86868B', margin: '0 0 2px 0', textTransform: 'uppercase' }}>Date of Birth</p>
                            <p style={{ fontSize: '15px', fontWeight: 600, color: '#1D1D1F', margin: 0 }}>
                                {student?.date_of_birth ? new Date(student.date_of_birth).toLocaleDateString('en-IN') : 'N/A'}
                            </p>
                        </div>
                        <div>
                            <p style={{ fontSize: '11px', color: '#86868B', margin: '0 0 2px 0', textTransform: 'uppercase' }}>Class</p>
                            <p style={{ fontSize: '15px', fontWeight: 600, color: '#1D1D1F', margin: 0 }}>
                                {student?.classes?.class_name} {student?.classes?.section ? `- ${student.classes.section}` : ''}
                            </p>
                        </div>
                        <div style={{ gridColumn: 'span 2' }}>
                            <p style={{ fontSize: '11px', color: '#86868B', margin: '0 0 2px 0', textTransform: 'uppercase' }}>Parent/Guardian Name</p>
                            <p style={{ fontSize: '15px', fontWeight: 600, color: '#1D1D1F', margin: 0 }}>{student?.parent_name || 'N/A'}</p>
                        </div>
                    </div>
                </div>

                {/* BODY BY VIEW MODE */}
                {effectiveViewMode === 'exam' && (
                    <div style={{ marginBottom: '24px', border: '1px solid #E5E7EB', borderRadius: '14px', overflow: 'hidden' }}>
                        {displayedMarks.length === 0 ? (
                            <div style={{ padding: '40px', textAlign: 'center', color: '#6E6E73' }}>
                                No marks remaining for this student.
                            </div>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ background: '#F8F9FA', borderBottom: '2px solid #E5E7EB' }}>
                                        <th style={{ textAlign: 'left', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Subject</th>
                                        <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Marks</th>
                                        <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Max Marks</th>
                                        <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Percentage</th>
                                        <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Grade</th>
                                        {isEditing && (
                                            <th className="no-print" style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Del</th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody>
                                    {displayedMarks.map((mark, index) => (
                                        <tr key={mark.id} style={{ borderBottom: '1px solid #E5E7EB', background: index % 2 === 0 ? '#fff' : '#FAFAFA' }}>
                                            <td style={{ padding: '14px', fontSize: '14px', color: '#1D1D1F', fontWeight: 600 }}>{mark.subject_name}</td>
                                            <td style={{ textAlign: 'center', padding: '14px', fontSize: '14px', fontWeight: 600, color: '#1D1D1F' }}>
                                                {isEditing ? (
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max={mark.max_marks}
                                                        value={mark.editString}
                                                        onChange={(e) => handleMarkChange(mark, e.target.value)}
                                                        style={{
                                                            width: '68px',
                                                            padding: '6px',
                                                            textAlign: 'center',
                                                            border: '2px solid #0071E3',
                                                            borderRadius: '8px',
                                                            fontSize: '14px',
                                                            fontWeight: 700,
                                                        }}
                                                    />
                                                ) : (
                                                    mark.obtainedValue
                                                )}
                                            </td>
                                            <td style={{ textAlign: 'center', padding: '14px', fontSize: '14px', color: '#6B7280' }}>{mark.max_marks}</td>
                                            <td style={{ textAlign: 'center', padding: '14px', fontSize: '14px', color: '#6B7280' }}>{mark.percentage}%</td>
                                            <td style={{ textAlign: 'center', padding: '14px' }}>
                                                <span style={{ display: 'inline-block', padding: '4px 12px', background: mark.gradeInfo.bg, color: mark.gradeInfo.text, borderRadius: '10px', fontSize: '13px', fontWeight: 700 }}>
                                                    {mark.gradeInfo.grade}
                                                </span>
                                            </td>
                                            {isEditing && (
                                                <td className="no-print" style={{ textAlign: 'center', padding: '14px' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteSingleMark(mark)}
                                                        disabled={deletingId === mark.id}
                                                        title={`Delete ${mark.subject_name} mark`}
                                                        style={{
                                                            background: '#FEF2F2',
                                                            border: '1px solid #FECACA',
                                                            color: '#DC2626',
                                                            borderRadius: '8px',
                                                            padding: '5px 8px',
                                                            cursor: 'pointer',
                                                        }}
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                    <tr style={{ background: '#F3F4F6', borderTop: '2px solid #D1D5DB' }}>
                                        <td style={{ padding: '16px 14px', fontSize: '15px', fontWeight: 700, color: '#1F2937' }}>TOTAL FINAL MARKS</td>
                                        <td style={{ textAlign: 'center', padding: '16px 14px', fontSize: '18px', fontWeight: 800, color: '#0071E3' }}>{totalMarks}</td>
                                        <td style={{ textAlign: 'center', padding: '16px 14px', fontSize: '15px', fontWeight: 600, color: '#6B7280' }}>{totalMaxMarks}</td>
                                        <td style={{ textAlign: 'center', padding: '16px 14px', fontSize: '18px', fontWeight: 800, color: '#0071E3' }}>{totalPct}%</td>
                                        <td style={{ textAlign: 'center', padding: '16px 14px' }}>
                                            <span style={{ display: 'inline-block', padding: '4px 12px', background: finalGradeInfo.bg, color: finalGradeInfo.text, borderRadius: '10px', fontSize: '14px', fontWeight: 800 }}>
                                                {finalGradeInfo.grade}
                                            </span>
                                        </td>
                                        {isEditing && <td className="no-print" />}
                                    </tr>
                                </tbody>
                            </table>
                        )}
                    </div>
                )}

                {/* ANNUAL MARKS CARD: Strictly Subject | Marks | Max Marks | Percentage | Grade */}
                {effectiveViewMode === 'annual' && sa2Marksheet && (
                    <div style={{ marginBottom: '24px', border: '1px solid #E5E7EB', borderRadius: '14px', overflow: 'hidden' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ background: '#F8F9FA', borderBottom: '2px solid #E5E7EB' }}>
                                    <th style={{ textAlign: 'left', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Subject</th>
                                    <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Marks</th>
                                    <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Max Marks</th>
                                    <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Percentage</th>
                                    <th style={{ textAlign: 'center', padding: '14px', fontSize: '12px', fontWeight: 700, color: '#4B5563', textTransform: 'uppercase' }}>Grade</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sa2Marksheet.rows.map((r, i) => (
                                    <tr key={r.subjectKey} style={{ borderBottom: '1px solid #E5E7EB', background: i % 2 === 0 ? '#fff' : '#FAFAFA' }}>
                                        <td style={{ padding: '14px', fontSize: '14px', fontWeight: 600, color: '#1D1D1F' }}>{r.subjectName}</td>
                                        <td style={{ textAlign: 'center', padding: '14px', fontSize: '14px', fontWeight: 700, color: '#1D1D1F' }}>{r.annualTotal}</td>
                                        <td style={{ textAlign: 'center', padding: '14px', fontSize: '14px', color: '#6B7280' }}>{r.annualMax}</td>
                                        <td style={{ textAlign: 'center', padding: '14px', fontSize: '14px', color: '#6B7280' }}>{r.percentage}%</td>
                                        <td style={{ textAlign: 'center', padding: '14px' }}>
                                            <span style={{ display: 'inline-block', padding: '4px 12px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, background: r.gradeInfo.bg, color: r.gradeInfo.text }}>
                                                {r.gradeInfo.grade}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                                <tr style={{ background: '#F3F4F6', borderTop: '2px solid #D1D5DB' }}>
                                    <td style={{ padding: '16px 14px', fontSize: '15px', fontWeight: 700, color: '#1F2937' }}>TOTAL FINAL MARKS</td>
                                    <td style={{ textAlign: 'center', padding: '16px 14px', fontSize: '18px', fontWeight: 800, color: '#0071E3' }}>{sa2Marksheet.grandTotal}</td>
                                    <td style={{ textAlign: 'center', padding: '16px 14px', fontSize: '15px', fontWeight: 600, color: '#6B7280' }}>{sa2Marksheet.grandMax}</td>
                                    <td style={{ textAlign: 'center', padding: '16px 14px', fontSize: '18px', fontWeight: 800, color: '#0071E3' }}>{sa2Marksheet.percentage}%</td>
                                    <td style={{ textAlign: 'center', padding: '16px 14px' }}>
                                        <span style={{ display: 'inline-block', padding: '4px 12px', borderRadius: '10px', fontSize: '14px', fontWeight: 800, background: sa2Marksheet.gradeInfo.bg, color: sa2Marksheet.gradeInfo.text }}>
                                            {sa2Marksheet.gradeInfo.grade}
                                        </span>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                        <div style={{
                            padding: '12px 16px',
                            background: sa2Marksheet.status === 'PASS' ? '#ECFDF5' : '#FEF2F2',
                            color: sa2Marksheet.status === 'PASS' ? '#065F46' : '#991B1B',
                            fontSize: '13px',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                        }}>
                            {sa2Marksheet.status === 'PASS' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                            Annual Result: {sa2Marksheet.status === 'PASS' ? 'PASS / PROMOTED TO NEXT CLASS' : 'NC (NEEDS IMPROVEMENT)'}
                        </div>
                    </div>
                )}

                {/* Footer Signatures */}
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '42px', padding: '0 20px' }}>
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ borderTop: '2px solid #1D1D1F', width: '180px', paddingTop: '10px' }}>
                            <p style={{ fontSize: '13px', fontWeight: 600, color: '#4B5563', margin: 0 }}>Class Teacher</p>
                        </div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ borderTop: '2px solid #1D1D1F', width: '180px', paddingTop: '10px' }}>
                            <p style={{ fontSize: '13px', fontWeight: 600, color: '#4B5563', margin: 0 }}>Principal Signature</p>
                        </div>
                    </div>
                </div>

                {/* Action Buttons */}
                <div className="no-print" style={{ display: 'flex', gap: '14px', marginTop: '32px' }}>
                    <button
                        onClick={onClose}
                        style={{
                            flex: 1,
                            padding: '14px',
                            background: '#F3F4F6',
                            color: '#374151',
                            border: '1px solid #D1D5DB',
                            borderRadius: '12px',
                            fontSize: '15px',
                            fontWeight: 600,
                            cursor: 'pointer',
                        }}
                    >
                        Close
                    </button>
                    <button
                        onClick={() => setShowPrintOptions(true)}
                        style={{
                            flex: 1,
                            padding: '14px',
                            background: '#0071E3',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '12px',
                            fontSize: '15px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '8px',
                        }}
                    >
                        <Printer size={18} /> Print / Save PDF
                    </button>
                </div>
            </div>

            <style>
                {`
          @media print {
            body * { visibility: hidden; }
            #marks-card-overlay, #marks-card-overlay * { visibility: visible; }
            .no-print, .no-print * { display: none !important; }
            #marks-card-overlay {
              position: absolute !important;
              inset: 0 !important;
              width: 100% !important;
              height: auto !important;
              background: white !important;
              padding: 0 !important;
              display: block !important;
            }
            .marks-card-container {
              position: relative !important;
              margin: 0 !important;
              padding: 0 !important;
              box-shadow: none !important;
              width: 100% !important;
              max-width: none !important;
              border: none !important;
              max-height: none !important;
              overflow: visible !important;
            }
            body {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            @page { size: A4 portrait; margin: 10mm; }
          }
        `}
            </style>
        </div>
        <PrintOptionsModal
            isOpen={showPrintOptions}
            docKind="marks_card"
            documentLabel={
                effectiveViewMode === 'annual'
                    ? 'Annual Marks Card'
                    : `${formatKarnatakaExamLabel(activeExam?.exam_name || 'Marks Card')}`
            }
            onClose={() => setShowPrintOptions(false)}
            onPrint={handleConfirmPrint}
        />
        </>
    );
}
