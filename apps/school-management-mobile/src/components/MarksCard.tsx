import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Modal,
    ScrollView,
    ActivityIndicator,
    TouchableOpacity,
    Image,
    Dimensions,
} from 'react-native';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../config/supabase';
import { CachedImage } from './CachedImage';
import {
    buildKarnatakaMarksheets,
    compareKarnatakaExams,
    formatKarnatakaExamLabel,
    getKarnatakaGradeInfo,
    getKarnatakaPercentage,
    RawKarnatakaMarkInput,
} from '../utils/karnatakaBoard';

export type MobileMarksViewMode = 'exam' | 'annual';

interface MarksCardProps {
    visible: boolean;
    studentId: string;
    examId?: string | null;
    initialViewMode?: MobileMarksViewMode;
    onClose: () => void;
}

interface StoredMarkRow extends RawKarnatakaMarkInput {
    exam_id: string;
    exam_date: string | null;
    academic_year_id: string | null;
    year_name: string;
    is_current_year: boolean;
    grade: string;
}

interface ExamTabInfo {
    id: string;
    exam_name: string;
    exam_type: string | null;
    exam_date: string | null;
    academic_year_id: string | null;
    year_name: string;
}

interface YearOption {
    id: string;
    year_name: string;
    is_current: boolean;
}

const SCREEN_HEIGHT = Dimensions.get('window').height;

