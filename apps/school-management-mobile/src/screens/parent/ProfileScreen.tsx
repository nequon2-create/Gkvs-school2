import React, { useState, useCallback } from 'react';
import {
    View, Text, StyleSheet, ScrollView, RefreshControl, StatusBar, ActivityIndicator, TouchableOpacity, Alert, Image, Platform, Dimensions, Linking, Modal
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useFocusEffect } from '@react-navigation/native';
import { useAuthStore } from '../../store/authStore';
import { supabase } from '../../config/supabase';
import { getCurrentWeekDays, buildWeeklyAttendance } from '../../utils/dateUtils';
import {
    buildKarnatakaMarksheets,
    compareKarnatakaExams,
    getKarnatakaGradeInfo,
    getKarnatakaPercentage,
} from '../../utils/karnatakaBoard';
import { Student, SchoolClass } from '../../types';
import { LineChart } from 'react-native-chart-kit';
import AccountSwitcherModal from '../../components/AccountSwitcherModal';
import { CachedImage } from '../../components/CachedImage';
import MarksCard, { MobileMarksViewMode } from '../../components/MarksCard';
import { LegalPrivacyModal } from '../../components/LegalPrivacyModal';
import { getCachedData, isCacheFresh, setCachedData } from '../../utils/localDataCache';

