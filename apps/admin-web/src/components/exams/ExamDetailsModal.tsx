import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { buildStudentDocumentTitle, printWithDocumentTitle } from '../../utils/printDocumentTitle';

const formatExamTime12 = (timeStr: string): string => {
    if (!timeStr) return '09:30 AM';
    const parts = timeStr.split(':');
    const h24 = parseInt(parts[0], 10);
    if (Number.isNaN(h24)) return timeStr;
    const min = (parts[1] || '00').slice(0, 2);
    const period = h24 >= 12 ? 'PM' : 'AM';
    let h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return `${String(h12).padStart(2, '0')}:${min} ${period}`;
};

const getWeekdayDetails = (isoDate: string): {
    day: string;
    dateNum: string;
    monthName: string;
    yearNum: string;
    isSunday: boolean;
} => {
    if (!isoDate) return { day: '—', dateNum: '—', monthName: '—', yearNum: '—', isSunday: false };
    const parts = isoDate.split('T')[0].split('-');
    if (parts.length !== 3) return { day: '—', dateNum: isoDate, monthName: '', yearNum: '', isSunday: false };
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (Number.isNaN(d.getTime())) return { day: '—', dateNum: isoDate, monthName: '', yearNum: '', isSunday: false };
    return {
        day: d.toLocaleDateString('en-US', { weekday: 'long' }),
        dateNum: String(d.getDate()).padStart(2, '0'),
        monthName: d.toLocaleDateString('en-US', { month: 'long' }),
        yearNum: String(d.getFullYear()),
        isSunday: d.getDay() === 0
    };
};

interface ExamDetailsModalProps {
    examId: string;
    onClose: () => void;
    onUpdate: () => void;
    onEdit?: () => void;
}

interface ExamSchedule {
    subject_name: string;
    exam_date: string;
    exam_time: string;
}