export default function MarksCard({
    visible,
    studentId,
    examId,
    initialViewMode = 'exam',
    onClose,
}: MarksCardProps) {
    const [student, setStudent] = useState<any>(null);
    const [allMarks, setAllMarks] = useState<StoredMarkRow[]>([]);
    const [allExams, setAllExams] = useState<ExamTabInfo[]>([]);
    const [years, setYears] = useState<YearOption[]>([]);
    const [selectedYearId, setSelectedYearId] = useState<string>('all');
    const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<MobileMarksViewMode>(initialViewMode);
    const [loading, setLoading] = useState(true);

    const translateY = useSharedValue(40);
    const backdropOpacity = useSharedValue(0);

    const animatedSheetStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: translateY.value }],
    }));

    const animatedBackdropStyle = useAnimatedStyle(() => ({
        opacity: backdropOpacity.value,
    }));

    const fetchAllMarksHistory = useCallback(async () => {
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
                    exams!inner (
                        id,
                        exam_name,
                        exam_type,
                        exam_date,
                        is_published,
                        academic_year_id,
                        academic_years (year_name, is_current)
                    )
                `)
                .eq('student_id', studentId)
                .eq('exams.is_published', true);

            if (marksError) throw marksError;

            const examMap = new Map<string, ExamTabInfo>();
            const yearMap = new Map<string, YearOption>();

            const normalized: StoredMarkRow[] = (marksData || []).map((m: any) => {
                const ex = Array.isArray(m.exams) ? m.exams[0] : m.exams;
                const sub = Array.isArray(m.subjects) ? m.subjects[0] : m.subjects;
                const yr = ex?.academic_years
                    ? Array.isArray(ex.academic_years)
                        ? ex.academic_years[0]
                        : ex.academic_years
                    : null;

                const yearId = ex?.academic_year_id || 'unknown';
                const yearName = yr?.year_name || 'Academic Year';
                const isCurrent = Boolean(yr?.is_current);

                if (ex?.academic_year_id && !yearMap.has(yearId)) {
                    yearMap.set(yearId, { id: yearId, year_name: yearName, is_current: isCurrent });
                }

                if (ex?.id && !examMap.has(ex.id)) {
                    examMap.set(ex.id, {
                        id: ex.id,
                        exam_name: ex.exam_name || 'Exam',
                        exam_type: ex.exam_type || null,
                        exam_date: ex.exam_date || null,
                        academic_year_id: ex.academic_year_id || null,
                        year_name: yearName,
                    });
                }

                return {
                    id: m.id,
                    exam_id: m.exam_id,
                    subject_id: m.subject_id,
                    subject_name: sub?.subject_name || 'Subject',
                    marks_obtained: Number(m.marks_obtained) || 0,
                    max_marks: Number(m.max_marks) > 0 ? Number(m.max_marks) : 100,
                    grade:
                        m.grade ||
                        getKarnatakaGradeInfo(Number(m.marks_obtained) || 0, Number(m.max_marks) || 100).grade,
                    remarks: m.remarks || null,
                    exam_name: ex?.exam_name || 'Exam',
                    exam_type: ex?.exam_type || null,
                    exam_date: ex?.exam_date || null,
                    academic_year_id: ex?.academic_year_id || null,
                    year_name: yearName,
                    is_current_year: isCurrent,
                };
            });

            const sortedExams = Array.from(examMap.values()).sort(compareKarnatakaExams);
            const sortedYears = Array.from(yearMap.values()).sort((a, b) =>
                b.year_name.localeCompare(a.year_name)
            );

            setAllMarks(normalized);
            setAllExams(sortedExams);
            setYears(sortedYears);

            const requestedExam = examId ? sortedExams.find((e) => e.id === examId) : null;
            if (requestedExam?.academic_year_id) {
                setSelectedYearId(requestedExam.academic_year_id);
                setSelectedExamId(requestedExam.id);
            } else {
                const currentYear = sortedYears.find((y) => y.is_current) || sortedYears[0];
                setSelectedYearId(currentYear ? currentYear.id : 'all');
                const firstInYear = currentYear
                    ? sortedExams.find((e) => e.academic_year_id === currentYear.id)
                    : sortedExams[0];
                setSelectedExamId(firstInYear?.id || sortedExams[0]?.id || null);
            }
        } catch (err) {
            console.error('Error fetching marks card history:', err);
        } finally {
            setLoading(false);
        }
    }, [studentId, examId]);

    useEffect(() => {
        if (!visible) return;
        const timer = setTimeout(() => {
            setViewMode(initialViewMode);
            translateY.set(36);
            backdropOpacity.set(0);
            translateY.set(withSpring(0, { damping: 24, stiffness: 260, mass: 0.9 }));
            backdropOpacity.set(withTiming(1, { duration: 180 }));
            if (studentId) {
                void fetchAllMarksHistory();
            }
        }, 0);
        return () => clearTimeout(timer);
    }, [visible, studentId, initialViewMode, fetchAllMarksHistory, translateY, backdropOpacity]);

    const filteredExams = useMemo(() => {
        if (selectedYearId === 'all') return allExams;
        return allExams.filter((e) => e.academic_year_id === selectedYearId);
    }, [allExams, selectedYearId]);

    const yearScopedMarks = useMemo(() => {
        if (selectedYearId === 'all') return allMarks;
        return allMarks.filter((m) => m.academic_year_id === selectedYearId);
    }, [allMarks, selectedYearId]);

    const currentExam = useMemo(() => {
        const match = filteredExams.find((e) => e.id === selectedExamId);
        return match || filteredExams[0] || null;
    }, [filteredExams, selectedExamId]);

    const currentExamMarks = useMemo(() => {
        if (!currentExam) return [];
        return yearScopedMarks
            .filter((m) => m.exam_id === currentExam.id)
            .sort((a, b) => (a.subject_name || '').localeCompare(b.subject_name || ''));
    }, [yearScopedMarks, currentExam]);

    const { sa2Marksheet } = useMemo(
        () => buildKarnatakaMarksheets(yearScopedMarks),
        [yearScopedMarks]
    );

    const effectiveViewMode: MobileMarksViewMode =
        viewMode === 'annual' && !sa2Marksheet ? 'exam' : viewMode;

    if (!visible) return null;

    const handleSelectYear = (yearId: string) => {
        setSelectedYearId(yearId);
        const examsForYear = yearId === 'all' ? allExams : allExams.filter((e) => e.academic_year_id === yearId);
        setSelectedExamId(examsForYear[0]?.id || null);
        setViewMode('exam');
    };

    const totalMarks = currentExamMarks.reduce((sum, m) => sum + m.marks_obtained, 0);
    const totalMaxMarks = currentExamMarks.reduce((sum, m) => sum + m.max_marks, 0);
    const percentage = getKarnatakaPercentage(totalMarks, totalMaxMarks);
    const finalGradeInfo = getKarnatakaGradeInfo(totalMarks, totalMaxMarks);
    const remarksList = currentExamMarks.filter((m) => m.remarks && m.remarks.trim() !== '');

    const cardTitleText =
        effectiveViewMode === 'annual'
            ? 'ANNUAL MARKS CARD'
            : `MARKS CARD • ${formatKarnatakaExamLabel(currentExam?.exam_name || 'EXAM')}`;

    return (
        <Modal transparent visible={visible} animationType="none" onRequestClose={onClose}>
            <Animated.View style={[styles.overlay, animatedBackdropStyle]}>
                <Animated.View style={[styles.cardContainer, animatedSheetStyle]}>
                    <View style={styles.grabHandleRow}>
                        <View style={styles.grabHandle} />
                    </View>

                    <TouchableOpacity onPress={onClose} style={styles.closeButton} activeOpacity={0.7}>
                        <Ionicons name="close" size={20} color="#1D1D1F" />
                    </TouchableOpacity>

                    {loading ? (
                        <View style={styles.loader}>
                            <ActivityIndicator size="large" color="#007AFF" />
                            <Text style={styles.loadingText}>Loading Marks History...</Text>
                        </View>
                    ) : (
                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
                            <View style={styles.headerArea}>
                                <Image source={require('../../assets/images/logo.jpeg')} style={styles.logoImage} />
                                <View style={styles.schoolNameContainer}>
                                    <Text style={styles.schoolName}>GRAMEEN KRIDA VASATI SHALE</Text>
                                    <Text style={styles.tagline}>Karnataka Board (KSEAB) • CCE Marksheet</Text>
                                </View>
                            </View>

                            {years.length > 0 && (
                                <View style={styles.sectionBlock}>
                                    <Text style={styles.sectionMiniLabel}>Academic Year History</Text>
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                        {years.length > 1 && (
                                            <TouchableOpacity
                                                style={[styles.yearPill, selectedYearId === 'all' && styles.yearPillActive]}
                                                onPress={() => handleSelectYear('all')}
                                                activeOpacity={0.75}
                                            >
                                                <Text style={[styles.yearPillText, selectedYearId === 'all' && styles.yearPillTextActive]}>
                                                    All Years
                                                </Text>
                                            </TouchableOpacity>
                                        )}
                                        {years.map((yr) => {
                                            const active = yr.id === selectedYearId;
                                            return (
                                                <TouchableOpacity
                                                    key={yr.id}
                                                    style={[styles.yearPill, active && styles.yearPillActive]}
                                                    onPress={() => handleSelectYear(yr.id)}
                                                    activeOpacity={0.75}
                                                >
                                                    <Text style={[styles.yearPillText, active && styles.yearPillTextActive]}>
                                                        {yr.year_name}{yr.is_current ? ' • Current' : ''}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </ScrollView>
                                </View>
                            )}

                            <View style={styles.examPickerSection}>
                                <Text style={styles.examPickerLabel}>
                                    All Saved Marks Cards ({filteredExams.length + (sa2Marksheet ? 1 : 0)})
                                </Text>
                                {filteredExams.length === 0 && !sa2Marksheet ? (
                                    <View style={styles.noExamsNotice}>
                                        <Text style={styles.noExamsNoticeText}>No published exam marks found yet.</Text>
                                    </View>
                                ) : (
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.examChipsRow}>
                                        {filteredExams.map((ex) => {
                                            const isSelected = effectiveViewMode === 'exam' && ex.id === currentExam?.id;
                                            const dateStr = ex.exam_date
                                                ? new Date(ex.exam_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
                                                : '';
                                            return (
                                                <TouchableOpacity
                                                    key={ex.id}
                                                    style={[styles.examChip, isSelected && styles.examChipActive]}
                                                    onPress={() => {
                                                        setViewMode('exam');
                                                        setSelectedExamId(ex.id);
                                                    }}
                                                    activeOpacity={0.75}
                                                >
                                                    <Ionicons
                                                        name={isSelected ? 'document-text' : 'document-text-outline'}
                                                        size={14}
                                                        color={isSelected ? '#FFFFFF' : '#475569'}
                                                    />
                                                    <Text style={[styles.examChipTitle, isSelected && styles.examChipTitleActive]}>
                                                        {ex.exam_name}
                                                    </Text>
                                                    {dateStr ? (
                                                        <Text style={[styles.examChipDate, isSelected && styles.examChipDateActive]}>
                                                            • {dateStr}
                                                        </Text>
                                                    ) : null}
                                                </TouchableOpacity>
                                            );
                                        })}
                                        {sa2Marksheet && (
                                            <TouchableOpacity
                                                style={[styles.examChip, effectiveViewMode === 'annual' && styles.examChipAnnualActive]}
                                                onPress={() => setViewMode('annual')}
                                                activeOpacity={0.75}
                                            >
                                                <Ionicons
                                                    name="ribbon"
                                                    size={14}
                                                    color={effectiveViewMode === 'annual' ? '#FFFFFF' : '#059669'}
                                                />
                                                <Text
                                                    style={[
                                                        styles.examChipTitle,
                                                        { color: effectiveViewMode === 'annual' ? '#FFFFFF' : '#059669' },
                                                    ]}
                                                >
                                                    Annual Marks Card
                                                </Text>
                                            </TouchableOpacity>
                                        )}
                                    </ScrollView>
                                )}
                            </View>

                            <View style={styles.titleArea}>
                                <Text style={styles.cardTitle}>{cardTitleText}</Text>
                                {effectiveViewMode === 'exam' && currentExam && (
                                    <Text style={styles.cardDate}>
                                        Date: {currentExam.exam_date ? new Date(currentExam.exam_date).toLocaleDateString('en-GB') : 'N/A'}
                                    </Text>
                                )}
                            </View>

                            <View style={styles.studentInfoBox}>
                                <View style={styles.studentAvatar}>
                                    {student?.photo_url ? (
                                        <CachedImage source={{ uri: student.photo_url }} style={styles.avatarImage} />
                                    ) : (
                                        <Text style={styles.avatarText}>
                                            {student?.full_name?.charAt(0).toUpperCase() || 'S'}
                                        </Text>
                                    )}
                                </View>
                                <View style={{ flex: 1, paddingLeft: 14 }}>
                                    <Text style={styles.studentName}>{student?.full_name}</Text>
                                    <Text style={styles.studentSubInfo}>
                                        Class {student?.classes?.class_name}{' '}
                                        {student?.classes?.section ? `• ${student.classes.section}` : ''} • Reg {student?.registration_number || 'N/A'}
                                    </Text>
                                    <Text style={styles.studentSubInfo}>Parent: {student?.parent_name || 'N/A'}</Text>
                                </View>
                            </View>

                            {/* INDIVIDUAL EXAM VIEW: Strictly Subject | Marks | Max Marks | % | Grade */}
                            {effectiveViewMode === 'exam' && (
                                currentExamMarks.length === 0 ? (
                                    <View style={styles.emptyTable}>
                                        <Ionicons name="clipboard-outline" size={34} color="#CBD5E1" />
                                        <Text style={styles.emptyTableText}>No published marks found for this selection.</Text>
                                    </View>
                                ) : (
                                    <View style={styles.tableContainer}>
                                        <View style={styles.tableHeaderRow}>
                                            <Text style={[styles.tableHeaderCell, { flex: 2, textAlign: 'left' }]}>Subject</Text>
                                            <Text style={styles.tableHeaderCell}>Marks</Text>
                                            <Text style={styles.tableHeaderCell}>Max</Text>
                                            <Text style={styles.tableHeaderCell}>%</Text>
                                            <Text style={styles.tableHeaderCell}>Grade</Text>
                                        </View>

                                        {currentExamMarks.map((mark, index) => {
                                            const pct = getKarnatakaPercentage(mark.marks_obtained, mark.max_marks);
                                            const info = getKarnatakaGradeInfo(mark.marks_obtained, mark.max_marks);
                                            return (
                                                <View
                                                    key={mark.id}
                                                    style={[
                                                        styles.tableRow,
                                                        { backgroundColor: index % 2 === 0 ? '#FFFFFF' : '#F8FAFC' },
                                                    ]}
                                                >
                                                    <Text style={[styles.tableCell, { flex: 2, textAlign: 'left', fontWeight: '600' }]}>
                                                        {mark.subject_name}
                                                    </Text>
                                                    <Text style={[styles.tableCell, styles.tabularNum, { fontWeight: '700' }]}>
                                                        {mark.marks_obtained}
                                                    </Text>
                                                    <Text style={[styles.tableCell, styles.tabularNum, { color: '#64748B' }]}>
                                                        {mark.max_marks}
                                                    </Text>
                                                    <Text style={[styles.tableCell, styles.tabularNum, { color: '#64748B' }]}>
                                                        {pct}%
                                                    </Text>
                                                    <View style={[styles.gradeBadge, { backgroundColor: info.bg }]}>
                                                        <Text style={[styles.gradeText, { color: info.text }]}>{info.grade}</Text>
                                                    </View>
                                                </View>
                                            );
                                        })}

                                        <View style={styles.totalRow}>
                                            <Text style={[styles.totalCell, { flex: 2, textAlign: 'left' }]}>TOTAL FINAL</Text>
                                            <Text style={[styles.totalCellBold, styles.tabularNum]}>{totalMarks}</Text>
                                            <Text style={[styles.totalCellMeta, styles.tabularNum]}>{totalMaxMarks}</Text>
                                            <Text style={[styles.totalCellBold, styles.tabularNum]}>{percentage}%</Text>
                                            <View style={[styles.gradeBadge, { backgroundColor: finalGradeInfo.bg }]}>
                                                <Text style={[styles.gradeText, { color: finalGradeInfo.text }]}>
                                                    {finalGradeInfo.grade}
                                                </Text>
                                            </View>
                                        </View>
                                    </View>
                                )
                            )}

                            {/* ANNUAL MARKS CARD: Strictly Subject | Marks | Max Marks | % | Grade */}
                            {effectiveViewMode === 'annual' && sa2Marksheet && (
                                <View style={styles.tableContainer}>
                                    <View style={styles.tableHeaderRow}>
                                        <Text style={[styles.tableHeaderCell, { flex: 2, textAlign: 'left' }]}>Subject</Text>
                                        <Text style={styles.tableHeaderCell}>Marks</Text>
                                        <Text style={styles.tableHeaderCell}>Max</Text>
                                        <Text style={styles.tableHeaderCell}>%</Text>
                                        <Text style={styles.tableHeaderCell}>Grade</Text>
                                    </View>

                                    {sa2Marksheet.rows.map((r, index) => (
                                        <View
                                            key={r.subjectKey}
                                            style={[
                                                styles.tableRow,
                                                { backgroundColor: index % 2 === 0 ? '#FFFFFF' : '#F8FAFC' },
                                            ]}
                                        >
                                            <Text style={[styles.tableCell, { flex: 2, textAlign: 'left', fontWeight: '600' }]}>
                                                {r.subjectName}
                                            </Text>
                                            <Text style={[styles.tableCell, styles.tabularNum, { fontWeight: '700' }]}>
                                                {r.annualTotal}
                                            </Text>
                                            <Text style={[styles.tableCell, styles.tabularNum, { color: '#64748B' }]}>
                                                {r.annualMax}
                                            </Text>
                                            <Text style={[styles.tableCell, styles.tabularNum, { color: '#64748B' }]}>
                                                {r.percentage}%
                                            </Text>
                                            <View style={[styles.gradeBadge, { backgroundColor: r.gradeInfo.bg }]}>
                                                <Text style={[styles.gradeText, { color: r.gradeInfo.text }]}>{r.gradeInfo.grade}</Text>
                                            </View>
                                        </View>
                                    ))}

                                    <View style={styles.totalRow}>
                                        <Text style={[styles.totalCell, { flex: 2, textAlign: 'left' }]}>TOTAL FINAL</Text>
                                        <Text style={[styles.totalCellBold, styles.tabularNum]}>{sa2Marksheet.grandTotal}</Text>
                                        <Text style={[styles.totalCellMeta, styles.tabularNum]}>{sa2Marksheet.grandMax}</Text>
                                        <Text style={[styles.totalCellBold, styles.tabularNum]}>{sa2Marksheet.percentage}%</Text>
                                        <View style={[styles.gradeBadge, { backgroundColor: sa2Marksheet.gradeInfo.bg }]}>
                                            <Text style={[styles.gradeText, { color: sa2Marksheet.gradeInfo.text }]}>
                                                {sa2Marksheet.gradeInfo.grade}
                                            </Text>
                                        </View>
                                    </View>
                                </View>
                            )}

                            {effectiveViewMode === 'exam' && remarksList.length > 0 && (
                                <View style={styles.remarksBox}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                                        <Ionicons name="chatbubble-ellipses-outline" size={16} color="#007AFF" />
                                        <Text style={styles.remarksBoxTitle}>Teacher Remarks</Text>
                                    </View>
                                    {remarksList.map((m) => (
                                        <Text key={m.id} style={styles.remarkItem}>
                                            • <Text style={{ fontWeight: '600' }}>{m.subject_name}:</Text> {m.remarks}
                                        </Text>
                                    ))}
                                </View>
                            )}

                            <View style={styles.signaturesArea}>
                                <View style={styles.signatureBox}>
                                    <View style={styles.signatureLine} />
                                    <Text style={styles.signatureText}>Class Teacher</Text>
                                </View>
                                <View style={styles.signatureBox}>
                                    <View style={styles.signatureLine} />
                                    <Text style={styles.signatureText}>Principal Signature</Text>
                                </View>
                            </View>
                        </ScrollView>
                    )}
                </Animated.View>
            </Animated.View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 14,
    },
    cardContainer: {
        width: '100%',
        maxWidth: 540,
        maxHeight: SCREEN_HEIGHT * 0.9,
        backgroundColor: '#FFFFFF',
        borderRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 10,
        elevation: 14,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.18,
        shadowRadius: 24,
    },
    grabHandleRow: { alignItems: 'center', marginBottom: 8 },
    grabHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#D1D5DB' },
    closeButton: {
        position: 'absolute',
        top: 14,
        right: 14,
        zIndex: 10,
        width: 32,
        height: 32,
        backgroundColor: '#F2F2F7',
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loader: { padding: 44, alignItems: 'center' },
    loadingText: { marginTop: 10, color: '#64748B', fontSize: 14, fontWeight: '500' },
    headerArea: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingBottom: 12,
        borderBottomWidth: 2,
        borderBottomColor: '#007AFF',
        marginBottom: 14,
        gap: 12,
        paddingRight: 32,
    },
    logoImage: { width: 46, height: 46, borderRadius: 23, resizeMode: 'cover' },
    schoolNameContainer: { flex: 1 },
    schoolName: { fontSize: 13, fontWeight: '800', color: '#1D1D1F', letterSpacing: -0.2, textTransform: 'uppercase' },
    tagline: { fontSize: 11, color: '#6E6E73', marginTop: 2, fontWeight: '500' },
    sectionBlock: { marginBottom: 12 },
    sectionMiniLabel: { fontSize: 11, fontWeight: '700', color: '#6E6E73', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 },
    yearPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F2F2F7', marginRight: 8 },
    yearPillActive: { backgroundColor: '#1D1D1F' },
    yearPillText: { fontSize: 12, fontWeight: '600', color: '#3A3A3C' },
    yearPillTextActive: { color: '#FFFFFF' },
    segmentedControl: { flexDirection: 'row', backgroundColor: '#F2F2F7', borderRadius: 12, padding: 3, marginBottom: 12, gap: 3 },
    segmentBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
    segmentBtnActive: {
        backgroundColor: '#FFFFFF',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.08,
        shadowRadius: 3,
        elevation: 1,
    },
    segmentText: { fontSize: 11, fontWeight: '600', color: '#6E6E73' },
    segmentTextActive: { color: '#007AFF', fontWeight: '700' },
    examPickerSection: {
        marginBottom: 14,
        backgroundColor: '#F8FAFC',
        padding: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    examPickerLabel: { fontSize: 11, fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 },
    examChipsRow: { flexDirection: 'row' },
    examChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        marginRight: 8,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        gap: 5,
    },
    examChipActive: { backgroundColor: '#007AFF', borderColor: '#007AFF' },
    examChipAnnualActive: { backgroundColor: '#059669', borderColor: '#059669' },
    examChipTitle: { fontSize: 12, fontWeight: '700', color: '#334155' },
    examChipTitleActive: { color: '#FFFFFF' },
    examChipDate: { fontSize: 11, color: '#64748B' },
    examChipDateActive: { color: 'rgba(255, 255, 255, 0.85)' },
    noExamsNotice: { paddingVertical: 6 },
    noExamsNoticeText: { fontSize: 12, color: '#94A3B8', fontStyle: 'italic' },
    titleArea: { alignItems: 'center', marginBottom: 12 },
    cardTitle: { fontSize: 13, fontWeight: '800', color: '#1D1D1F', letterSpacing: -0.2, textAlign: 'center' },
    cardDate: { fontSize: 12, color: '#6E6E73', marginTop: 2 },
    studentInfoBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 14,
    },
    studentAvatar: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#007AFF', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
    avatarImage: { width: '100%', height: '100%' },
    avatarText: { fontSize: 22, fontWeight: 'bold', color: '#FFFFFF' },
    studentName: { fontSize: 15, fontWeight: '700', color: '#1D1D1F', marginBottom: 2 },
    studentSubInfo: { fontSize: 12, color: '#64748B', marginTop: 1 },
    emptyTable: {
        padding: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 16,
    },
    emptyTableText: { marginTop: 8, fontSize: 13, color: '#64748B' },
    tableContainer: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, overflow: 'hidden', marginBottom: 14 },
    tableHeaderRow: {
        flexDirection: 'row',
        backgroundColor: '#F1F5F9',
        paddingVertical: 10,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    tableHeaderCell: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: '700', color: '#475569', textTransform: 'uppercase' },
    tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
    tableRowStacked: { paddingVertical: 9, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
    tableRowMain: { flexDirection: 'row', alignItems: 'center' },
    rawBreakdownText: { fontSize: 10, color: '#64748B', marginTop: 4 },
    tableCell: { flex: 1, textAlign: 'center', fontSize: 12, color: '#1D1D1F' },
    tabularNum: { fontVariant: ['tabular-nums'] },
    gradeBadge: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 3, paddingHorizontal: 4, borderRadius: 7, marginHorizontal: 2 },
    gradeText: { fontSize: 11, fontWeight: '800' },
    totalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        paddingVertical: 11,
        paddingHorizontal: 8,
        borderTopWidth: 1.5,
        borderTopColor: '#CBD5E1',
    },
    totalCell: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '800', color: '#1D1D1F' },
    totalCellBold: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '800', color: '#007AFF' },
    totalCellMeta: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: '#64748B' },
    remarksBox: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 12, padding: 12, marginBottom: 14 },
    remarksBoxTitle: { fontSize: 12, fontWeight: '700', color: '#1E40AF', marginLeft: 6 },
    remarkItem: { fontSize: 12, color: '#1E293B', marginTop: 3 },
    gradeKeyCard: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 10, marginBottom: 14 },
    gradeKeyTitle: { fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase', marginBottom: 6 },
    gradeKeyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    gradeKeyItem: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    gradeKeyText: { fontSize: 10, color: '#334155' },
    signaturesArea: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 10 },
    signatureBox: { alignItems: 'center' },
    signatureLine: { width: 96, borderTopWidth: 1, borderTopColor: '#94A3B8', marginBottom: 6 },
    signatureText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
});