export default function ParentProfileScreen() {
    const { user, logout } = useAuthStore();
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [student, setStudent] = useState<Student | null>(null);
    const [schoolClass, setSchoolClass] = useState<SchoolClass | null>(null);
    const [attendanceStats, setAttendanceStats] = useState({ total: 0, present: 0, absent: 0 });
    const [chartData, setChartData] = useState<any>(null);
    const [weeklyAttendance, setWeeklyAttendance] = useState<any[]>([]);
    const [isUpTrend, setIsUpTrend] = useState(true);
    const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
    const [fullScreenImage, setFullScreenImage] = useState<string | null>(null);
    const [legalModalTab, setLegalModalTab] = useState<'privacy' | 'deletion' | null>(null);
    const [marksHistoryCards, setMarksHistoryCards] = useState<{
        examId: string;
        examName: string;
        examDate: string;
        yearName: string;
        obtained: number;
        max: number;
        percentage: number;
        grade: string;
        point: number;
        subjectCount: number;
    }[]>([]);
    const [profileCceSummary, setProfileCceSummary] = useState<{
        hasAnnual: boolean;
        annualPct: number;
        annualGrade: string;
        annualTotal: number;
        annualMax: number;
    }>({ hasAnnual: false, annualPct: 0, annualGrade: '', annualTotal: 0, annualMax: 0 });
    const [marksCardOpen, setMarksCardOpen] = useState(false);
    const [selectedExamIdForCard, setSelectedExamIdForCard] = useState<string | null>(null);
    const [selectedCardMode, setSelectedCardMode] = useState<MobileMarksViewMode>('exam');

    // Zoom Gesture States
    const scale = useSharedValue(1);
    const savedScale = useSharedValue(1);
    const translationX = useSharedValue(0);
    const translationY = useSharedValue(0);
    const savedTranslationX = useSharedValue(0);
    const savedTranslationY = useSharedValue(0);
    const windowWidth = Dimensions.get('window').width;
    const windowHeight = Dimensions.get('window').height * 0.7;

    const clamp = (val: number, min: number, max: number) => {
        'worklet';
        return Math.min(Math.max(val, min), max);
    };

    const pinchGesture = Gesture.Pinch()
        .onUpdate((e) => {
            scale.value = Math.max(1, Math.min(5, savedScale.value * e.scale));
        })
        .onEnd(() => {
            savedScale.value = scale.value;
        });

    const panGesture = Gesture.Pan()
        .onUpdate((e) => {
            if (scale.value > 1) {
                const maxTx = (windowWidth * (scale.value - 1)) / 2;
                const maxTy = (windowHeight * (scale.value - 1)) / 2;
                translationX.value = clamp(savedTranslationX.value + e.translationX, -maxTx, maxTx);
                translationY.value = clamp(savedTranslationY.value + e.translationY, -maxTy, maxTy);
            }
        })
        .onEnd(() => {
            savedTranslationX.value = translationX.value;
            savedTranslationY.value = translationY.value;
        });

    const doubleTapGesture = Gesture.Tap()
        .numberOfTaps(2)
        .onStart(() => {
            if (scale.value > 1) {
                scale.value = withTiming(1);
                translationX.value = withTiming(0);
                translationY.value = withTiming(0);
                savedScale.value = 1;
                savedTranslationX.value = 0;
                savedTranslationY.value = 0;
            } else {
                scale.value = withTiming(2.5);
                savedScale.value = 2.5;
            }
        });

    const composedGesture = Gesture.Exclusive(
        doubleTapGesture,
        Gesture.Simultaneous(pinchGesture, panGesture)
    );

    const animatedImageStyle = useAnimatedStyle(() => {
        return {
            transform: [
                { scale: scale.value },
                { translateX: translationX.value },
                { translateY: translationY.value }
            ]
        };
    });

    const resetZoom = () => {
        scale.set(withTiming(1));
        translationX.set(withTiming(0));
        translationY.set(withTiming(0));
        savedScale.set(1);
        savedTranslationX.set(0);
        savedTranslationY.set(0);
    };

    const fetchData = useCallback(async (forceRefresh = false) => {
        if (!user?.id) { setLoading(false); return; }
        try {
            const cached = await getCachedData<{
                student: Student | null;
                schoolClass: SchoolClass | null;
                attendanceStats: { total: number; present: number; absent: number };
                chartData: any;
                weeklyAttendance: any[];
                isUpTrend: boolean;
                marksHistoryCards: any[];
                profileCceSummary: {
                    hasAnnual: boolean;
                    annualPct: number;
                    annualGrade: string;
                    annualTotal: number;
                    annualMax: number;
                };
            }>(user.id, 'parent_profile_data');

            if (cached?.data) {
                setStudent(cached.data.student);
                setSchoolClass(cached.data.schoolClass);
                setAttendanceStats(cached.data.attendanceStats);
                setChartData(cached.data.chartData);
                setWeeklyAttendance(cached.data.weeklyAttendance);
                setIsUpTrend(cached.data.isUpTrend);
                setMarksHistoryCards(cached.data.marksHistoryCards);
                setProfileCceSummary(cached.data.profileCceSummary);
                setLoading(false);
                if (!forceRefresh && isCacheFresh(cached.updatedAt, 5 * 60 * 1000)) {
                    setRefreshing(false);
                    return;
                }
            }

            const { data: studentData } = await supabase
                .from('students').select('*').eq('id', user.id).maybeSingle();
            setStudent(studentData);

            let nextClass: SchoolClass | null = null;
            let nextAttStats = { total: 0, present: 0, absent: 0 };
            let nextWeekly: any[] = [];
            let nextIsUp = true;
            let nextChart: any = null;
            let nextHistory: any[] = [];
            let nextCce = { hasAnnual: false, annualPct: 0, annualGrade: '', annualTotal: 0, annualMax: 0 };

            if (studentData?.class_id) {
                const { data: classData } = await supabase
                    .from('classes').select('*').eq('id', studentData.class_id).maybeSingle();
                nextClass = classData;
                setSchoolClass(classData);

                // Fetch attendance metrics
                const { data: attData, error: attErr } = await supabase
                    .from('student_attendance')
                    .select('date, is_present')
                    .eq('student_id', user.id);

                if (attErr) {
                    console.warn('Attendance stats error:', attErr.message);
                }

                const total = attData?.length ?? 0;
                const present = attData?.filter((a) => a.is_present === true).length ?? 0;
                const absent = attData?.filter((a) => a.is_present === false).length ?? 0;
                nextAttStats = { total, present, absent };
                setAttendanceStats(nextAttStats);

                // Fetch current week's attendance (Monday to Sunday) using local YYYY-MM-DD dates
                const weekDays = getCurrentWeekDays();
                const { data: weekAttData, error: weekAttErr } = await supabase
                    .from('student_attendance')
                    .select('date, is_present')
                    .eq('student_id', user.id)
                    .gte('date', weekDays[0].date)
                    .lte('date', weekDays[weekDays.length - 1].date);

                if (weekAttErr) {
                    console.warn('Week attendance error:', weekAttErr.message);
                }

                nextWeekly = buildWeeklyAttendance(weekDays, weekAttData || []);
                setWeeklyAttendance(nextWeekly);

                // Academic Progress line graph (last 6 months)
                const sixMonthsAgo = new Date();
                sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
                sixMonthsAgo.setDate(1);

                const { data: marksHistory } = await supabase
                    .from('marks')
                    .select('marks_obtained, max_marks, created_at, exams!inner(is_published)')
                    .eq('student_id', user.id)
                    .eq('exams.is_published', true)
                    .gte('created_at', sixMonthsAgo.toISOString());

                const monthlyStats: Record<string, { totalMarks: number, maxMarks: number }> = {};

                for (let i = 5; i >= 0; i--) {
                    const d = new Date();
                    d.setMonth(d.getMonth() - i);
                    const monthName = d.toLocaleString('default', { month: 'short' });
                    monthlyStats[monthName] = { totalMarks: 0, maxMarks: 0 };
                }

                if (marksHistory) {
                    marksHistory.forEach(record => {
                        const monthName = new Date(record.created_at).toLocaleString('default', { month: 'short' });
                        if (monthlyStats[monthName]) {
                            monthlyStats[monthName].totalMarks += record.marks_obtained;
                            monthlyStats[monthName].maxMarks += (record.max_marks || 100);
                        }
                    });
                }

                const labels: string[] = [];
                const marksPoints: number[] = [];

                Object.entries(monthlyStats).forEach(([month, stats]) => {
                    labels.push(month);
                    marksPoints.push(stats.maxMarks > 0 ? Math.round((stats.totalMarks / stats.maxMarks) * 100) : 84);
                });

                // Calculate trend
                nextIsUp = marksPoints.length > 1
                    ? marksPoints[marksPoints.length - 1] >= marksPoints[marksPoints.length - 2]
                    : true;
                setIsUpTrend(nextIsUp);

                nextChart = {
                    labels,
                    datasets: [
                        {
                            data: marksPoints,
                        }
                    ]
                };
                setChartData(nextChart);

                // Fetch ALL published exam marks cards across all academic years for profile history
                const { data: allPublishedMarks } = await supabase
                    .from('marks')
                    .select(`
                        id,
                        exam_id,
                        subject_id,
                        marks_obtained,
                        max_marks,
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
                    .eq('student_id', user.id)
                    .eq('exams.is_published', true);

                if (allPublishedMarks && allPublishedMarks.length > 0) {
                    const groupMap = new Map<string, any>();
                    const cceInputs: any[] = [];

                    allPublishedMarks.forEach((m: any) => {
                        const ex = Array.isArray(m.exams) ? m.exams[0] : m.exams;
                        if (!ex) return;
                        const sub = Array.isArray(m.subjects) ? m.subjects[0] : m.subjects;
                        const yr = ex.academic_years
                            ? (Array.isArray(ex.academic_years) ? ex.academic_years[0] : ex.academic_years)
                            : null;

                        if (yr?.is_current || !yr) {
                            cceInputs.push({
                                id: m.id,
                                subject_id: m.subject_id,
                                subject_name: sub?.subject_name || 'Subject',
                                marks_obtained: Number(m.marks_obtained) || 0,
                                max_marks: Number(m.max_marks) > 0 ? Number(m.max_marks) : 100,
                                exam_name: ex.exam_name,
                                exam_type: ex.exam_type,
                            });
                        }

                        if (!groupMap.has(ex.id)) {
                            groupMap.set(ex.id, {
                                examId: ex.id,
                                examName: ex.exam_name,
                                examDate: ex.exam_date || '',
                                yearName: yr?.year_name || '',
                                obtained: 0,
                                max: 0,
                                subjectCount: 0,
                            });
                        }
                        const g = groupMap.get(ex.id);
                        g.obtained += Number(m.marks_obtained) || 0;
                        g.max += Number(m.max_marks) > 0 ? Number(m.max_marks) : 100;
                        g.subjectCount += 1;
                    });

                    nextHistory = Array.from(groupMap.values())
                        .map((g) => {
                            const pct = getKarnatakaPercentage(g.obtained, g.max);
                            const info = getKarnatakaGradeInfo(g.obtained, g.max);
                            return {
                                ...g,
                                percentage: pct,
                                grade: info.grade,
                                point: info.point,
                            };
                        })
                        .sort(compareKarnatakaExams);

                    setMarksHistoryCards(nextHistory);

                    const { sa2Marksheet } = buildKarnatakaMarksheets(cceInputs);
                    nextCce = {
                        hasAnnual: Boolean(sa2Marksheet),
                        annualPct: sa2Marksheet?.percentage || 0,
                        annualGrade: sa2Marksheet?.gradeInfo.grade || '',
                        annualTotal: sa2Marksheet?.grandTotal || 0,
                        annualMax: sa2Marksheet?.grandMax || 0,
                    };
                    setProfileCceSummary(nextCce);
                } else {
                    setMarksHistoryCards([]);
                    setProfileCceSummary(nextCce);
                }
            }

            await setCachedData(user.id, 'parent_profile_data', {
                student: studentData,
                schoolClass: nextClass,
                attendanceStats: nextAttStats,
                chartData: nextChart,
                weeklyAttendance: nextWeekly,
                isUpTrend: nextIsUp,
                marksHistoryCards: nextHistory,
                profileCceSummary: nextCce,
            });
        } catch (e) {
            console.error('Fetch error:', e);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [user]);

    useFocusEffect(
        useCallback(() => {
            if (user?.id) {
                void fetchData(false);
            }
        }, [user?.id, fetchData])
    );
    const onRefresh = () => { setRefreshing(true); void fetchData(true); };

    const handleLogout = () => {
        if (Platform.OS === 'web') {
            if (window.confirm('Are you sure you want to logout?')) {
                logout();
            }
        } else {
            Alert.alert('Logout', 'Are you sure you want to logout?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Logout', style: 'destructive', onPress: () => logout() },
            ]);
        }
    };

    if (loading) {
        return (
            <View style={styles.loader}>
                <ActivityIndicator size="large" color="#A855F7" />
            </View>
        );
    }

    const attendancePct = attendanceStats.total > 0
        ? Math.round((attendanceStats.present / attendanceStats.total) * 100)
        : 95;

    return (
        <LinearGradient colors={['#090514', '#150E28', '#07040E']} style={{ flex: 1 }}>
            <StatusBar barStyle="light-content" />
            
            <View style={styles.navHeader}>
                <TouchableOpacity style={styles.navCircleBtn} onPress={() => setShowAccountSwitcher(true)}>
                    <Ionicons name="swap-horizontal" size={18} color="#A855F7" />
                </TouchableOpacity>
                <Text style={styles.navTitle}>Student Profile</Text>
                <TouchableOpacity style={styles.navCircleBtn} onPress={handleLogout}>
                    <Ionicons name="log-out-outline" size={18} color="#EF4444" />
                </TouchableOpacity>
            </View>

            <ScrollView
                style={styles.container}
                contentContainerStyle={styles.scrollContent}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#A855F7" />}
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.profileHeader}>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => {
                            const photo = student?.photo_url || user?.photo_url;
                            if (photo) setFullScreenImage(photo);
                        }}
                    >
                        <LinearGradient colors={['#A855F7', '#EC4899']} style={styles.avatarBorder}>
                            <View style={styles.avatarInner}>
                                {student?.photo_url || user?.photo_url ? (
                                    <CachedImage source={{ uri: student?.photo_url ?? user?.photo_url }} style={styles.avatarImage} />
                                ) : (
                                    <Text style={styles.avatarText}>{user?.full_name?.charAt(0).toUpperCase()}</Text>
                                )}
                            </View>
                        </LinearGradient>
                    </TouchableOpacity>
                    <Text style={styles.name}>{user?.full_name}</Text>
                    <Text style={styles.subtext}>Registration: {student?.registration_number ?? 'N/A'}</Text>
                </View>

                <View style={styles.statsRow}>
                    <View style={styles.statCard}>
                        <Text style={styles.statValue}>{attendancePct}%</Text>
                        <Text style={styles.statLabel}>Attendance</Text>
                    </View>
                    <View style={styles.statCard}>
                        <Text style={styles.statValue}>{schoolClass?.class_name ?? '—'}</Text>
                        <Text style={styles.statLabel}>Class</Text>
                    </View>
                    <View style={styles.statCard}>
                        <Text style={styles.statValue}>#{student?.roll_number ?? '—'}</Text>
                        <Text style={styles.statLabel}>Roll No</Text>
                    </View>
                </View>

                {/* Weekly Attendance Card */}
                <View style={styles.performanceCard}>
                    <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>📅 Weekly Attendance</Text>
                        <View style={styles.avgBadge}>
                            <Text style={styles.avgBadgeText}>{attendancePct}% Avg</Text>
                        </View>
                    </View>

                    <View style={styles.weeklyContainer}>
                        {weeklyAttendance.map((day) => {
                            let pillBg = 'rgba(255, 255, 255, 0.05)';
                            let pillBorder = 'rgba(255, 255, 255, 0.1)';
                            let iconName: 'checkmark' | 'close' | null = null;
                            let iconColor = '#FFFFFF';

                            if (day.status === 'Present') {
                                pillBg = 'rgba(16, 185, 129, 0.15)';
                                pillBorder = 'rgba(16, 185, 129, 0.3)';
                                iconName = 'checkmark';
                                iconColor = '#10B981';
                            } else if (day.status === 'Absent') {
                                pillBg = 'rgba(239, 68, 68, 0.15)';
                                pillBorder = 'rgba(239, 68, 68, 0.3)';
                                iconName = 'close';
                                iconColor = '#EF4444';
                            }

                            return (
                                <View key={day.date} style={styles.weeklyPillContainer}>
                                    <View style={[styles.weeklyPill, { backgroundColor: pillBg, borderColor: pillBorder }]}>
                                        {iconName && <Ionicons name={iconName} size={16} color={iconColor} />}
                                    </View>
                                    <Text style={styles.weeklyDayText}>{day.day}</Text>
                                </View>
                            );
                        })}
                    </View>

                    <View style={styles.attendanceStatsGrid}>
                        <View style={styles.attendanceStatBoxGreen}>
                            <Text style={styles.attendanceStatValGreen}>{attendanceStats.present}</Text>
                            <Text style={styles.attendanceStatLabelGreen}>Presents</Text>
                        </View>
                        <View style={styles.attendanceStatBoxRed}>
                            <Text style={styles.attendanceStatValRed}>{attendanceStats.absent}</Text>
                            <Text style={styles.attendanceStatLabelRed}>Absents</Text>
                        </View>
                    </View>
                </View>

                {/* Academic Marks Progress Card */}
                {chartData && (
                    <View style={styles.blackChartCard}>
                        <View style={styles.cardHeader}>
                            <View>
                                <Text style={styles.blackChartTitle}>📈 Academic Marks Progress</Text>
                                <Text style={styles.blackChartSub}>Monthly average marks progress (Last 6 Months)</Text>
                            </View>
                            <Ionicons 
                                name={isUpTrend ? "trending-up" : "trending-down"} 
                                size={20} 
                                color={isUpTrend ? "#10B981" : "#EF4444"} 
                            />
                        </View>
                        <View style={styles.chartWrapper}>
                            <LineChart
                                data={chartData}
                                width={Dimensions.get('window').width - 56}
                                height={180}
                                chartConfig={{
                                    backgroundColor: '#000000',
                                    backgroundGradientFrom: '#000000',
                                    backgroundGradientTo: '#000000',
                                    decimalPlaces: 0,
                                    color: (opacity = 1) => isUpTrend ? `rgba(16, 185, 129, ${opacity})` : `rgba(239, 68, 68, ${opacity})`,
                                    labelColor: (opacity = 1) => `rgba(255, 255, 255, ${opacity * 0.5})`,
                                    style: { borderRadius: 16 },
                                    propsForDots: { 
                                        r: '4', 
                                        strokeWidth: '1.5', 
                                        stroke: isUpTrend ? '#10B981' : '#EF4444', 
                                        fill: '#FFF' 
                                    },
                                    formatYLabel: (yLabel) => `${yLabel}%`
                                }}
                                bezier
                                style={styles.chartStyle}
                                fromZero
                            />
                        </View>
                    </View>
                )}

                {/* All Marks Cards History Section (Apple Design) */}
                <View style={styles.performanceCard}>
                    <View style={styles.cardHeader}>
                        <View>
                            <Text style={styles.cardTitle}>🎓 All Marks Cards History</Text>
                            <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginTop: 2 }}>
                                Tap any exam or Karnataka CCE term card anytime
                            </Text>
                        </View>
                        {marksHistoryCards.length > 0 && (
                            <TouchableOpacity
                                style={styles.avgBadge}
                                onPress={() => {
                                    setSelectedCardMode('exam');
                                    setSelectedExamIdForCard(marksHistoryCards[0].examId);
                                    setMarksCardOpen(true);
                                }}
                            >
                                <Text style={styles.avgBadgeText}>View All ({marksHistoryCards.length})</Text>
                            </TouchableOpacity>
                        )}
                    </View>

                    {marksHistoryCards.length === 0 ? (
                        <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', textAlign: 'center', paddingVertical: 14 }}>
                            No published marks cards yet.
                        </Text>
                    ) : (
                        <>
                            {marksHistoryCards.map((item, idx) => (
                                <TouchableOpacity
                                    key={item.examId}
                                    activeOpacity={0.78}
                                    style={[
                                        styles.historyExamRow,
                                        !profileCceSummary.hasAnnual && idx === marksHistoryCards.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 }
                                    ]}
                                    onPress={() => {
                                        setSelectedCardMode('exam');
                                        setSelectedExamIdForCard(item.examId);
                                        setMarksCardOpen(true);
                                    }}
                                >
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ fontSize: 15, fontWeight: '700', color: '#FFFFFF' }}>
                                            {item.examName}
                                        </Text>
                                        <Text style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 2 }}>
                                            {item.yearName ? `${item.yearName} • ` : ''}{item.obtained}/{item.max} marks • {item.subjectCount} subjects
                                        </Text>
                                    </View>
                                    <View style={{ alignItems: 'flex-end', marginRight: 8 }}>
                                        <Text style={{ fontSize: 16, fontWeight: '800', color: '#10B981' }}>
                                            {item.percentage}%
                                        </Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#C084FC' }}>
                                            Grade {item.grade} • Pt {item.point}
                                        </Text>
                                    </View>
                                    <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.4)" />
                                </TouchableOpacity>
                            ))}
                            {profileCceSummary.hasAnnual && (
                                <TouchableOpacity
                                    activeOpacity={0.78}
                                    style={[styles.historyExamRow, { backgroundColor: 'rgba(16, 185, 129, 0.1)', borderRadius: 12, paddingHorizontal: 10, marginTop: 8, borderBottomWidth: 0 }]}
                                    onPress={() => {
                                        setSelectedCardMode('annual');
                                        setSelectedExamIdForCard(null);
                                        setMarksCardOpen(true);
                                    }}
                                >
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ fontSize: 15, fontWeight: '800', color: '#6EE7B7' }}>
                                            Annual Marks Card
                                        </Text>
                                        <Text style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                                            Total Final Marks: {profileCceSummary.annualTotal} / {profileCceSummary.annualMax}
                                        </Text>
                                    </View>
                                    <View style={{ alignItems: 'flex-end', marginRight: 8 }}>
                                        <Text style={{ fontSize: 16, fontWeight: '800', color: '#34D399' }}>
                                            {profileCceSummary.annualPct}%
                                        </Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#6EE7B7' }}>
                                            Grade {profileCceSummary.annualGrade}
                                        </Text>
                                    </View>
                                    <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.5)" />
                                </TouchableOpacity>
                            )}
                        </>
                    )}
                </View>

                <View style={styles.detailsListCard}>
                    {[
                        { icon: 'calendar-outline', label: 'Date of Birth', value: student?.date_of_birth ? new Date(student.date_of_birth).toLocaleDateString('en-IN') : 'N/A' },
                        { icon: 'male-female-outline', label: 'Gender', value: student?.gender ?? 'N/A' },
                        { icon: 'location-outline', label: 'Address', value: student?.address ?? 'N/A' },
                        { icon: 'call-outline', label: "Parent's Phone", value: student?.parent_phone ?? 'N/A' },
                        { icon: 'mail-outline', label: "Parent's Email", value: student?.parent_email ?? 'N/A' },
                    ].map((item, index, arr) => (
                        <View key={item.label}>
                            <View style={styles.detailRow}>
                                <View style={styles.rowLeft}>
                                    <Ionicons name={item.icon as any} size={18} color="#C084FC" style={styles.rowIcon} />
                                    <View>
                                        <Text style={styles.rowLabel}>{item.label}</Text>
                                        <Text style={styles.rowValue}>{item.value}</Text>
                                    </View>
                                </View>
                                <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.2)" />
                            </View>
                            {index < arr.length - 1 && <View style={styles.rowSeparator} />}
                        </View>
                    ))}
                </View>

                {/* System & Credits Section */}
                <View style={styles.creditsCard}>
                    <Text style={styles.creditsTitle}>System Information</Text>
                    <View style={styles.versionRow}>
                        <Text style={styles.versionLabel}>App Version</Text>
                        <Text style={styles.versionVal}>v1.0.0 (Production)</Text>
                    </View>
                    
                    <View style={styles.divider} />
                    
                    <View style={styles.nequonCard}>
                        <Image 
                            source={require('../../../assets/images/nequon_logo.jpg')} 
                            style={styles.nequonLogo} 
                        />
                        <View style={styles.nequonTextContainer}>
                            <Text style={styles.nequonName}>NEQUON</Text>
                            <Text style={styles.nequonTagline}>Next-Gen Engineering & Automation</Text>
                            <Text style={styles.nequonDesc}>
                                Architecting premium high-scale software systems.
                            </Text>
                        </View>
                    </View>
                    
                    <TouchableOpacity 
                        style={styles.nequonButton}
                        activeOpacity={0.8}
                        onPress={() => Linking.openURL('https://nequon.com')}
                    >
                        <Text style={styles.nequonButtonText}>Visit Website</Text>
                    </TouchableOpacity>

                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                        <TouchableOpacity
                            style={[styles.nequonButton, { flex: 1, marginTop: 0, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }]}
                            activeOpacity={0.8}
                            onPress={() => setLegalModalTab('privacy')}
                        >
                            <Text style={[styles.nequonButtonText, { fontSize: 12 }]}>Privacy Policy</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.nequonButton, { flex: 1, marginTop: 0, backgroundColor: 'rgba(239,68,68,0.12)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.28)' }]}
                            activeOpacity={0.8}
                            onPress={() => setLegalModalTab('deletion')}
                        >
                            <Text style={[styles.nequonButtonText, { fontSize: 12, color: '#FCA5A5' }]}>Delete Account</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>

            {/* Full Screen Student Photo Modal with Pure Finger Pinch & Double-Tap Zoom */}
            <Modal
                visible={fullScreenImage !== null}
                transparent={true}
                animationType="fade"
                onRequestClose={() => {
                    setFullScreenImage(null);
                    resetZoom();
                }}
            >
                <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.95)' }}>
                    <View style={styles.fullScreenImageContainer}>
                        <TouchableOpacity
                            style={styles.fullScreenCloseBtn}
                            onPress={() => {
                                setFullScreenImage(null);
                                resetZoom();
                            }}
                        >
                            <Ionicons name="close" size={28} color="#FFF" />
                        </TouchableOpacity>

                        {fullScreenImage && (
                            <View style={{ flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
                                <GestureDetector gesture={composedGesture}>
                                    <Animated.Image
                                        source={{ uri: fullScreenImage }}
                                        style={[
                                            {
                                                width: windowWidth,
                                                height: Dimensions.get('window').height,
                                            },
                                            animatedImageStyle
                                        ]}
                                        resizeMode="contain"
                                    />
                                </GestureDetector>
                            </View>
                        )}
                    </View>
                </GestureHandlerRootView>
            </Modal>

            {/* Instagram-Style Multi-Account Switcher Modal */}
            <AccountSwitcherModal
                visible={showAccountSwitcher}
                onClose={() => setShowAccountSwitcher(false)}
            />

            {/* Marks Card History Modal */}
            {user?.id && (
                <MarksCard
                    visible={marksCardOpen}
                    studentId={user.id}
                    examId={selectedExamIdForCard}
                    initialViewMode={selectedCardMode}
                    onClose={() => {
                        setMarksCardOpen(false);
                        setSelectedExamIdForCard(null);
                    }}
                />
            )}

            <LegalPrivacyModal
                visible={legalModalTab !== null}
                initialTab={legalModalTab ?? 'privacy'}
                onClose={() => setLegalModalTab(null)}
            />
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    scrollContent: { paddingHorizontal: 20, paddingBottom: 110 },
    loader: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#090514' },
    navHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 60 : 40, paddingBottom: 12,
    },
    navCircleBtn: {
        width: 40, height: 40, borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.04)',
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
        justifyContent: 'center', alignItems: 'center'
    },
    navTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
    profileHeader: { alignItems: 'center', marginTop: 16, marginBottom: 28 },
    avatarBorder: { width: 92, height: 92, borderRadius: 46, padding: 2.5, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
    avatarInner: { width: '100%', height: '100%', borderRadius: 44, backgroundColor: '#1A152E', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
    avatarImage: { width: '100%', height: '100%' },
    avatarText: { fontSize: 36, fontWeight: '800', color: '#FFFFFF' },
    name: { fontSize: 20, fontWeight: '700', color: '#FFFFFF' },
    subtext: { fontSize: 13, color: 'rgba(255,255,255,0.4)', marginTop: 4 },
    statsRow: { flexDirection: 'row', gap: 12, marginBottom: 20 },
    statCard: {
        flex: 1, backgroundColor: 'rgba(255, 255, 255, 0.02)',
        borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.06)',
        paddingVertical: 18, alignItems: 'center',
    },
    statValue: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
    statLabel: { fontSize: 11, color: 'rgba(255, 255, 255, 0.4)', marginTop: 4 },
    performanceCard: {
        backgroundColor: 'rgba(255, 255, 255, 0.02)',
        borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.06)',
        padding: 20, marginBottom: 20,
    },
    cardHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: 20,
    },
    cardTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    avgBadge: {
        paddingHorizontal: 12, paddingVertical: 6,
        backgroundColor: 'rgba(16, 185, 129, 0.12)', borderRadius: 20,
    },
    avgBadgeText: { color: '#10B981', fontSize: 13, fontWeight: '700' },
    weeklyContainer: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        gap: 6, marginBottom: 20,
    },
    weeklyPillContainer: {
        flex: 1, alignItems: 'center', gap: 6,
    },
    weeklyPill: {
        width: '100%', height: 48, borderRadius: 24,
        borderWidth: 1, justifyContent: 'center', alignItems: 'center',
    },
    weeklyDayText: { fontSize: 11, fontWeight: '600', color: 'rgba(255, 255, 255, 0.5)' },
    attendanceStatsGrid: {
        flexDirection: 'row', gap: 12,
    },
    attendanceStatBoxGreen: {
        flex: 1, backgroundColor: 'rgba(16, 185, 129, 0.06)', borderRadius: 14,
        padding: 12, alignItems: 'center',
    },
    attendanceStatValGreen: { fontSize: 18, fontWeight: '800', color: '#10B981' },
    attendanceStatLabelGreen: { fontSize: 11, color: '#10B981', marginTop: 2, fontWeight: '600' },
    attendanceStatBoxRed: {
        flex: 1, backgroundColor: 'rgba(239, 68, 68, 0.06)', borderRadius: 14,
        padding: 12, alignItems: 'center',
    },
    attendanceStatValRed: { fontSize: 18, fontWeight: '800', color: '#EF4444' },
    attendanceStatLabelRed: { fontSize: 11, color: '#EF4444', marginTop: 2, fontWeight: '600' },
    blackChartCard: {
        backgroundColor: '#000000',
        borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)',
        padding: 20, marginBottom: 24, overflow: 'hidden'
    },
    blackChartTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    blackChartSub: { fontSize: 11, color: 'rgba(255, 255, 255, 0.4)', marginTop: 2 },
    chartWrapper: { alignItems: 'center', marginLeft: -8 },
    chartStyle: { borderRadius: 16 },
    detailsListCard: {
        backgroundColor: 'rgba(255, 255, 255, 0.02)',
        borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.06)',
        paddingHorizontal: 18, paddingVertical: 8,
    },
    detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 },
    rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 },
    rowIcon: { width: 20 },
    rowLabel: { fontSize: 11, color: 'rgba(255,255,255,0.4)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
    rowValue: { fontSize: 14, color: '#FFFFFF', fontWeight: '500', marginTop: 2 },
    rowSeparator: { height: 1, backgroundColor: 'rgba(255, 255, 255, 0.05)' },
    cceShortcutChip: {
        backgroundColor: 'rgba(168, 85, 247, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(168, 85, 247, 0.35)',
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginRight: 10,
    },
    cceShortcutTitle: { fontSize: 11, fontWeight: '700', color: '#C084FC', textTransform: 'uppercase' },
    cceShortcutMeta: { fontSize: 14, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
    historyExamRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    },
    creditsCard: {
        backgroundColor: 'rgba(255, 255, 255, 0.02)',
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.06)',
        padding: 20,
        marginTop: 20,
    },
    creditsTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#FFFFFF',
        marginBottom: 16,
    },
    versionRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    versionLabel: {
        fontSize: 13,
        color: 'rgba(255,255,255,0.4)',
    },
    versionVal: {
        fontSize: 13,
        color: '#FFFFFF',
        fontWeight: '600',
    },
    divider: {
        height: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        marginVertical: 14,
    },
    nequonCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        backgroundColor: '#090514',
        borderColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        padding: 16,
        borderRadius: 16,
        marginBottom: 16,
    },
    nequonLogo: {
        width: 54,
        height: 54,
        borderRadius: 12,
        borderColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1,
    },
    nequonTextContainer: {
        flex: 1,
    },
    nequonName: {
        fontSize: 16,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 0.5,
    },
    nequonTagline: {
        fontSize: 11,
        fontWeight: '600',
        color: '#A855F7',
        marginTop: 2,
    },
    nequonDesc: {
        fontSize: 10,
        color: 'rgba(255,255,255,0.5)',
        marginTop: 4,
        lineHeight: 14,
    },
    nequonButton: {
        backgroundColor: '#FFFFFF',
        paddingVertical: 12,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    nequonButtonText: {
        color: '#090514',
        fontSize: 14,
        fontWeight: '700',
    },
    fullScreenImageContainer: {
        flex: 1,
        backgroundColor: '#090514',
        justifyContent: 'center',
        alignItems: 'center',
    },
    fullScreenCloseBtn: {
        position: 'absolute',
        top: 48,
        right: 20,
        zIndex: 50,
        padding: 8,
        backgroundColor: 'rgba(255, 255, 255, 0.2)',
        borderRadius: 20,
    },
    modalHeaderBar: {
        width: '100%',
        height: 60,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        marginTop: Platform.OS === 'ios' ? 50 : 20,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    },
    modalHeaderTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
    headerBtn: { padding: 8 },
    zoomControlBar: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'space-around',
        alignItems: 'center',
        paddingVertical: 16,
        backgroundColor: 'rgba(21, 14, 40, 0.95)',
        borderTopWidth: 1,
        borderTopColor: 'rgba(255, 255, 255, 0.05)',
        paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    },
    zoomBtn: { alignItems: 'center', minWidth: 70 },
    zoomBtnReset: { opacity: 0.8 },
    zoomBtnText: { color: '#FFF', fontSize: 11, fontWeight: '600', marginTop: 4 },
});