export function ExamDetailsModal({ examId, onClose, onUpdate, onEdit }: ExamDetailsModalProps) {
    const [exam, setExam] = useState<any>(null);
    const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
    const [loading, setLoading] = useState(true);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);

    useEffect(() => {
        fetchExamDetails();
    }, [examId]);

    const fetchExamDetails = async () => {
        try {
            // Fetch exam timetable
            const { data: examData, error: examError } = await supabase
                .from('exam_timetables')
                .select(`
          *,
          classes (class_name, section)
        `)
                .eq('id', examId)
                .single();

            if (examError) throw examError;
            setExam(examData);

            // Fetch schedules
            const { data: schedulesData, error: schedulesError } = await supabase
                .from('exam_schedules')
                .select(`
          exam_date,
          exam_time,
          subjects (subject_name)
        `)
                .eq('exam_timetable_id', examId)
                .order('exam_date', { ascending: true });

            if (schedulesError) throw schedulesError;

            const formattedSchedules: ExamSchedule[] = (schedulesData || []).map((s: any) => ({
                subject_name: s.subjects?.subject_name || 'Unknown',
                exam_date: s.exam_date,
                exam_time: s.exam_time,
            }));

            setSchedules(formattedSchedules);
        } catch (err) {
            console.error('Error fetching exam details:', err);
        } finally {
            setLoading(false);
        }
    };

    const handlePrint = () => {
        const docTitle = buildStudentDocumentTitle(
            'Exam Timetable',
            exam?.exam_name,
            exam?.classes?.class_name
        );
        printWithDocumentTitle(docTitle);
    };

    const handleDelete = async () => {
        setDeleting(true);
        setActionError(null);
        try {
            const { error } = await supabase
                .from('exam_timetables')
                .delete()
                .eq('id', examId);

            if (error) throw error;
            onUpdate();
            onClose();
        } catch (err: any) {
            console.error('Error deleting exam:', err);
            setActionError(err?.message || 'Failed to delete exam timetable.');
            setDeleting(false);
        }
    };

    if (loading) {
        return (
            <div
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 1000,
                }}
            >
                <div style={{ color: '#fff', fontSize: '18px' }}>Loading...</div>
            </div>
        );
    }

    return (
        <div
            style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(15, 23, 42, 0.48)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1000,
                padding: '20px',
            }}
            onClick={onClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="exam-details-printable"
                style={{
                    background: '#fff',
                    borderRadius: '24px',
                    padding: '44px',
                    maxWidth: '840px',
                    width: '100%',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(0, 0, 0, 0.06)',
                    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", sans-serif',
                    fontVariantNumeric: 'tabular-nums',
                }}
            >
                {/* Header with School Info */}
                <div
                    style={{
                        textAlign: 'center',
                        borderBottom: '3px solid #0071E3',
                        paddingBottom: '24px',
                        marginBottom: '32px',
                    }}
                >
                    <div
                        style={{
                            width: '80px',
                            height: '80px',
                            margin: '0 auto 16px',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                        }}
                    >
                        <img
                            src="/logo.jpeg"
                            alt="School Logo"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = 'none';
                                target.parentElement!.innerHTML = '🏫';
                                target.parentElement!.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
                                target.parentElement!.style.fontSize = '40px';
                            }}
                        />
                    </div>
                    <h1 style={{ margin: '0 0 4px 0', fontSize: '20px', color: '#1a202c' }}>
                        Grameen Krida vasati shale sharan sirasagi
                    </h1>
                    <p style={{ fontSize: '17px', color: '#86868B', margin: 0 }}>
                        Excellence in Education
                    </p>
                </div>

                {/* Exam Info */}
                <div
                    style={{
                        background: 'linear-gradient(135deg, #1E3A8A 0%, #3B82F6 100%)', // Brighter blue
                        borderRadius: '16px',
                        padding: '24px',
                        marginBottom: '32px',
                        color: '#ffffff', // Explicit white
                        boxShadow: '0 4px 12px rgba(59, 130, 246, 0.2)',
                    }}
                >
                    <h2 style={{ fontSize: '28px', fontWeight: '700', margin: '0 0 8px 0', color: '#ffffff' }}>
                        {exam?.exam_name} - {exam?.exam_type}
                    </h2>
                    <p style={{ fontSize: '17px', margin: '0 0 4px 0', color: '#ffffff', opacity: 1 }}>
                        Class: {exam?.classes?.class_name}
                        {exam?.classes?.section && ` - ${exam.classes.section}`}
                    </p>
                    <p style={{ fontSize: '15px', margin: 0, color: '#ffffff', opacity: 1 }}>
                        Duration: {new Date(exam?.start_date).toLocaleDateString('en-GB')} -{' '}
                        {new Date(exam?.end_date).toLocaleDateString('en-GB')}
                    </p>
                </div>

                {/* Exam Schedule Table */}
                <div style={{ marginBottom: '40px' }}>
                    <h3
                        style={{
                            fontSize: '21px',
                            fontWeight: '600',
                            color: '#1D1D1F',
                            marginBottom: '16px',
                        }}
                    >
                        Exam Schedule
                    </h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ background: '#F5F5F7', borderBottom: '2px solid #DBDBDB' }}>
                                <th
                                    style={{
                                        textAlign: 'left',
                                        padding: '14px 16px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color: '#1D1D1F',
                                    }}
                                >
                                    Subject
                                </th>
                                <th
                                    style={{
                                        textAlign: 'center',
                                        padding: '14px 12px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color: '#1D1D1F',
                                    }}
                                >
                                    Day Name
                                </th>
                                <th
                                    style={{
                                        textAlign: 'center',
                                        padding: '14px 10px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color: '#1D1D1F',
                                    }}
                                >
                                    Date
                                </th>
                                <th
                                    style={{
                                        textAlign: 'center',
                                        padding: '14px 10px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color: '#1D1D1F',
                                    }}
                                >
                                    Month
                                </th>
                                <th
                                    style={{
                                        textAlign: 'center',
                                        padding: '14px 10px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color: '#1D1D1F',
                                    }}
                                >
                                    Year
                                </th>
                                <th
                                    style={{
                                        textAlign: 'center',
                                        padding: '14px 14px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color: '#1D1D1F',
                                    }}
                                >
                                    Time
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {schedules.map((schedule, index) => {
                                const { day, dateNum, monthName, yearNum, isSunday } = getWeekdayDetails(schedule.exam_date);
                                return (
                                    <tr key={index} style={{ borderBottom: '1px solid #EFEFEF' }}>
                                        <td
                                            style={{
                                                padding: '14px 16px',
                                                fontSize: '15px',
                                                color: '#1D1D1F',
                                                fontWeight: '600',
                                            }}
                                        >
                                            {schedule.subject_name}
                                        </td>
                                        <td
                                            style={{
                                                textAlign: 'center',
                                                padding: '14px 12px',
                                                fontSize: '13.5px',
                                                fontWeight: '700',
                                            }}
                                        >
                                            <span
                                                style={{
                                                    display: 'inline-block',
                                                    padding: '4px 10px',
                                                    borderRadius: '999px',
                                                    background: isSunday ? '#FEE2E2' : '#EFF6FF',
                                                    color: isSunday ? '#DC2626' : '#0071E3',
                                                }}
                                            >
                                                {day}
                                            </span>
                                        </td>
                                        <td
                                            style={{
                                                textAlign: 'center',
                                                padding: '14px 10px',
                                                fontSize: '15px',
                                                fontWeight: '600',
                                                color: '#1D1D1F',
                                            }}
                                        >
                                            {dateNum}
                                        </td>
                                        <td
                                            style={{
                                                textAlign: 'center',
                                                padding: '14px 10px',
                                                fontSize: '15px',
                                                color: '#1D1D1F',
                                            }}
                                        >
                                            {monthName}
                                        </td>
                                        <td
                                            style={{
                                                textAlign: 'center',
                                                padding: '14px 10px',
                                                fontSize: '15px',
                                                color: '#1D1D1F',
                                            }}
                                        >
                                            {yearNum}
                                        </td>
                                        <td
                                            style={{
                                                textAlign: 'center',
                                                padding: '14px 14px',
                                                fontSize: '14.5px',
                                                fontWeight: '600',
                                                color: '#0071E3',
                                                whiteSpace: 'nowrap',
                                            }}
                                        >
                                            {formatExamTime12(schedule.exam_time)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Principal Signature */}
                <div
                    style={{
                        borderTop: '2px solid #DBDBDB',
                        paddingTop: '32px',
                        marginBottom: '32px',
                    }}
                >
                    <p
                        style={{
                            fontSize: '13px',
                            color: '#86868B',
                            marginBottom: '12px',
                        }}
                    >
                        Principal Signature
                    </p>
                    <div
                        style={{
                            borderBottom: '2px solid #1D1D1F',
                            width: '250px',
                            height: '50px',
                        }}
                    />
                </div>

                {/* Action Buttons (hide in print) */}
                {actionError && (
                    <div
                        className="no-print"
                        style={{
                            padding: '10px 14px',
                            borderRadius: '12px',
                            background: '#FEF2F2',
                            border: '1px solid #FECACA',
                            color: '#DC2626',
                            fontSize: '13.5px',
                            fontWeight: 600,
                            marginBottom: '12px',
                        }}
                    >
                        {actionError}
                    </div>
                )}

                {confirmingDelete ? (
                    <div
                        className="no-print"
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '12px',
                            padding: '12px 16px',
                            borderRadius: '14px',
                            background: '#FEF2F2',
                            border: '1px solid #FECACA',
                        }}
                    >
                        <span style={{ fontSize: '13.5px', fontWeight: 600, color: '#991B1B' }}>
                            Permanently delete this exam timetable?
                        </span>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                                type="button"
                                onClick={() => setConfirmingDelete(false)}
                                disabled={deleting}
                                style={{
                                    padding: '8px 14px',
                                    borderRadius: '10px',
                                    border: '1px solid rgba(0,0,0,0.12)',
                                    background: '#FFFFFF',
                                    color: '#1D1D1F',
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDelete}
                                disabled={deleting}
                                style={{
                                    padding: '8px 16px',
                                    borderRadius: '10px',
                                    border: 'none',
                                    background: '#FF3B30',
                                    color: '#FFFFFF',
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }}
                            >
                                {deleting ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                        </div>
                    </div>
                ) : (
                <div
                    className="no-print"
                    style={{ display: 'flex', gap: '12px' }}
                >
                    <button
                        type="button"
                        onClick={onClose}
                        style={{
                            flex: 1,
                            padding: '14px',
                            background: 'rgba(0,0,0,0.03)',
                            border: '1px solid rgba(0,0,0,0.1)',
                            borderRadius: '12px',
                            fontSize: '15px',
                            fontWeight: '500',
                            cursor: 'pointer',
                            transition: 'transform 100ms ease-out',
                        }}
                    >
                        Close
                    </button>
                    {onEdit && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onEdit();
                            }}
                            style={{
                                flex: 1.2,
                                padding: '14px',
                                background: '#F5F5F7',
                                border: '1px solid rgba(0,0,0,0.1)',
                                borderRadius: '12px',
                                fontSize: '15px',
                                fontWeight: '600',
                                color: '#0071E3',
                                cursor: 'pointer',
                                transition: 'transform 100ms ease-out',
                            }}
                        >
                            ✏️ Edit Timetable
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setConfirmingDelete(true)}
                        style={{
                            flex: 1,
                            padding: '14px',
                            background: '#FF3B30',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '12px',
                            fontSize: '15px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            transition: 'transform 100ms ease-out',
                        }}
                    >
                        Delete
                    </button>
                    <button
                        type="button"
                        onClick={handlePrint}
                        style={{
                            flex: 1.2,
                            padding: '14px',
                            background: '#0071E3',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '12px',
                            fontSize: '15px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '8px',
                            boxShadow: '0 4px 12px rgba(0, 113, 227, 0.25)',
                            transition: 'transform 100ms ease-out',
                        }}
                    >
                        🖨️ Print
                    </button>
                </div>
                )}
            </div>

            {/* Print Styles */}
            <style>
                {`
          @media print {
            body * {
              visibility: hidden;
            }
            .exam-details-printable,
            .exam-details-printable * {
              visibility: visible;
            }
            .exam-details-printable {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
              border-radius: 0;
            }
            .no-print {
              display: none !important;
            }
          }
        `}
            </style>
        </div>
    );
}
