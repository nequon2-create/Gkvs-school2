import { useParams } from 'react-router-dom';
import { useState, useEffect, useMemo } from 'react';
import { BackButton } from '../components/common';
import { supabase } from '../lib/supabase';
import { buildStudentDocumentTitle } from '../utils/printDocumentTitle';
import { executePrintWithLayout, type PrintLayoutSettings } from '../utils/printLayout';
import { PrintOptionsModal } from '../components/shared/PrintOptionsModal';
import {
    buildKarnatakaMarksheets,
    compareKarnatakaExams,
    formatKarnatakaExamLabel,
    getKarnatakaGradeInfo,
    getKarnatakaPercentage,
    type RawKarnatakaMarkInput,
} from '../utils/karnatakaBoard';

interface Student {
    id: string;
    registration_number: string;
    full_name: string;
    date_of_birth?: string;
    parent_name?: string;
    roll_number?: string;
    classes?: {
        class_name: string;
        section: string | null;
    };
}

interface ReportMark extends RawKarnatakaMarkInput {
    exam_id: string;
    exam_date?: string | null;
}

interface GroupedExamCard {
    examId: string;
    examName: string;
    examDate: string | null;
    rows: ReportMark[];
    totalObtained: number;
    totalMax: number;
    percentage: number;
    grade: string;
}

