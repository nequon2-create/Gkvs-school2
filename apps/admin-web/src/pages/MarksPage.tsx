import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { usePhotoLightbox } from '../context/PhotoLightboxContext';
import { CachedImage } from '../components/common/CachedImage';
import { UploadMarksModal } from '../components/marks/UploadMarksModal';
import { MarksCard } from '../components/marks/MarksCard';
import { compareKarnatakaExams, getKarnatakaGradeInfo, getKarnatakaPercentage, normalizeExamSlot } from '../utils/karnatakaBoard';
import { prefetchCachedMedia } from '../utils/mediaCache';
import { getWebCache, invalidateWebCache, setWebCache } from '../utils/webDataCache';

const CLASS_COLORS = [
    'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
    'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
    'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
    'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
    'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
    'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
    'linear-gradient(135deg, #ff9a56 0%, #ff6a88 100%)',
    'linear-gradient(135deg, #fbc2eb 0%, #a6c1ee 100%)',
    'linear-gradient(135deg, #f77062 0%, #fe5196 100%)',
];

interface Student {
    id: string;
    full_name: string;
    registration_number: string;
    gender?: string;
    class_id?: string;
    photo_url?: string;
    classes?: { class_name: string };
    avgMarks: number;
}

export function MarksPage() {
    const { openPhoto } = usePhotoLightbox();
    const [selectedClass, setSelectedClass] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedYear, setSelectedYear] = useState('');
    const [selectedExam, setSelectedExam] = useState('');
    const [selectedFilterClass, setSelectedFilterClass] = useState('');
    const [selectedGender, setSelectedGender] = useState('all');
    const [students, setStudents] = useState<Student[]>([]);
    const [classes, setClasses] = useState<any[]>([]);
    const [academicYears, setAcademicYears] = useState<any[]>([]);
    const [showUpload, setShowUpload] = useState(false);
    const [selectedStudentForCard, setSelectedStudentForCard] = useState<string | null>(null);

    // Spreadsheet Workspace States
    const [workspaceYear, setWorkspaceYear] = useState('');
    const [workspaceExam, setWorkspaceExam] = useState('');
    const [customExamName, setCustomExamName] = useState('');
    const [isCustomExam, setIsCustomExam] = useState(false);
    const [workspaceStudents, setWorkspaceStudents] = useState<any[]>([]);
    const [gridMarks, setGridMarks] = useState<Record<string, Record<string, { id?: string; obtained: string }>>>({});
    const [gridRemarks, setGridRemarks] = useState<Record<string, string>>({});
    const [workspaceMaxMarksMap, setWorkspaceMaxMarksMap] = useState<Record<string, number>>({});
    const [workspaceSubjects, setWorkspaceSubjects] = useState<any[]>([]);
    const [selectedWorkspaceSubjectIds, setSelectedWorkspaceSubjectIds] = useState<string[]>([]);
    const [globalMaxMarks, setGlobalMaxMarks] = useState<string>('100');
    const [isSheetGenerated, setIsSheetGenerated] = useState(false);
    const [workspaceExams, setWorkspaceExams] = useState<any[]>([]);
    const [loadingWorkspace, setLoadingWorkspace] = useState(false);
    const [savingWorkspace, setSavingWorkspace] = useState(false);

    useEffect(() => {
        void Promise.resolve().then(() => fetchClasses());
        void Promise.resolve().then(() => fetchAcademicYears());
        void Promise.resolve().then(() => fetchAllStudents());
    }, []);

    const fetchClasses = async () => {
        const cached = getWebCache<any[]>('marks_classes', 10 * 60 * 1000);
        if (cached) {
            setClasses(cached);
            return;
        }
        const { data } = await supabase
            .from('classes')
            .select('id, class_name, section, numeric_value')
            .order('numeric_value', { ascending: true });
        const list = data || [];
        setClasses(list);
        setWebCache('marks_classes', list);
    };

    const fetchAcademicYears = async () => {
        const cached = getWebCache<any[]>('marks_academic_years', 10 * 60 * 1000);
        if (cached) {
            setAcademicYears(cached);
            const current = cached.find(y => y.is_current);
            if (current) {
                setWorkspaceYear(current.id);
                setSelectedYear(current.id);
            } else if (cached.length > 0) {
                setWorkspaceYear(cached[0].id);
                setSelectedYear(cached[0].id);
            }
            return;
        }

        const { data } = await supabase
            .from('academic_years')
            .select('id, year_name, is_current')
            .order('year_name', { ascending: false });
        const list = data || [];
        setAcademicYears(list);
        setWebCache('marks_academic_years', list);
        
        // Default to current year in workspace
        const current = list.find(y => y.is_current);
        if (current) {
            setWorkspaceYear(current.id);
            setSelectedYear(current.id);
        } else if (list.length > 0) {
            setWorkspaceYear(list[0].id);
            setSelectedYear(list[0].id);
        }
    };

    const fetchAllStudents = async (forceRefresh = false) => {
        if (!forceRefresh) {
            const cached = getWebCache<Student[]>('marks_students_averages', 3 * 60 * 1000);
            if (cached) {
                setStudents(cached);
                void prefetchCachedMedia(cached.map((s) => s.photo_url), 40);
                return;
            }
        }

        const { data: currentYear } = await supabase
            .from('academic_years')
            .select('id')
            .eq('is_current', true)
            .single();

        if (!currentYear) return;

        const { data, error } = await supabase.rpc('get_students_marks_averages', {
            p_academic_year_id: currentYear.id,
        });

        if (error) {
            console.error('Error fetching students marks averages:', error);
            return;
        }

        const studentsWithAvg: Student[] = (data || []).map((row: any) => ({
            id: row.id,
            full_name: row.full_name,
            registration_number: row.registration_number,
            gender: row.gender || undefined,
            class_id: row.class_id || undefined,
            photo_url: row.photo_url || undefined,
            classes: row.class_name ? { class_name: row.class_name } : undefined,
            avgMarks: Number(row.avg_marks) || 0,
        }));

        setStudents(studentsWithAvg);
        setWebCache('marks_students_averages', studentsWithAvg);
        void prefetchCachedMedia(studentsWithAvg.map((s) => s.photo_url), 40);
    };

    const handleClassClick = (classId: string) => {
        setSelectedClass(classId);
        setIsSheetGenerated(false);
    };

    const [resolvedExamId, setResolvedExamId] = useState<string | null>(null);

    const handleApplyFilter = async () => {
        let currentExamId: string | null = null;

        // Try to find the exact exam UUID based on selected filters
        if (selectedExam && selectedYear) {
            let examQuery = supabase
                .from('exams')
                .select('id')
                .eq('academic_year_id', selectedYear);

            if (selectedFilterClass) {
                examQuery = examQuery.eq('class_id', selectedFilterClass);
            }

            examQuery = examQuery.or(`id.eq.${selectedExam},exam_type.eq.${selectedExam},exam_name.eq.${selectedExam}`);

            const { data: examData } = await examQuery.limit(1).maybeSingle();

            if (examData) {
                currentExamId = examData.id;
            }
        }

        setResolvedExamId(currentExamId);

        // Fetch students with marks for selected filters
        let query = supabase.from('students').select(`
            id,
            full_name,
            registration_number,
            gender,
            photo_url,
            class_id,
            classes (class_name)
        `);

        query = query.eq('is_active', true);

        if (selectedFilterClass) {
            query = query.eq('class_id', selectedFilterClass);
        }

        if (selectedYear) {
            query = query.eq('academic_year_id', selectedYear);
        }

        const { data: studentsData } = await query;

        // Fetch marks for selected exam
        if (studentsData) {
            const studentsWithMarks = await Promise.all(
                studentsData.map(async (student) => {
                    let marksQuery = supabase
                        .from('marks')
                        .select('marks_obtained, max_marks')
                        .eq('student_id', student.id);

                    if (currentExamId) {
                        marksQuery = marksQuery.eq('exam_id', currentExamId);
                    }

                    const { data: examMarks } = await marksQuery;

                    const total = examMarks?.reduce((sum, m) => sum + m.marks_obtained, 0) || 0;
                    const totalMax = examMarks?.reduce((sum, m) => sum + (m.max_marks || 100), 0) || 0;
                    const avgMarks = totalMax > 0 ? Math.round((total / totalMax) * 100) : 0;

                    return {
                        ...student,
                        classes: Array.isArray(student.classes) ? student.classes[0] : student.classes,
                        avgMarks
                    } as Student;
                })
            );

            setStudents(studentsWithMarks);
        }
    };

    // Workspace Helper Functions
    const fetchWorkspaceSubjects = async (classId: string) => {
        const { data } = await supabase
            .from('subjects')
            .select('id, subject_name, subject_code, class_id')
            .eq('class_id', classId)
            .order('subject_name');
        
        if (data) {
            const unique: any[] = [];
            const seen = new Set<string>();
            for (const item of data) {
                const nameKey = item.subject_name.trim().toLowerCase();
                if (!seen.has(nameKey)) {
                    seen.add(nameKey);
                    unique.push(item);
                }
            }

            setWorkspaceSubjects(unique);
        } else {
            setWorkspaceSubjects([]);
        }
    };

    const fetchWorkspaceExams = async (classId: string, yearId: string) => {
        const { data } = await supabase
            .from('exams')
            .select('id, exam_name, exam_type, exam_date, is_published')
            .eq('class_id', classId)
            .eq('academic_year_id', yearId);
        const sorted = [...(data || [])].sort(compareKarnatakaExams);
        setWorkspaceExams(sorted);
    };

    const fetchWorkspaceStudents = async (classId: string, yearId: string) => {
        const { data: studentsData } = await supabase
            .from('students')
            .select('id, full_name, registration_number, roll_number')
            .eq('class_id', classId)
            .eq('academic_year_id', yearId)
            .eq('is_active', true)
            .order('roll_number', { ascending: true })
            .order('full_name', { ascending: true });
        setWorkspaceStudents(studentsData || []);
    };

    const fetchExistingMarks = async (examId: string) => {
        const { data, error } = await supabase
            .from('marks')
            .select('id, student_id, subject_id, marks_obtained, max_marks, remarks')
            .eq('exam_id', examId);
        
        if (error) {
            console.error('Error fetching existing marks:', error);
            return;
        }

        const marksMap: Record<string, Record<string, { id?: string; obtained: string }>> = {};
        const maxMarksMap: Record<string, number> = {};
        const remarksMap: Record<string, string> = {};

        // Default max marks for all class subjects
        workspaceSubjects.forEach(sub => {
            maxMarksMap[sub.id] = 100;
        });

        if (data && data.length > 0) {
            data.forEach(m => {
                if (!marksMap[m.student_id]) {
                    marksMap[m.student_id] = {};
                }
                marksMap[m.student_id][m.subject_id] = {
                    id: m.id,
                    obtained: String(m.marks_obtained)
                };
                maxMarksMap[m.subject_id] = m.max_marks || 100;
                if (m.remarks) {
                    remarksMap[m.student_id] = m.remarks;
                }
            });
        }
        setGridMarks(marksMap);
        setWorkspaceMaxMarksMap(maxMarksMap);
        setGridRemarks(remarksMap);
    };

    // Workspace Data loading Effect
    useEffect(() => {
        if (!selectedClass || !workspaceYear) return;

        const loadWorkspaceData = async () => {
            setLoadingWorkspace(true);
            try {
                await Promise.all([
                    fetchWorkspaceSubjects(selectedClass),
                    fetchWorkspaceStudents(selectedClass, workspaceYear),
                    fetchWorkspaceExams(selectedClass, workspaceYear)
                ]);
            } catch (err) {
                console.error('Error loading workspace data:', err);
            } finally {
                setLoadingWorkspace(false);
            }
        };

        loadWorkspaceData();
    }, [selectedClass, workspaceYear]);

    // Auto-select all subjects by default when they are loaded
    useEffect(() => {
        if (workspaceSubjects.length > 0) {
            setSelectedWorkspaceSubjectIds(workspaceSubjects.map(s => s.id));
        } else {
            setSelectedWorkspaceSubjectIds([]);
        }
    }, [workspaceSubjects]);

    // Workspace Marks fetching Effect
    useEffect(() => {
        if (!selectedClass || !workspaceYear || !isSheetGenerated || workspaceSubjects.length === 0) {
            setGridMarks({});
            setGridRemarks({});
            return;
        }

        const examName = isCustomExam ? customExamName.trim() : workspaceExam;
        if (!examName) {
            setGridMarks({});
            setGridRemarks({});
            return;
        }

        let resolvedExamId = '';
        const targetSlot = normalizeExamSlot(examName);
        const existing = workspaceExams.find(
            (e) =>
                e.id === examName ||
                e.exam_name.trim().toLowerCase() === examName.trim().toLowerCase() ||
                (targetSlot && normalizeExamSlot(e.exam_name, e.exam_type) === targetSlot)
        );
        if (existing) {
            resolvedExamId = existing.id;
        }

        if (resolvedExamId) {
            fetchExistingMarks(resolvedExamId);
        } else {
            setGridMarks({});
            setGridRemarks({});
            const defaults: Record<string, number> = {};
            workspaceSubjects.forEach(s => {
                defaults[s.id] = 100;
            });
            setWorkspaceMaxMarksMap(defaults);
        }
    }, [isSheetGenerated, workspaceExam, workspaceExams, workspaceSubjects, isCustomExam, customExamName, workspaceYear, selectedClass]);

    // Validation & Helpers for grid
    const isMarkInvalid = (obtainedStr: string, maxMarks: number): boolean => {
        if (obtainedStr === '') return false;
        const obtained = parseFloat(obtainedStr);
        return isNaN(obtained) || obtained < 0 || obtained > maxMarks;
    };

    const getRowGrade = (obtainedStr: string, maxMarks: number): string => {
        const obtained = parseFloat(obtainedStr);
        if (isNaN(obtained) || maxMarks <= 0) return '-';
        return getKarnatakaGradeInfo(obtained, maxMarks).grade;
    };

    const handleMarkChange = (studentId: string, subjectId: string, value: string) => {
        const cleaned = value.replace(/[^0-9.]/g, '');
        setGridMarks(prev => ({
            ...prev,
            [studentId]: {
                ...prev[studentId],
                [subjectId]: {
                    ...prev[studentId]?.[subjectId],
                    obtained: cleaned
                }
            }
        }));
    };

    const handleRemarksChange = (studentId: string, value: string) => {
        setGridRemarks(prev => ({
            ...prev,
            [studentId]: value
        }));
    };

    const handleMaxMarksChange = (subjectId: string, value: number) => {
        setWorkspaceMaxMarksMap(prev => ({
            ...prev,
            [subjectId]: value
        }));
    };

    const handleApplyGlobalMaxMarks = () => {
        const parsed = parseInt(globalMaxMarks);
        if (isNaN(parsed) || parsed <= 0) {
            alert('Please enter a valid positive number for Max Marks.');
            return;
        }

        const updatedMaxMap = { ...workspaceMaxMarksMap };
        selectedWorkspaceSubjectIds.forEach(subId => {
            updatedMaxMap[subId] = parsed;
        });
        setWorkspaceMaxMarksMap(updatedMaxMap);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, sIdx: number, subIdx: number) => {
        if (e.key === 'ArrowDown' || e.key === 'Enter') {
            e.preventDefault();
            const nextInput = document.getElementById(`mark-input-${sIdx + 1}-${subIdx}`) as HTMLInputElement;
            if (nextInput) {
                nextInput.focus();
                nextInput.select();
            }
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const prevInput = document.getElementById(`mark-input-${sIdx - 1}-${subIdx}`) as HTMLInputElement;
            if (prevInput) {
                prevInput.focus();
                prevInput.select();
            }
        }
    };

    // Save/Publish marks handler
    const handleSaveWorkspace = async (publish: boolean) => {
        if (!selectedClass || !workspaceYear) {
            alert('Please select class and academic year.');
            return;
        }

        let finalExamName = '';
        if (isCustomExam) {
            if (!customExamName.trim()) {
                alert('Please enter a custom exam name.');
                return;
            }
            finalExamName = customExamName.trim();
        } else {
            if (!workspaceExam) {
                alert('Please select or enter an exam.');
                return;
            }
            finalExamName = workspaceExam;
        }

        const visibleSubjects = workspaceSubjects.filter(sub => selectedWorkspaceSubjectIds.includes(sub.id));

        const invalidMaxMarks = [];
        for (const subject of visibleSubjects) {
            const maxVal = workspaceMaxMarksMap[subject.id];
            if (maxVal === undefined || isNaN(maxVal) || maxVal <= 0) {
                invalidMaxMarks.push(subject.subject_name);
            }
        }
        if (invalidMaxMarks.length > 0) {
            alert(`Max marks must be greater than 0 for: ${invalidMaxMarks.join(', ')}`);
            return;
        }

        const invalidMarks = [];
        for (const student of workspaceStudents) {
            for (const subject of visibleSubjects) {
                const markObj = gridMarks[student.id]?.[subject.id];
                const maxMarks = workspaceMaxMarksMap[subject.id] || 100;
                if (markObj && markObj.obtained !== '') {
                    const num = parseFloat(markObj.obtained);
                    if (isNaN(num) || num < 0 || num > maxMarks) {
                        invalidMarks.push(`${student.full_name} (${subject.subject_name})`);
                    }
                }
            }
        }

        if (invalidMarks.length > 0) {
            alert(`Invalid marks entered (must be between 0 and Max Marks):\n${invalidMarks.slice(0, 10).join('\n')}${invalidMarks.length > 10 ? '\n...and others' : ''}`);
            return;
        }

        setSavingWorkspace(true);

        try {
            let examId = '';
            const targetSlot = normalizeExamSlot(finalExamName);
            const existingExam = workspaceExams.find(
                (e) =>
                    e.id === workspaceExam ||
                    e.exam_name.trim().toLowerCase() === finalExamName.trim().toLowerCase() ||
                    (targetSlot && normalizeExamSlot(e.exam_name, e.exam_type) === targetSlot)
            );

            if (existingExam) {
                examId = existingExam.id;
                if (existingExam.is_published !== publish) {
                    await supabase
                        .from('exams')
                        .update({ is_published: publish })
                        .eq('id', examId);
                }
            } else {
                const { data: newExam, error: examErr } = await supabase
                    .from('exams')
                    .insert({
                        exam_name: finalExamName,
                        exam_type: finalExamName,
                        class_id: selectedClass,
                        academic_year_id: workspaceYear,
                        exam_date: new Date().toISOString().split('T')[0],
                        is_published: publish
                    })
                    .select()
                    .single();

                if (examErr) throw examErr;
                examId = newExam.id;
            }

            // Delete existing marks for these students, this exam, and visible subjects to allow clearing entries
            const studentIds = workspaceStudents.map(s => s.id);
            const visibleSubjectIds = visibleSubjects.map(s => s.id);
            if (studentIds.length > 0 && visibleSubjectIds.length > 0) {
                const { error: deleteErr } = await supabase
                    .from('marks')
                    .delete()
                    .eq('exam_id', examId)
                    .in('student_id', studentIds)
                    .in('subject_id', visibleSubjectIds);

                if (deleteErr) throw deleteErr;
            }

            // Prepare marks records to upsert
            const recordsToUpsert = [];
            for (const student of workspaceStudents) {
                const studentMarks = gridMarks[student.id] || {};
                const studentRemarks = gridRemarks[student.id] || null;
                for (const subject of visibleSubjects) {
                    const markObj = studentMarks[subject.id];
                    const maxMarks = workspaceMaxMarksMap[subject.id] || 100;
                    if (markObj && markObj.obtained !== '') {
                        const marksObtained = parseFloat(markObj.obtained);
                        recordsToUpsert.push({
                            student_id: student.id,
                            exam_id: examId,
                            subject_id: subject.id,
                            marks_obtained: marksObtained,
                            max_marks: maxMarks,
                            percentage: getKarnatakaPercentage(marksObtained, maxMarks),
                            grade: getKarnatakaGradeInfo(marksObtained, maxMarks).grade,
                            remarks: studentRemarks
                        });
                    }
                }
            }

            if (recordsToUpsert.length > 0) {
                const { error: upsertErr } = await supabase
                    .from('marks')
                    .upsert(recordsToUpsert, { onConflict: 'student_id,exam_id,subject_id' });
                
                if (upsertErr) throw upsertErr;
            }

            alert(publish ? 'Marks successfully published!' : 'Marks draft saved successfully!');

            await fetchWorkspaceExams(selectedClass, workspaceYear);
            invalidateWebCache('marks_students_averages');
            fetchAllStudents(true);
            if (!existingExam) {
                setWorkspaceExam(examId);
            }

        } catch (err) {
            console.error('Error saving marks:', err);
            alert('Failed to save marks.');
        } finally {
            setSavingWorkspace(false);
        }
    };

    const handleDeleteWorkspaceExamMarks = async () => {
        if (!selectedClass) return;
        const examTitle = isCustomExam ? customExamName.trim() : workspaceExam;
        const existingExam = workspaceExams.find(e => e.id === workspaceExam || e.exam_name === examTitle);
        if (!existingExam) {
            alert('No saved exam marks found in the database for this selection.');
            return;
        }
        if (!window.confirm(`Permanently delete ALL saved marks for "${existingExam.exam_name}" in this class? This removes them from Student Profiles, App History, Report Cards, and Leaderboard.`)) {
            return;
        }

        setSavingWorkspace(true);
        try {
            const { error: delErr } = await supabase
                .from('marks')
                .delete()
                .eq('exam_id', existingExam.id);
            if (delErr) throw delErr;

            await supabase.from('exams').delete().eq('id', existingExam.id);

            setGridMarks({});
            setGridRemarks({});
            setIsSheetGenerated(false);
            setWorkspaceExam('');
            await fetchWorkspaceExams(selectedClass, workspaceYear);
            invalidateWebCache('marks_students_averages');
            fetchAllStudents(true);
            alert(`Deleted "${existingExam.exam_name}" marks from all places.`);
        } catch (err) {
            console.error('Error deleting workspace exam marks:', err);
            alert('Failed to delete exam marks.');
        } finally {
            setSavingWorkspace(false);
        }
    };
    const renderSpreadsheetWorkspace = () => {
        const activeClassObj = classes.find(c => c.id === selectedClass);
        const className = activeClassObj ? `${activeClassObj.class_name} Class` : 'Selected Class';
        const visibleSubjects = workspaceSubjects.filter(sub => selectedWorkspaceSubjectIds.includes(sub.id));

        // Graded count matches students who have at least one subject mark entered
        const gradedCount = workspaceStudents.filter(student => {
            const studentMarks = gridMarks[student.id];
            if (!studentMarks) return false;
            return Object.values(studentMarks).some(m => m.obtained !== '');
        }).length;
        const totalCount = workspaceStudents.length;

        return (
            <div className="workspace-container" style={{ padding: '32px', background: '#F5F5F7', minHeight: '100vh', borderRadius: '24px' }}>
                <div style={{ marginBottom: '24px' }}>
                    <button
                        onClick={() => setSelectedClass(null)}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: '#0071E3',
                            fontSize: '16px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: 0
                        }}
                    >
                        <span>←</span> Back to Classes
                    </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
                    <div>
                        <h1 style={{ fontSize: '28px', fontWeight: '700', color: '#1D1D1F', margin: '0 0 4px 0' }}>
                            📝 Gradebook Grid - {className}
                        </h1>
                        <p style={{ fontSize: '15px', color: '#86868B', margin: 0 }}>
                            Enter and publish marks directly for this class.
                        </p>
                    </div>
                </div>

                <div
                    style={{
                        background: '#fff',
                        border: '1px solid rgba(0,0,0,0.08)',
                        borderRadius: '20px',
                        padding: '24px',
                        marginBottom: '32px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.02)'
                    }}
                >
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                            gap: '20px',
                            alignItems: 'end'
                        }}
                    >
                        <div>
                            <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px', fontWeight: '500' }}>
                                Academic Year
                            </label>
                            <select
                                value={workspaceYear}
                                onChange={(e) => {
                                    setWorkspaceYear(e.target.value);
                                    setIsSheetGenerated(false);
                                }}
                                style={{
                                    width: '100%',
                                    height: '44px',
                                    padding: '0 12px',
                                    borderRadius: '10px',
                                    border: '1px solid rgba(0,0,0,0.15)',
                                    fontSize: '15px',
                                    background: '#fff'
                                }}
                            >
                                <option value="">Select Year</option>
                                {academicYears.map((year) => (
                                    <option key={year.id} value={year.id}>
                                        {year.year_name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px', fontWeight: '500' }}>
                                Exam Name
                            </label>
                            {!isCustomExam ? (
                                <select
                                    value={workspaceExam}
                                    onChange={(e) => {
                                        setIsSheetGenerated(false);
                                        if (e.target.value === 'CUSTOM') {
                                            setIsCustomExam(true);
                                            setWorkspaceExam('');
                                        } else {
                                            setWorkspaceExam(e.target.value);
                                            setIsCustomExam(false);
                                        }
                                    }}
                                    style={{
                                        width: '100%',
                                        height: '44px',
                                        padding: '0 12px',
                                        borderRadius: '10px',
                                        border: '1px solid rgba(0,0,0,0.15)',
                                        fontSize: '15px',
                                        background: '#fff'
                                    }}
                                >
                                    <option value="">Select Exam</option>
                                    {(['FA1', 'FA2', 'SA1', 'FA3', 'FA4', 'SA2'] as const).map((slotName) => {
                                        const existing = workspaceExams.find(
                                            (e) => normalizeExamSlot(e.exam_name, e.exam_type) === slotName
                                        );
                                        if (existing) {
                                            return (
                                                <option key={slotName} value={existing.id}>
                                                    {slotName} ({existing.is_published ? 'Published' : 'Draft'})
                                                </option>
                                            );
                                        }
                                        return (
                                            <option key={slotName} value={slotName}>
                                                {slotName}
                                            </option>
                                        );
                                    })}
                                    {workspaceExams
                                        .filter((e) => !normalizeExamSlot(e.exam_name, e.exam_type))
                                        .sort(compareKarnatakaExams)
                                        .map((ex) => (
                                            <option key={ex.id} value={ex.id}>
                                                {ex.exam_name} ({ex.is_published ? 'Published' : 'Draft'})
                                            </option>
                                        ))}
                                    <option value="CUSTOM">+ Create Custom Exam...</option>
                                </select>
                            ) : (
                                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%' }}>
                                    <input
                                        type="text"
                                        placeholder="Enter Custom Exam Name..."
                                        value={customExamName}
                                        onChange={(e) => {
                                            setCustomExamName(e.target.value);
                                            setIsSheetGenerated(false);
                                        }}
                                        style={{
                                            flex: 1,
                                            height: '44px',
                                            padding: '0 12px',
                                            borderRadius: '10px',
                                            border: '1px solid rgba(0,0,0,0.15)',
                                            fontSize: '15px'
                                        }}
                                    />
                                    <button
                                        onClick={() => {
                                            setIsCustomExam(false);
                                            setCustomExamName('');
                                            setIsSheetGenerated(false);
                                        }}
                                        style={{
                                            height: '44px',
                                            padding: '0 12px',
                                            background: '#E5E7EB',
                                            border: 'none',
                                            borderRadius: '10px',
                                            cursor: 'pointer',
                                            fontSize: '13px',
                                            color: '#1D1D1F'
                                        }}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            )}
                        </div>

                        {!isSheetGenerated ? (
                            <div>
                                <button
                                    onClick={() => {
                                        const examName = isCustomExam ? customExamName.trim() : workspaceExam;
                                        if (!workspaceYear || !examName) {
                                            alert('Please select Academic Year and Exam Name.');
                                            return;
                                        }
                                        setIsSheetGenerated(true);
                                    }}
                                    disabled={isCustomExam ? !customExamName.trim() : !workspaceExam}
                                    style={{
                                        width: '100%',
                                        height: '44px',
                                        background: (isCustomExam ? customExamName.trim() : workspaceExam) ? '#0071E3' : '#E5E7EB',
                                        color: (isCustomExam ? customExamName.trim() : workspaceExam) ? '#fff' : '#86868B',
                                        border: 'none',
                                        borderRadius: '10px',
                                        cursor: (isCustomExam ? customExamName.trim() : workspaceExam) ? 'pointer' : 'not-allowed',
                                        fontSize: '15px',
                                        fontWeight: '600'
                                    }}
                                >
                                    ⚡ Generate Sheet
                                </button>
                            </div>
                        ) : (
                            <div>
                                <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px', fontWeight: '500' }}>
                                    One-Time Max Marks (All Subjects)
                                </label>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <input
                                        type="text"
                                        placeholder="100"
                                        value={globalMaxMarks}
                                        onChange={(e) => setGlobalMaxMarks(e.target.value.replace(/[^0-9]/g, ''))}
                                        style={{
                                            flex: 1,
                                            height: '44px',
                                            padding: '0 12px',
                                            borderRadius: '10px',
                                            border: '1px solid rgba(0,0,0,0.15)',
                                            fontSize: '15px',
                                            textAlign: 'center'
                                        }}
                                    />
                                    <button
                                        onClick={handleApplyGlobalMaxMarks}
                                        style={{
                                            height: '44px',
                                            padding: '0 16px',
                                            background: '#0071E3',
                                            color: '#fff',
                                            border: 'none',
                                            borderRadius: '10px',
                                            cursor: 'pointer',
                                            fontSize: '14px',
                                            fontWeight: '600'
                                        }}
                                    >
                                        Apply
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {isSheetGenerated && workspaceSubjects.length > 0 && (
                        <>
                            <div style={{ borderTop: '1px solid #E5E7EB', margin: '20px 0' }} />
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                    <label style={{ fontSize: '13px', color: '#86868B', fontWeight: '500' }}>
                                        📚 Select Subjects to Include in Sheet
                                    </label>
                                    <div style={{ display: 'flex', gap: '8px' }}>
                                        <button
                                            onClick={() => setSelectedWorkspaceSubjectIds(workspaceSubjects.map(s => s.id))}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: '#0071E3',
                                                fontSize: '13px',
                                                fontWeight: '600',
                                                cursor: 'pointer',
                                                padding: 0
                                            }}
                                        >
                                            Select All
                                        </button>
                                        <span style={{ color: '#86868B', fontSize: '13px' }}>|</span>
                                        <button
                                            onClick={() => setSelectedWorkspaceSubjectIds([])}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: '#0071E3',
                                                fontSize: '13px',
                                                fontWeight: '600',
                                                cursor: 'pointer',
                                                padding: 0
                                            }}
                                        >
                                            Deselect All
                                        </button>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                    {workspaceSubjects.map((subject) => {
                                        const isSelected = selectedWorkspaceSubjectIds.includes(subject.id);
                                        return (
                                            <button
                                                key={subject.id}
                                                onClick={() => {
                                                    setSelectedWorkspaceSubjectIds(prev =>
                                                        isSelected
                                                            ? prev.filter(id => id !== subject.id)
                                                            : [...prev, subject.id]
                                                    );
                                                }}
                                                style={{
                                                    padding: '8px 16px',
                                                    borderRadius: '20px',
                                                    border: isSelected ? '1px solid #0071E3' : '1px solid rgba(0,0,0,0.15)',
                                                    background: isSelected ? '#0071E3' : '#fff',
                                                    color: isSelected ? '#fff' : '#1D1D1F',
                                                    fontSize: '13px',
                                                    fontWeight: '600',
                                                    cursor: 'pointer',
                                                    transition: 'all 0.2s',
                                                    boxShadow: isSelected ? '0 2px 8px rgba(0,113,227,0.15)' : 'none'
                                                }}
                                            >
                                                {subject.subject_name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </>
                    )}
                </div>

                <div
                    style={{
                        background: '#fff',
                        border: '1px solid rgba(0,0,0,0.08)',
                        borderRadius: '20px',
                        padding: '32px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
                        minHeight: '400px'
                    }}
                >
                    {loadingWorkspace ? (
                        <div style={{ textAlign: 'center', paddingTop: '100px' }}>
                            <div className="spinner" style={{ marginBottom: '16px' }}></div>
                            <p style={{ color: '#86868B' }}>Fetching class roster and marks...</p>
                        </div>
                    ) : !isSheetGenerated ? (
                        <div style={{ textAlign: 'center', paddingTop: '120px', color: '#86868B' }}>
                            <span style={{ fontSize: '48px', display: 'block', marginBottom: '16px' }}>📝</span>
                            <h3 style={{ fontSize: '18px', fontWeight: '600', color: '#1D1D1F', marginBottom: '8px' }}>
                                Awaiting Configuration
                            </h3>
                            <p style={{ fontSize: '14px', margin: 0 }}>
                                Please select Academic Year, Exam Name, and click "Generate Sheet" to open the sheet.
                            </p>
                        </div>
                    ) : workspaceStudents.length === 0 ? (
                        <div style={{ textAlign: 'center', paddingTop: '120px', color: '#86868B' }}>
                            <span style={{ fontSize: '48px', display: 'block', marginBottom: '16px' }}>👥</span>
                            <h3 style={{ fontSize: '18px', fontWeight: '600', color: '#1D1D1F', marginBottom: '8px' }}>
                                No Active Students
                            </h3>
                            <p style={{ fontSize: '14px', margin: 0 }}>
                                No active students were found in this class for the selected academic year.
                            </p>
                        </div>
                    ) : workspaceSubjects.length === 0 ? (
                        <div style={{ textAlign: 'center', paddingTop: '120px', color: '#86868B' }}>
                            <span style={{ fontSize: '48px', display: 'block', marginBottom: '16px' }}>📚</span>
                            <h3 style={{ fontSize: '18px', fontWeight: '600', color: '#1D1D1F', marginBottom: '8px' }}>
                                No Class Subjects
                            </h3>
                            <p style={{ fontSize: '14px', margin: 0 }}>
                                No subjects were found registered for this class. Please setup subjects in school configuration first.
                            </p>
                        </div>
                    ) : selectedWorkspaceSubjectIds.length === 0 ? (
                        <div style={{ textAlign: 'center', paddingTop: '120px', color: '#86868B' }}>
                            <span style={{ fontSize: '48px', display: 'block', marginBottom: '16px' }}>👁️</span>
                            <h3 style={{ fontSize: '18px', fontWeight: '600', color: '#1D1D1F', marginBottom: '8px' }}>
                                No Subjects Selected
                            </h3>
                            <p style={{ fontSize: '14px', margin: 0 }}>
                                Please select at least one subject from the panel above to edit marks.
                            </p>
                        </div>
                    ) : (
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                                <div style={{ fontSize: '15px', color: '#86868B' }}>
                                    💡 <strong>Tip:</strong> Use your <strong>Arrow Keys</strong> or <strong>Enter</strong> to move and edit marks in any direction!
                                </div>
                                <div style={{ fontSize: '14px', fontWeight: '600', color: '#1D1D1F', background: '#F5F5F7', padding: '6px 12px', borderRadius: '20px' }}>
                                    Graded: {gradedCount} / {totalCount} Students
                                </div>
                            </div>

                            <div style={{ overflowX: 'auto', width: '100%', border: '1px solid #E5E7EB', borderRadius: '12px', marginBottom: '32px' }}>
                                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, minWidth: `${470 + visibleSubjects.length * 120 + 220}px` }}>
                                    <colgroup>
                                        <col style={{ width: '48px', minWidth: '48px' }} />
                                        <col style={{ width: '130px', minWidth: '130px' }} />
                                        <col style={{ width: '72px', minWidth: '72px' }} />
                                        <col style={{ width: '220px', minWidth: '220px' }} />
                                        {visibleSubjects.map((sub) => (
                                            <col key={sub.id} style={{ width: '120px', minWidth: '120px' }} />
                                        ))}
                                        <col style={{ minWidth: '220px' }} />
                                    </colgroup>
                                    <thead>
                                        <tr style={{ background: '#F8F9FA' }}>
                                            <th style={{ position: 'sticky', left: 0, zIndex: 11, background: '#F8F9FA', textAlign: 'center', padding: '12px 6px', fontSize: '14px', fontWeight: '600', color: '#4B5563', width: '48px', minWidth: '48px', maxWidth: '48px', borderBottom: '2px solid #E5E7EB', borderRight: '1px solid #E5E7EB', boxSizing: 'border-box' }}>#</th>
                                            <th style={{ position: 'sticky', left: '48px', zIndex: 11, background: '#F8F9FA', textAlign: 'left', padding: '12px', fontSize: '14px', fontWeight: '600', color: '#4B5563', width: '130px', minWidth: '130px', maxWidth: '130px', borderBottom: '2px solid #E5E7EB', borderRight: '1px solid #E5E7EB', boxSizing: 'border-box' }}>Reg ID</th>
                                            <th style={{ position: 'sticky', left: '178px', zIndex: 11, background: '#F8F9FA', textAlign: 'left', padding: '12px', fontSize: '14px', fontWeight: '600', color: '#4B5563', width: '72px', minWidth: '72px', maxWidth: '72px', borderBottom: '2px solid #E5E7EB', borderRight: '1px solid #E5E7EB', boxSizing: 'border-box' }}>Roll No</th>
                                            <th style={{ position: 'sticky', left: '250px', zIndex: 11, background: '#F8F9FA', textAlign: 'left', padding: '12px', fontSize: '14px', fontWeight: '600', color: '#4B5563', width: '220px', minWidth: '220px', maxWidth: '220px', borderBottom: '2px solid #E5E7EB', borderRight: '2px solid #D1D5DB', boxShadow: '4px 0 8px rgba(0,0,0,0.06)', boxSizing: 'border-box' }}>Student Name</th>
                                            
                                            {/* Dynamic Subject Headers with editable Max Marks */}
                                            {visibleSubjects.map((sub) => (
                                                <th key={sub.id} style={{ textAlign: 'center', padding: '12px', fontSize: '14px', fontWeight: '600', color: '#4B5563', minWidth: '120px', borderBottom: '2px solid #E5E7EB', borderRight: '1px solid #E5E7EB' }}>
                                                    <div style={{ fontSize: '13px', marginBottom: '4px' }}>{sub.subject_name}</div>
                                                    <div style={{ fontSize: '10px', color: '#86868B', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                                                        <span>Max:</span>
                                                        <input
                                                            type="text"
                                                            value={workspaceMaxMarksMap[sub.id] ?? 100}
                                                            onChange={(e) => {
                                                                const val = e.target.value.replace(/[^0-9]/g, '');
                                                                handleMaxMarksChange(sub.id, parseInt(val) || 0);
                                                            }}
                                                            style={{
                                                                width: '44px',
                                                                height: '20px',
                                                                textAlign: 'center',
                                                                border: '1px solid rgba(0,0,0,0.15)',
                                                                borderRadius: '4px',
                                                                fontSize: '11px',
                                                                fontWeight: '700'
                                                            }}
                                                        />
                                                    </div>
                                                </th>
                                            ))}
                                            <th style={{ textAlign: 'left', padding: '12px', fontSize: '14px', fontWeight: '600', color: '#4B5563', minWidth: '220px', borderBottom: '2px solid #E5E7EB' }}>Remarks</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {workspaceStudents.map((student, index) => {
                                            const remarksVal = gridRemarks[student.id] ?? '';
                                            const rowBg = index % 2 === 0 ? '#ffffff' : '#f9fafb';

                                            return (
                                                <tr
                                                    key={student.id}
                                                    style={{
                                                        background: rowBg,
                                                        transition: 'background-color 0.1s'
                                                    }}
                                                >
                                                    <td style={{ position: 'sticky', left: 0, zIndex: 9, background: rowBg, textAlign: 'center', padding: '12px 6px', fontSize: '14px', color: '#6B7280', width: '48px', minWidth: '48px', maxWidth: '48px', borderBottom: '1px solid #E5E7EB', borderRight: '1px solid #E5E7EB', boxSizing: 'border-box' }}>
                                                        {index + 1}
                                                    </td>
                                                    <td style={{ position: 'sticky', left: '48px', zIndex: 9, background: rowBg, padding: '12px', fontSize: '14px', color: '#4B5563', fontFamily: 'monospace', width: '130px', minWidth: '130px', maxWidth: '130px', borderBottom: '1px solid #E5E7EB', borderRight: '1px solid #E5E7EB', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={student.registration_number || 'N/A'}>
                                                        {student.registration_number || 'N/A'}
                                                    </td>
                                                    <td style={{ position: 'sticky', left: '178px', zIndex: 9, background: rowBg, padding: '12px', fontSize: '14px', color: '#4B5563', width: '72px', minWidth: '72px', maxWidth: '72px', borderBottom: '1px solid #E5E7EB', borderRight: '1px solid #E5E7EB', boxSizing: 'border-box' }}>
                                                        {student.roll_number || '-'}
                                                    </td>
                                                    <td style={{ position: 'sticky', left: '250px', zIndex: 9, background: rowBg, padding: '12px', fontSize: '15px', fontWeight: '500', color: '#1D1D1F', width: '220px', minWidth: '220px', maxWidth: '220px', borderBottom: '1px solid #E5E7EB', borderRight: '2px solid #D1D5DB', boxShadow: '4px 0 8px rgba(0,0,0,0.06)', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={student.full_name}>
                                                        {student.full_name}
                                                    </td>

                                                    {/* Subject Mark Inputs */}
                                                    {visibleSubjects.map((sub, subIdx) => {
                                                        const markObj = gridMarks[student.id]?.[sub.id];
                                                        const markVal = markObj?.obtained ?? '';
                                                        const maxMarks = workspaceMaxMarksMap[sub.id] || 100;
                                                        const isInvalid = isMarkInvalid(markVal, maxMarks);
                                                        const calculatedGrade = getRowGrade(markVal, maxMarks);

                                                        let gradeColor = '#86868B';
                                                        if (calculatedGrade === 'A+' || calculatedGrade === 'A') gradeColor = '#2E7D32';
                                                        else if (calculatedGrade === 'B+' || calculatedGrade === 'B') gradeColor = '#1565C0';
                                                        else if (calculatedGrade === 'C') gradeColor = '#EF6C00';

                                                        return (
                                                            <td key={sub.id} style={{ textAlign: 'center', padding: '12px', borderBottom: '1px solid #E5E7EB', borderRight: '1px solid #E5E7EB' }}>
                                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                                                                    <input
                                                                        type="text"
                                                                        id={`mark-input-${index}-${subIdx}`}
                                                                        value={markVal}
                                                                        onChange={(e) => handleMarkChange(student.id, sub.id, e.target.value)}
                                                                        onKeyDown={(e) => handleKeyDown(e, index, subIdx)}
                                                                        placeholder="-"
                                                                        style={{
                                                                            width: '60px',
                                                                            height: '32px',
                                                                            textAlign: 'center',
                                                                            border: isInvalid ? '2px solid #FF453A' : '1px solid rgba(0,0,0,0.15)',
                                                                            borderRadius: '6px',
                                                                            fontSize: '14px',
                                                                            fontWeight: '600',
                                                                            color: isInvalid ? '#FF453A' : '#1D1D1F',
                                                                            outline: 'none',
                                                                            background: isInvalid ? '#FFEBEA' : '#fff'
                                                                        }}
                                                                        onFocus={(e) => {
                                                                            e.target.style.borderColor = '#0071E3';
                                                                            e.target.select();
                                                                        }}
                                                                        onBlur={(e) => {
                                                                            e.target.style.borderColor = isInvalid ? '#FF453A' : 'rgba(0,0,0,0.15)';
                                                                        }}
                                                                    />
                                                                    {markVal !== '' && (
                                                                        <span style={{ fontSize: '11px', fontWeight: '700', color: gradeColor }}>
                                                                            {calculatedGrade}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        );
                                                    })}

                                                    {/* Remarks Input */}
                                                    <td style={{ padding: '12px', borderBottom: '1px solid #E5E7EB' }}>
                                                        <input
                                                            type="text"
                                                            value={remarksVal}
                                                            onChange={(e) => handleRemarksChange(student.id, e.target.value)}
                                                            placeholder="Add remarks (optional)..."
                                                            style={{
                                                                width: '100%',
                                                                height: '34px',
                                                                padding: '0 8px',
                                                                border: '1px solid rgba(0,0,0,0.15)',
                                                                borderRadius: '6px',
                                                                fontSize: '14px',
                                                                outline: 'none'
                                                            }}
                                                            onFocus={(e) => e.target.style.borderColor = '#0071E3'}
                                                            onBlur={(e) => e.target.style.borderColor = 'rgba(0,0,0,0.15)'}
                                                        />
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <div
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    borderTop: '1px solid #E5E7EB',
                                    paddingTop: '24px'
                                }}
                            >
                                <button
                                    onClick={() => setSelectedClass(null)}
                                    style={{
                                        padding: '12px 24px',
                                        background: '#fff',
                                        border: '1px solid rgba(0,0,0,0.15)',
                                        borderRadius: '10px',
                                        fontSize: '15px',
                                        fontWeight: '500',
                                        cursor: 'pointer',
                                        color: '#4B5563'
                                    }}
                                >
                                    Cancel
                                </button>
                                
                                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                                    <button
                                        onClick={handleDeleteWorkspaceExamMarks}
                                        disabled={savingWorkspace}
                                        style={{
                                            padding: '12px 20px',
                                            background: '#FEF2F2',
                                            border: '1px solid #FECACA',
                                            color: '#DC2626',
                                            borderRadius: '10px',
                                            fontSize: '15px',
                                            fontWeight: '600',
                                            cursor: savingWorkspace ? 'not-allowed' : 'pointer'
                                        }}
                                    >
                                        🗑️ Delete Exam Marks
                                    </button>
                                    <button
                                        onClick={() => handleSaveWorkspace(false)}
                                        disabled={savingWorkspace}
                                        style={{
                                            padding: '12px 24px',
                                            background: '#fff',
                                            border: '1px solid #0071E3',
                                            color: '#0071E3',
                                            borderRadius: '10px',
                                            fontSize: '15px',
                                            fontWeight: '600',
                                            cursor: savingWorkspace ? 'not-allowed' : 'pointer'
                                        }}
                                    >
                                        💾 Save Draft
                                    </button>
                                    
                                    <button
                                        onClick={() => handleSaveWorkspace(true)}
                                        disabled={savingWorkspace}
                                        style={{
                                            padding: '12px 28px',
                                            background: '#0071E3',
                                            color: '#fff',
                                            border: 'none',
                                            borderRadius: '10px',
                                            fontSize: '15px',
                                            fontWeight: '600',
                                            cursor: savingWorkspace ? 'not-allowed' : 'pointer',
                                            boxShadow: '0 4px 12px rgba(0,113,227,0.2)'
                                        }}
                                    >
                                        {savingWorkspace ? 'Saving...' : '🚀 Publish Marks'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const filteredStudents = students.filter((s) => {
        const matchesQuery =
            !searchQuery.trim() ||
            s.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            s.registration_number?.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesGender =
            selectedGender === 'all' ||
            (s.gender && s.gender.toLowerCase() === selectedGender.toLowerCase());
        return matchesQuery && matchesGender;
    });

    if (selectedClass) {
        return renderSpreadsheetWorkspace();
    }

    return (
        <div style={{ padding: '32px' }}>
            {/* Top Bar */}
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '28px',
                }}
            >
                <div>
                    <h1 style={{ fontSize: '32px', fontWeight: '700', color: '#1D1D1F', margin: 0 }}>
                        Marks &amp; Grades
                    </h1>
                    <p style={{ fontSize: '14px', color: '#86868B', margin: '4px 0 0 0' }}>
                        Browse class-wise results, filter student scorecards, or upload exam marks
                    </p>
                </div>
                <button
                    onClick={() => setShowUpload(true)}
                    style={{
                        padding: '12px 24px',
                        background: '#0071E3',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '980px',
                        fontSize: '15px',
                        fontWeight: '500',
                        cursor: 'pointer',
                    }}
                >
                    📤 Upload Marks
                </button>
            </div>

            {/* Class Cards */}
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(5, 1fr)',
                    gap: '16px',
                    marginBottom: '32px',
                }}
            >
                {(classes || []).map((cls, index) => {
                    const formatClassLabel = (name: string) => {
                        const num = parseInt(name);
                        if (isNaN(num)) return name;
                        if (num === 1) return '1st';
                        if (num === 2) return '2nd';
                        if (num === 3) return '3rd';
                        return `${num}th`;
                    };

                    return (
                        <div
                            key={cls.id}
                            onClick={() => handleClassClick(cls.id)}
                            style={{
                                background: CLASS_COLORS[index % CLASS_COLORS.length],
                                borderRadius: '16px',
                                padding: '32px 20px',
                                textAlign: 'center',
                                cursor: 'pointer',
                                transition: 'transform 0.2s',
                                border: selectedClass === cls.id ? '3px solid #0071E3' : 'none',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                        >
                            <div
                                style={{
                                    fontSize: '48px',
                                    fontWeight: '700',
                                    color: '#fff',
                                    marginBottom: '8px',
                                }}
                            >
                                {cls.class_name}
                            </div>
                            <div style={{ fontSize: '15px', fontWeight: '500', color: '#fff' }}>
                                {formatClassLabel(cls.class_name)} Class
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Filter Section */}
            <div
                style={{
                    background: '#fff',
                    border: '1px solid rgba(0,0,0,0.1)',
                    borderRadius: '18px',
                    padding: '24px',
                    marginBottom: '24px',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h3 style={{ fontSize: '17px', fontWeight: '600', margin: 0 }}>
                        Filter Marks & Students
                    </h3>
                    {(searchQuery || selectedFilterClass || selectedExam || selectedGender !== 'all') && (
                        <button
                            onClick={() => {
                                setSearchQuery('');
                                setSelectedFilterClass('');
                                setSelectedExam('');
                                setSelectedGender('all');
                                fetchAllStudents();
                            }}
                            style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#0071E3',
                                fontSize: '13px',
                                fontWeight: '500',
                                cursor: 'pointer',
                                padding: 0
                            }}
                        >
                            Reset Filters
                        </button>
                    )}
                </div>
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr)) auto',
                        gap: '16px',
                        alignItems: 'end',
                    }}
                >
                    <div>
                        <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px' }}>
                            Search Student / Reg ID
                        </label>
                        <input
                            type="text"
                            placeholder="Name or Reg Number..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{
                                width: '100%',
                                height: '44px',
                                padding: '0 16px',
                                borderRadius: '10px',
                                border: '1px solid rgba(0,0,0,0.1)',
                                fontSize: '14px',
                                boxSizing: 'border-box'
                            }}
                        />
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px' }}>
                            Academic Year
                        </label>
                        <select
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(e.target.value)}
                            style={{
                                width: '100%',
                                height: '44px',
                                padding: '0 16px',
                                borderRadius: '10px',
                                border: '1px solid rgba(0,0,0,0.1)',
                                boxSizing: 'border-box'
                            }}
                        >
                            <option value="">Select Year</option>
                            {academicYears.map((year) => (
                                <option key={year.id} value={year.id}>
                                    {year.year_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px' }}>
                            Class
                        </label>
                        <select
                            value={selectedFilterClass}
                            onChange={(e) => setSelectedFilterClass(e.target.value)}
                            style={{
                                width: '100%',
                                height: '44px',
                                padding: '0 16px',
                                borderRadius: '10px',
                                border: '1px solid rgba(0,0,0,0.1)',
                                boxSizing: 'border-box'
                            }}
                        >
                            <option value="">All Classes</option>
                            {classes.map((cls) => (
                                <option key={cls.id} value={cls.id}>
                                    {cls.class_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px' }}>
                            Gender
                        </label>
                        <select
                            value={selectedGender}
                            onChange={(e) => setSelectedGender(e.target.value)}
                            style={{
                                width: '100%',
                                height: '44px',
                                padding: '0 16px',
                                borderRadius: '10px',
                                border: '1px solid rgba(0,0,0,0.1)',
                                boxSizing: 'border-box'
                            }}
                        >
                            <option value="all">All Genders</option>
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="other">Other</option>
                        </select>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '13px', color: '#86868B', marginBottom: '8px' }}>
                            Exam Name / Type
                        </label>
                        <select
                            value={selectedExam}
                            onChange={(e) => setSelectedExam(e.target.value)}
                            style={{
                                width: '100%',
                                height: '44px',
                                padding: '0 16px',
                                borderRadius: '10px',
                                border: '1px solid rgba(0,0,0,0.1)',
                                boxSizing: 'border-box'
                            }}
                        >
                            <option value="">All Exams (Year Average)</option>
                            <option value="FA1">FA1</option>
                            <option value="FA2">FA2</option>
                            <option value="SA1">SA1</option>
                            <option value="FA3">FA3</option>
                            <option value="FA4">FA4</option>
                            <option value="SA2">SA2</option>
                        </select>
                    </div>

                    <button
                        onClick={handleApplyFilter}
                        style={{
                            height: '44px',
                            padding: '0 32px',
                            background: '#0071E3',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '10px',
                            fontSize: '15px',
                            fontWeight: '500',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        Apply Filter
                    </button>
                </div>
            </div>

            {/* Student List */}
            <div>
                <h3 style={{ fontSize: '21px', fontWeight: '600', marginBottom: '16px' }}>
                    Students ({filteredStudents.length})
                </h3>
                <div style={{ display: 'grid', gap: '12px' }}>
                    {filteredStudents.map((student) => (
                        <div
                            key={student.id}
                            onClick={() => setSelectedStudentForCard(student.id)}
                            style={{
                                background: '#fff',
                                border: '1px solid rgba(0,0,0,0.1)',
                                borderRadius: '12px',
                                padding: '16px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '16px',
                                cursor: 'pointer',
                                transition: 'transform 0.2s',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-2px)')}
                            onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
                        >
                            <div
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openPhoto({
                                        photoUrl: student.photo_url,
                                        title: student.full_name,
                                        subtitle: `${student.registration_number} • ${student.classes?.class_name || 'Class N/A'}`,
                                        badge: student.gender || undefined
                                    });
                                }}
                                style={{
                                    width: '48px',
                                    height: '48px',
                                    borderRadius: '50%',
                                    overflow: 'hidden',
                                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#fff',
                                    fontSize: '20px',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    transition: 'transform 0.15s',
                                    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                                    flexShrink: 0,
                                }}
                                title="Click to view full photo (WhatsApp style)"
                                onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.08)')}
                                onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                            >
                                {student.photo_url ? (
                                    <CachedImage
                                        src={student.photo_url}
                                        alt={student.full_name}
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    />
                                ) : (
                                    student.full_name.charAt(0).toUpperCase()
                                )}
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontSize: '15px', fontWeight: '600', color: '#1D1D1F', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <span>{student.full_name}</span>
                                    {student.gender && (
                                        <span style={{ fontSize: '11px', textTransform: 'capitalize', background: '#F5F5F7', padding: '2px 8px', borderRadius: '12px', color: '#6B7280', fontWeight: '500' }}>
                                            {student.gender}
                                        </span>
                                    )}
                                </div>
                                <div style={{ fontSize: '13px', color: '#86868B', marginTop: '4px' }}>
                                    {student.registration_number} • {student.classes?.class_name || 'Class N/A'}
                                </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: '24px', fontWeight: '700', color: student.avgMarks >= 75 ? '#2E7D32' : student.avgMarks >= 50 ? '#0071E3' : '#FF9500' }}>
                                    {student.avgMarks}%
                                </div>
                                <div style={{ fontSize: '13px', color: '#86868B' }}>Avg Marks</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Upload Modal */}
            {showUpload && (
                <UploadMarksModal
                    onClose={() => setShowUpload(false)}
                    onSuccess={() => {
                        setShowUpload(false);
                        fetchAllStudents();
                    }}
                />
            )}

            {/* Marks Card Modal */}
            {selectedStudentForCard && (
                <MarksCard
                    studentId={selectedStudentForCard}
                    examId={resolvedExamId || selectedExam || ''}
                    onClose={() => setSelectedStudentForCard(null)}
                    onUpdate={() => {
                        fetchAllStudents();
                        handleApplyFilter();
                    }}
                />
            )}
        </div>
    );
}