export function ReportCardPage() {
    const { id } = useParams<{ id: string }>();
    const [student, setStudent] = useState<Student | null>(null);
    const [marks, setMarks] = useState<ReportMark[]>([]);
    const [attendancePercent, setAttendancePercent] = useState(0);
    const [selectedCard, setSelectedCard] = useState<string>('all');
    const [loading, setLoading] = useState(true);
    const [showPrintOptions, setShowPrintOptions] = useState(false);

    useEffect(() => {
        if (id) {
            fetchData(id);
        }
    }, [id]);

    const fetchData = async (studentId: string) => {
        try {
            const { data: studentData, error: studentError } = await supabase
                .from('students')
                .select(`*, classes (class_name, section)`)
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
                    remarks,
                    subjects (subject_name),
                    exams (exam_name, exam_type, exam_date)
                `)
                .eq('student_id', studentId);

            if (marksError) throw marksError;

            const normalized: ReportMark[] = (marksData || []).map((m: any) => {
                const sub = Array.isArray(m.subjects) ? m.subjects[0] : m.subjects;
                const ex = Array.isArray(m.exams) ? m.exams[0] : m.exams;
                return {
                    id: m.id,
                    exam_id: m.exam_id,
                    subject_id: m.subject_id,
                    subject_name: sub?.subject_name || 'Subject',
                    marks_obtained: Number(m.marks_obtained) || 0,
                    max_marks: Number(m.max_marks) > 0 ? Number(m.max_marks) : 100,
                    remarks: m.remarks || null,
                    exam_name: ex?.exam_name || 'Exam',
                    exam_type: ex?.exam_type || null,
                    exam_date: ex?.exam_date || null,
                };
            });
            setMarks(normalized);

            const { data: attendanceData, error: attendanceError } = await supabase
                .from('student_attendance')
                .select('is_present')
                .eq('student_id', studentId);

            if (attendanceError) throw attendanceError;

            const total = attendanceData?.length || 0;
            const present = attendanceData?.filter((a) => a.is_present === true).length || 0;
            setAttendancePercent(total > 0 ? Math.round((present / total) * 100) : 0);
        } catch (err) {
            console.error('Error fetching report card data:', err);
        } finally {
            setLoading(false);
        }
    };

    const groupedExamCards = useMemo<GroupedExamCard[]>(() => {
        const map = new Map<string, { examName: string; examDate: string | null; rows: ReportMark[] }>();
        marks.forEach((m) => {
            if (!map.has(m.exam_id)) {
                map.set(m.exam_id, {
                    examName: m.exam_name || 'Exam',
                    examDate: m.exam_date || null,
                    rows: [],
                });
            }
            map.get(m.exam_id)!.rows.push(m);
        });

        return Array.from(map.entries())
            .map(([examId, group]) => {
                const rows = [...group.rows].sort((a, b) =>
                    (a.subject_name || '').localeCompare(b.subject_name || '')
                );
                const totalObtained = rows.reduce((sum, r) => sum + r.marks_obtained, 0);
                const totalMax = rows.reduce((sum, r) => sum + r.max_marks, 0);
                return {
                    examId,
                    examName: group.examName,
                    examDate: group.examDate,
                    rows,
                    totalObtained,
                    totalMax,
                    percentage: getKarnatakaPercentage(totalObtained, totalMax),
                    grade: getKarnatakaGradeInfo(totalObtained, totalMax).grade,
                };
            })
            .sort(compareKarnatakaExams);
    }, [marks]);

    const { sa2Marksheet: annualMarksheet } = useMemo(
        () => buildKarnatakaMarksheets(marks),
        [marks]
    );

    const getPrintTitle = () => {
        const suffix =
            selectedCard === 'annual'
                ? 'Annual_Marks_Card'
                : selectedCard === 'all'
                ? 'All_Marks_Cards'
                : formatKarnatakaExamLabel(
                      groupedExamCards.find((c) => c.examId === selectedCard)?.examName || 'Marks_Card'
                  );
        return buildStudentDocumentTitle('Report Card', student?.full_name, suffix);
    };

    const handleConfirmPrint = (settings: PrintLayoutSettings) => {
        setShowPrintOptions(false);
        executePrintWithLayout({
            docKind: 'report_card',
            title: getPrintTitle(),
            settings,
        });
    };

    if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}>Loading Report Card...</div>;
    if (!student) return <div style={{ padding: '40px', textAlign: 'center' }}>Student not found</div>;

    const visibleExamCards =
        selectedCard === 'all'
            ? groupedExamCards
            : selectedCard === 'annual'
            ? []
            : groupedExamCards.filter((c) => c.examId === selectedCard);

    return (
        <div className="report-card-container" style={{ padding: '20px', backgroundColor: '#f5f5f5', minHeight: '100vh' }}>
            <style>
                {`
          @media print {
            body * { visibility: hidden; }
            .report-card, .report-card * { visibility: visible; }
            .report-card {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
              margin: 0;
              padding: 20px;
              box-shadow: none;
              border: none;
            }
            .no-print { display: none !important; }
          }
        `}
            </style>

            <div className="no-print" style={{ marginBottom: '20px', display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                <BackButton to={`/students/${id}`} />
                <button
                    onClick={() => setSelectedCard('all')}
                    style={{
                        background: selectedCard === 'all' ? '#1D1D1F' : '#fff',
                        color: selectedCard === 'all' ? '#fff' : '#1D1D1F',
                        border: '1px solid #D1D5DB',
                        padding: '10px 16px',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        fontWeight: 600,
                    }}
                >
                    All Marks Cards
                </button>
                {groupedExamCards.map((card) => (
                    <button
                        key={card.examId}
                        onClick={() => setSelectedCard(card.examId)}
                        style={{
                            background: selectedCard === card.examId ? '#0071E3' : '#EFF6FF',
                            color: selectedCard === card.examId ? '#fff' : '#0071E3',
                            border: '1px solid #BFDBFE',
                            padding: '10px 16px',
                            borderRadius: '10px',
                            cursor: 'pointer',
                            fontWeight: 600,
                        }}
                    >
                        {card.examName}
                    </button>
                ))}
                {annualMarksheet && (
                    <button
                        onClick={() => setSelectedCard('annual')}
                        style={{
                            background: selectedCard === 'annual' ? '#059669' : '#ECFDF5',
                            color: selectedCard === 'annual' ? '#fff' : '#059669',
                            border: '1px solid #A7F3D0',
                            padding: '10px 16px',
                            borderRadius: '10px',
                            cursor: 'pointer',
                            fontWeight: 600,
                        }}
                    >
                        Annual Marks Card
                    </button>
                )}
                <button
                    onClick={() => setShowPrintOptions(true)}
                    style={{ background: '#0071E3', color: 'white', border: 'none', padding: '10px 18px', borderRadius: '10px', cursor: 'pointer', fontWeight: 600 }}
                >
                    Print / Save PDF
                </button>
            </div>

            <div
                className="report-card"
                style={{
                    background: 'white',
                    width: '210mm',
                    minHeight: '297mm',
                    margin: '0 auto',
                    padding: '32px',
                    boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
            >
                <div style={{ textAlign: 'center', marginBottom: '22px', borderBottom: '2px solid #0071E3', paddingBottom: '14px' }}>
                    <h1 style={{ margin: 0, fontSize: '23px', textTransform: 'uppercase', color: '#1D1D1F' }}>
                        Grameen Krida vasati shale sharan sirasagi
                    </h1>
                    <p style={{ margin: '6px 0 0 0', color: '#6E6E73', fontSize: '14px', fontWeight: 600 }}>
                        {selectedCard === 'annual'
                            ? 'ANNUAL MARKS CARD'
                            : 'KARNATAKA STATE BOARD CCE PROGRESS REPORT'}
                    </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '18px', fontSize: '13px' }}>
                    <div>
                        <p style={{ margin: '3px 0' }}><strong>Name:</strong> {student.full_name}</p>
                        <p style={{ margin: '3px 0' }}><strong>Class:</strong> {student.classes?.class_name} {student.classes?.section}</p>
                        <p style={{ margin: '3px 0' }}><strong>Roll No:</strong> {student.roll_number || 'N/A'}</p>
                    </div>
                    <div>
                        <p style={{ margin: '3px 0' }}><strong>Reg. No:</strong> {student.registration_number}</p>
                        <p style={{ margin: '3px 0' }}><strong>DOB:</strong> {student.date_of_birth ? new Date(student.date_of_birth).toLocaleDateString('en-IN') : 'N/A'}</p>
                        <p style={{ margin: '3px 0' }}><strong>Parent:</strong> {student.parent_name || 'N/A'}</p>
                    </div>
                </div>

                <div style={{ marginBottom: '20px', padding: '9px 14px', border: '1px solid #E5E7EB', background: '#F9FAFB', borderRadius: '8px', fontSize: '13px' }}>
                    <strong>Overall Attendance:</strong> {attendancePercent}%
                </div>

                {/* Each Individual Exam Marks Card (FA1, FA2, SA1, FA3, FA4, SA2, Custom Exams) */}
                {visibleExamCards.map((card) => (
                    <div key={card.examId} style={{ marginBottom: '26px', border: '1px solid #E5E7EB', borderRadius: '10px', overflow: 'hidden' }}>
                        <div style={{ background: '#F8F9FA', padding: '10px 14px', borderBottom: '1px solid #E5E7EB', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong style={{ fontSize: '14px', color: '#1D1D1F', textTransform: 'uppercase' }}>
                                MARKS CARD - {formatKarnatakaExamLabel(card.examName)}
                            </strong>
                            <span style={{ fontSize: '12px', color: '#6E6E73' }}>
                                {card.examDate ? `Date: ${new Date(card.examDate).toLocaleDateString('en-IN')}` : ''}
                            </span>
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                            <thead>
                                <tr style={{ background: '#F3F4F6' }}>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px 12px', textAlign: 'left' }}>Subject</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Marks</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Max Marks</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Percentage</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Grade</th>
                                </tr>
                            </thead>
                            <tbody>
                                {card.rows.map((mark) => {
                                    const pct = getKarnatakaPercentage(mark.marks_obtained, mark.max_marks);
                                    const info = getKarnatakaGradeInfo(mark.marks_obtained, mark.max_marks);
                                    return (
                                        <tr key={mark.id}>
                                            <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px 12px', fontWeight: 600 }}>{mark.subject_name}</td>
                                            <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center' }}>{mark.marks_obtained}</td>
                                            <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center' }}>{mark.max_marks}</td>
                                            <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center' }}>{pct}%</td>
                                            <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center', fontWeight: 700 }}>{info.grade}</td>
                                        </tr>
                                    );
                                })}
                                <tr style={{ background: '#F3F4F6', fontWeight: 800 }}>
                                    <td style={{ padding: '9px 12px' }}>TOTAL FINAL MARKS</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{card.totalObtained}</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{card.totalMax}</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{card.percentage}%</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{card.grade}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                ))}

                {/* Separate Annual Marks Card (when SA2 marks exist) */}
                {(selectedCard === 'all' || selectedCard === 'annual') && annualMarksheet && (
                    <div style={{ marginBottom: '26px', border: '1px solid #A7F3D0', borderRadius: '10px', overflow: 'hidden' }}>
                        <div style={{ background: '#ECFDF5', padding: '10px 14px', borderBottom: '1px solid #A7F3D0' }}>
                            <strong style={{ fontSize: '14px', color: '#065F46', textTransform: 'uppercase' }}>
                                ANNUAL MARKS CARD
                            </strong>
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                            <thead>
                                <tr style={{ background: '#F3F4F6' }}>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px 12px', textAlign: 'left' }}>Subject</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Marks</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Max Marks</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Percentage</th>
                                    <th style={{ borderBottom: '1px solid #D1D5DB', padding: '8px', textAlign: 'center' }}>Grade</th>
                                </tr>
                            </thead>
                            <tbody>
                                {annualMarksheet.rows.map((r) => (
                                    <tr key={r.subjectKey}>
                                        <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px 12px', fontWeight: 600 }}>{r.subjectName}</td>
                                        <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center' }}>{r.annualTotal}</td>
                                        <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center' }}>{r.annualMax}</td>
                                        <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center' }}>{r.percentage}%</td>
                                        <td style={{ borderBottom: '1px solid #E5E7EB', padding: '8px', textAlign: 'center', fontWeight: 700 }}>{r.gradeInfo.grade}</td>
                                    </tr>
                                ))}
                                <tr style={{ background: '#F3F4F6', fontWeight: 800 }}>
                                    <td style={{ padding: '9px 12px' }}>TOTAL FINAL MARKS</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{annualMarksheet.grandTotal}</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{annualMarksheet.grandMax}</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{annualMarksheet.percentage}%</td>
                                    <td style={{ padding: '9px', textAlign: 'center' }}>{annualMarksheet.gradeInfo.grade}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                )}

                {marks.length === 0 && (
                    <div style={{ padding: '32px', textAlign: 'center', border: '1px solid #E5E7EB', borderRadius: '10px', marginBottom: '24px' }}>
                        No marks recorded yet.
                    </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '56px' }}>
                    <div style={{ textAlign: 'center', width: '180px', borderTop: '1px solid #333', paddingTop: '8px', fontSize: '13px' }}>
                        Class Teacher
                    </div>
                    <div style={{ textAlign: 'center', width: '180px', borderTop: '1px solid #333', paddingTop: '8px', fontSize: '13px' }}>
                        Principal
                    </div>
                    <div style={{ textAlign: 'center', width: '180px', borderTop: '1px solid #333', paddingTop: '8px', fontSize: '13px' }}>
                        Parent
                    </div>
                </div>
            </div>

            <PrintOptionsModal
                isOpen={showPrintOptions}
                docKind="report_card"
                documentLabel={
                    selectedCard === 'annual'
                        ? 'Annual Marks Card'
                        : selectedCard === 'all'
                        ? 'Report Card'
                        : groupedExamCards.find((c) => c.examId === selectedCard)?.examName || 'Marks Card'
                }
                onClose={() => setShowPrintOptions(false)}
                onPrint={handleConfirmPrint}
            />
        </div>
    );
}
