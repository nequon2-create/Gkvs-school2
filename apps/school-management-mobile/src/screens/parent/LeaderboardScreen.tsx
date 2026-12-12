import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Modal,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuthStore } from '../../store/authStore';
import { supabase } from '../../config/supabase';
import { SoundEffects, SoundRef } from '../../components/SoundEffects';
import { AppleTouchable } from '../../components/AppleTouchable';
import { CachedImage, getCachedMediaUri } from '../../components/CachedImage';
import { getCachedData, isCacheFresh, setCachedData } from '../../utils/localDataCache';

interface SubjectMark {
    subject_name: string;
    subject_code: string;
    marks_obtained: number;
    max_marks: number;
    grade: string;
}

interface LeaderboardStudent {
    student_id: string;
    full_name: string;
    photo_url: string | null;
    avgMarks: number;
    totalObtained: number;
    totalMax: number;
    rank: number;
    subjects: SubjectMark[];
}

interface Exam {
    id: string;
    exam_name: string;
    exam_type: string;
}

interface TierStyle {
    label: string;
    tierName: string;
    accent: string;
    accentSoft: string;
    border: string;
    cardGradient: [string, string];
    medalIcon: keyof typeof Ionicons.glyphMap;
}

const getTierStyle = (rank: number): TierStyle => {
    if (rank === 1) {
        return {
            label: 'Gold Scholar',
            tierName: 'Gold',
            accent: '#F5C451',
            accentSoft: 'rgba(245, 196, 81, 0.16)',
            border: 'rgba(245, 196, 81, 0.45)',
            cardGradient: ['#231D10', '#12131A'],
            medalIcon: 'trophy',
        };
    }
    if (rank === 2) {
        return {
            label: 'Silver Scholar',
            tierName: 'Silver',
            accent: '#D1D5DB',
            accentSoft: 'rgba(209, 213, 219, 0.14)',
            border: 'rgba(209, 213, 219, 0.38)',
            cardGradient: ['#1C1F26', '#11131A'],
            medalIcon: 'medal',
        };
    }
    if (rank === 3) {
        return {
            label: 'Bronze Scholar',
            tierName: 'Bronze',
            accent: '#E59866',
            accentSoft: 'rgba(229, 152, 102, 0.16)',
            border: 'rgba(229, 152, 102, 0.4)',
            cardGradient: ['#221812', '#11131A'],
            medalIcon: 'ribbon',
        };
    }
    return {
        label: 'Honor Roll',
        tierName: 'Scholar',
        accent: '#38BDF8',
        accentSoft: 'rgba(56, 189, 248, 0.14)',
        border: 'rgba(255, 255, 255, 0.12)',
        cardGradient: ['#141B29', '#0F121A'],
        medalIcon: 'star',
    };
};

const getGradeColor = (grade: string): string => {
    if (grade === 'A+' || grade === 'A') return '#34D399';
    if (grade === 'B+' || grade === 'B') return '#38BDF8';
    if (grade === 'C' || grade === 'D') return '#FBBF24';
    return '#F87171';
};

export default function ParentLeaderboardScreen({ navigation }: any) {
    const { user, syncUserSession } = useAuthStore();
    const soundRef = useRef<SoundRef>(null);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [className, setClassName] = useState('My Class');
    const [activeExam, setActiveExam] = useState<Exam | null>(null);
    const [leaderboard, setLeaderboard] = useState<LeaderboardStudent[]>([]);

    // Apple Modal & 3D Flip Card State
    const [selectedStudent, setSelectedStudent] = useState<LeaderboardStudent | null>(null);
    const [cardFlipped, setCardFlipped] = useState(false);

    // Critically damped entry & responsive 3D flip spring
    const [overlayOpacity] = useState(() => new Animated.Value(0));
    const [cardScale] = useState(() => new Animated.Value(0.92));
    const [cardRotation] = useState(() => new Animated.Value(0));

    const loadArenaData = useCallback(async (forceRefresh = false) => {
        try {
            const cacheScope = user?.id || 'shared';
            const cached = await getCachedData<{
                className: string;
                activeExam: Exam | null;
                leaderboard: LeaderboardStudent[];
            }>(cacheScope, 'parent_arena_leaderboard');
            if (cached?.data) {
                setClassName(cached.data.className);
                setActiveExam(cached.data.activeExam);
                setLeaderboard(cached.data.leaderboard);
                setLoading(false);
                if (!forceRefresh && isCacheFresh(cached.updatedAt, 5 * 60 * 1000)) {
                    setRefreshing(false);
                    return;
                }
            }

            let resolvedClassId = user?.class_id;
            let resolvedYearId = user?.academic_year_id;

            // Hydrate missing class_id / academic_year_id on older cached sessions
            if (!resolvedClassId && user?.id) {
                const { data: studentRow } = await supabase
                    .from('students')
                    .select('class_id, academic_year_id')
                    .eq('id', user.id)
                    .maybeSingle();

                if (studentRow) {
                    resolvedClassId = studentRow.class_id || undefined;
                    resolvedYearId = studentRow.academic_year_id || undefined;
                    await syncUserSession({
                        class_id: resolvedClassId,
                        academic_year_id: resolvedYearId,
                    });
                }
            }

            if (!resolvedClassId) {
                setLeaderboard([]);
                setActiveExam(null);
                return;
            }

            let examsQuery = supabase
                .from('exams')
                .select('id, exam_name, exam_type, exam_date')
                .eq('class_id', resolvedClassId)
                .eq('is_published', true)
                .order('exam_date', { ascending: false });

            if (resolvedYearId) {
                examsQuery = examsQuery.eq('academic_year_id', resolvedYearId);
            }

            const [classRes, examsRes] = await Promise.all([
                supabase
                    .from('classes')
                    .select('class_name, section')
                    .eq('id', resolvedClassId)
                    .maybeSingle(),
                examsQuery,
            ]);

            const resolvedClassLabel = classRes.data
                ? `${classRes.data.class_name}${classRes.data.section ? ` ${classRes.data.section}` : ''}`
                : 'My Class';
            if (classRes.data) {
                setClassName(resolvedClassLabel);
            }

            const examsList = examsRes.data || [];

            if (examsList.length === 0) {
                setActiveExam(null);
                setLeaderboard([]);
                return;
            }

            const examIds = examsList.map((e: any) => e.id);
            let chosenExam: any = null;
            let chosenRows: any[] = [];

            // Prefer the most recent exam where the current student has marks, or fall back to latest exam with class rows
            if (user?.id) {
                const { data: ownMarks } = await supabase
                    .from('marks')
                    .select('exam_id')
                    .in('exam_id', examIds)
                    .eq('student_id', user.id);
                const ownExamSet = new Set((ownMarks || []).map((m: any) => m.exam_id));
                chosenExam = examsList.find((ex: any) => ownExamSet.has(ex.id)) || null;
            }

            if (chosenExam) {
                const { data: arenaRows, error: arenaErr } = await supabase.rpc('get_class_arena_leaderboard', {
                    p_class_id: resolvedClassId,
                    p_academic_year_id: resolvedYearId || null,
                    p_exam_id: chosenExam.id,
                });
                if (arenaErr) throw arenaErr;
                chosenRows = (arenaRows || []).filter((r: any) => Array.isArray(r.subjects) && r.subjects.length > 0);
            } else {
                for (const ex of examsList) {
                    const { data: arenaRows, error: arenaErr } = await supabase.rpc('get_class_arena_leaderboard', {
                        p_class_id: resolvedClassId,
                        p_academic_year_id: resolvedYearId || null,
                        p_exam_id: ex.id,
                    });
                    if (arenaErr) throw arenaErr;
                    const nonEmpty = (arenaRows || []).filter((r: any) => Array.isArray(r.subjects) && r.subjects.length > 0);
                    if (nonEmpty.length > 0) {
                        chosenExam = ex;
                        chosenRows = nonEmpty;
                        break;
                    }
                }
            }

            if (!chosenExam || chosenRows.length === 0) {
                setActiveExam(null);
                setLeaderboard([]);
                await setCachedData(cacheScope, 'parent_arena_leaderboard', {
                    className: resolvedClassLabel,
                    activeExam: null,
                    leaderboard: [],
                });
                return;
            }

            const nextExam: Exam = {
                id: chosenExam.id,
                exam_name: chosenExam.exam_name,
                exam_type: chosenExam.exam_type,
            };
            const nextLeaderboard: LeaderboardStudent[] = chosenRows.map((row: any, idx: number) => ({
                student_id: row.student_id,
                full_name: row.full_name,
                photo_url: row.photo_url,
                totalObtained: Number(row.total_obtained) || 0,
                totalMax: Number(row.total_max) || 0,
                avgMarks: Number(row.avg_marks) || 0,
                rank: Number(row.rank) || idx + 1,
                subjects: Array.isArray(row.subjects) ? row.subjects : [],
            }));

            setActiveExam(nextExam);
            setLeaderboard(nextLeaderboard);
            await setCachedData(cacheScope, 'parent_arena_leaderboard', {
                className: resolvedClassLabel,
                activeExam: nextExam,
                leaderboard: nextLeaderboard,
            });
            void Promise.all(
                nextLeaderboard
                    .map((row) => row.photo_url)
                    .filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url))
                    .slice(0, 30)
                    .map((url) => getCachedMediaUri(url))
            );
        } catch (e) {
            console.error('Error loading Arena leaderboard:', e);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [user, syncUserSession]);

    useEffect(() => {
        const timer = setTimeout(() => {
            void loadArenaData();
        }, 0);
        return () => clearTimeout(timer);
    }, [loadArenaData]);

    const onRefresh = () => {
        setRefreshing(true);
        void loadArenaData(true);
    };

    const handleRowClick = (student: LeaderboardStudent) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setSelectedStudent(student);
        setCardFlipped(false);
        cardRotation.setValue(0);
        overlayOpacity.setValue(0);
        cardScale.setValue(0.92);

        Animated.parallel([
            Animated.timing(overlayOpacity, {
                toValue: 1,
                duration: 200,
                useNativeDriver: true,
            }),
            Animated.spring(cardScale, {
                toValue: 1,
                damping: 22,
                stiffness: 260,
                mass: 0.9,
                useNativeDriver: true,
            }),
        ]).start();

        soundRef.current?.playWin();
    };

    const handleCardFlip = () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const toValue = cardFlipped ? 0 : 180;
        soundRef.current?.playFlip();

        Animated.spring(cardRotation, {
            toValue,
            damping: 18,
            stiffness: 200,
            mass: 0.9,
            useNativeDriver: true,
        }).start();

        setCardFlipped(!cardFlipped);
    };

    const handleCloseCard = () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

        Animated.parallel([
            Animated.timing(overlayOpacity, {
                toValue: 0,
                duration: 170,
                useNativeDriver: true,
            }),
            Animated.timing(cardScale, {
                toValue: 0.94,
                duration: 170,
                useNativeDriver: true,
            }),
        ]).start(() => {
            setSelectedStudent(null);
        });
    };

    const frontRotate = cardRotation.interpolate({
        inputRange: [0, 180],
        outputRange: ['0deg', '180deg'],
    });

    const backRotate = cardRotation.interpolate({
        inputRange: [0, 180],
        outputRange: ['180deg', '360deg'],
    });

    const frontOpacity = cardRotation.interpolate({
        inputRange: [0, 89, 90, 180],
        outputRange: [1, 1, 0, 0],
    });

    const backOpacity = cardRotation.interpolate({
        inputRange: [0, 89, 90, 180],
        outputRange: [0, 0, 1, 1],
    });

    return (
        <LinearGradient colors={['#090B12', '#101423', '#080A10']} style={styles.container}>
            <StatusBar barStyle="light-content" />
            <SoundEffects ref={soundRef} />

            {/* Top Navigation Header */}
            <View style={styles.header}>
                <AppleTouchable
                    style={styles.headerBackBtn}
                    onPress={() => navigation.navigate('Home')}
                >
                    <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
                </AppleTouchable>

                <View style={styles.headerTitleWrap}>
                    <Text style={styles.headerEyebrow}>CLASS ARENA</Text>
                    <Text style={styles.headerTitle} numberOfLines={1}>
                        {className}
                    </Text>
                </View>

                <View style={{ width: 40 }} />
            </View>

            {/* Active Exam Pill */}
            {activeExam && !loading && (
                <View style={styles.examPill}>
                    <Ionicons name="sparkles" size={13} color="#F5C451" />
                    <Text style={styles.examPillText} numberOfLines={1}>
                        {activeExam.exam_name}
                        {activeExam.exam_type ? ` • ${activeExam.exam_type}` : ''}
                    </Text>
                </View>
            )}

            {loading ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#0A84FF" />
                    <Text style={styles.loadingText}>Loading class rankings...</Text>
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            tintColor="#0A84FF"
                        />
                    }
                >
                    {leaderboard.length === 0 ? (
                        <View style={styles.emptyCard}>
                            <View style={styles.emptyIconCircle}>
                                <Ionicons name="trophy-outline" size={30} color="rgba(255,255,255,0.45)" />
                            </View>
                            <Text style={styles.emptyTitle}>No Rankings Yet</Text>
                            <Text style={styles.emptySubtitle}>
                                Rankings will appear here as soon as exam marks are published for your class.
                            </Text>
                        </View>
                    ) : (
                        <View style={styles.listSurface}>
                            {leaderboard.map((student) => {
                                const tier = getTierStyle(student.rank);
                                const isCurrentUser = student.student_id === user?.id;

                                return (
                                    <AppleTouchable
                                        key={student.student_id}
                                        scaleTo={0.975}
                                        onPress={() => handleRowClick(student)}
                                        style={[
                                            styles.studentCard,
                                            { borderColor: isCurrentUser ? '#0A84FF' : tier.border },
                                            isCurrentUser && styles.studentCardCurrent,
                                        ]}
                                    >
                                        {/* Rank Indicator */}
                                        <View
                                            style={[
                                                styles.rankPill,
                                                { backgroundColor: tier.accentSoft },
                                            ]}
                                        >
                                            {student.rank <= 3 ? (
                                                <Ionicons
                                                    name={tier.medalIcon}
                                                    size={15}
                                                    color={tier.accent}
                                                />
                                            ) : (
                                                <Text style={[styles.rankText, { color: tier.accent }]}>
                                                    {student.rank}
                                                </Text>
                                            )}
                                        </View>

                                        {/* Student Portrait */}
                                        <View
                                            style={[
                                                styles.avatarRing,
                                                { borderColor: tier.accent },
                                            ]}
                                        >
                                            {student.photo_url ? (
                                                <CachedImage
                                                    source={{ uri: student.photo_url }}
                                                    style={styles.avatarImage}
                                                />
                                            ) : (
                                                <View style={styles.avatarFallback}>
                                                    <Text style={styles.avatarInitial}>
                                                        {student.full_name.charAt(0).toUpperCase()}
                                                    </Text>
                                                </View>
                                            )}
                                        </View>

                                        {/* Name & Tier */}
                                        <View style={styles.studentInfoCol}>
                                            <View style={styles.nameRow}>
                                                <Text style={styles.studentName} numberOfLines={1}>
                                                    {student.full_name}
                                                </Text>
                                                {isCurrentUser && (
                                                    <View style={styles.youBadge}>
                                                        <Text style={styles.youBadgeText}>You</Text>
                                                    </View>
                                                )}
                                            </View>
                                            <Text style={styles.studentMeta} numberOfLines={1}>
                                                Rank #{student.rank} • {tier.label} • {student.totalObtained}/{student.totalMax}
                                            </Text>
                                        </View>

                                        {/* Percentage Score */}
                                        <View style={styles.scoreCol}>
                                            <Text style={[styles.scoreValue, { color: tier.accent }]}>
                                                {student.avgMarks}%
                                            </Text>
                                            <Ionicons
                                                name="chevron-forward"
                                                size={15}
                                                color="rgba(255,255,255,0.35)"
                                            />
                                        </View>
                                    </AppleTouchable>
                                );
                            })}
                        </View>
                    )}
                </ScrollView>
            )}

            {/* Apple-Style Interactive 3D Student Detail Card Modal */}
            <Modal
                transparent
                visible={selectedStudent !== null}
                onRequestClose={handleCloseCard}
                animationType="none"
            >
                {selectedStudent && (() => {
                    const tier = getTierStyle(selectedStudent.rank);

                    return (
                        <Animated.View style={[styles.modalScrim, { opacity: overlayOpacity }]}>
                            <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseCard} />

                            <Animated.View
                                style={[
                                    styles.cardContainer,
                                    { transform: [{ scale: cardScale }] },
                                ]}
                            >
                                <Pressable
                                    onPress={handleCardFlip}
                                    style={{ width: '100%', height: '100%' }}
                                >
                                    <View style={styles.cardFlipStage}>
                                        {/* FRONT SIDE */}
                                        <Animated.View
                                            style={[
                                                styles.cardFace,
                                                {
                                                    opacity: frontOpacity,
                                                    transform: [
                                                        { perspective: 1200 },
                                                        { rotateY: frontRotate },
                                                    ],
                                                },
                                            ]}
                                        >
                                            <LinearGradient
                                                colors={tier.cardGradient}
                                                style={[
                                                    styles.cardSurface,
                                                    { borderColor: tier.border },
                                                ]}
                                            >
                                                {/* Top Pill Bar */}
                                                <View style={styles.cardTopRow}>
                                                    <View
                                                        style={[
                                                            styles.cardRankChip,
                                                            { backgroundColor: tier.accentSoft },
                                                        ]}
                                                    >
                                                        <Ionicons
                                                            name={tier.medalIcon}
                                                            size={13}
                                                            color={tier.accent}
                                                        />
                                                        <Text
                                                            style={[
                                                                styles.cardRankChipText,
                                                                { color: tier.accent },
                                                            ]}
                                                        >
                                                            Rank #{selectedStudent.rank} • {tier.tierName}
                                                        </Text>
                                                    </View>

                                                    <View style={styles.flipHintPill}>
                                                        <Ionicons
                                                            name="repeat"
                                                            size={13}
                                                            color="rgba(255,255,255,0.65)"
                                                        />
                                                    </View>
                                                </View>

                                                {/* Portrait */}
                                                <View
                                                    style={[
                                                        styles.cardPortraitFrame,
                                                        { borderColor: tier.border },
                                                    ]}
                                                >
                                                    {selectedStudent.photo_url ? (
                                                        <CachedImage
                                                            source={{ uri: selectedStudent.photo_url }}
                                                            style={styles.cardPortraitImg}
                                                        />
                                                    ) : (
                                                        <View style={styles.cardPortraitFallback}>
                                                            <Text
                                                                style={[
                                                                    styles.cardPortraitInitial,
                                                                    { color: tier.accent },
                                                                ]}
                                                            >
                                                                {selectedStudent.full_name.charAt(0).toUpperCase()}
                                                            </Text>
                                                        </View>
                                                    )}
                                                </View>

                                                {/* Student Title */}
                                                <View style={styles.cardIdentityBlock}>
                                                    <Text style={styles.cardStudentName} numberOfLines={1}>
                                                        {selectedStudent.full_name}
                                                    </Text>
                                                    <Text style={styles.cardClassLabel} numberOfLines={1}>
                                                        {className}
                                                        {activeExam ? ` • ${activeExam.exam_name}` : ''}
                                                    </Text>
                                                </View>

                                                {/* Apple Metric Tiles */}
                                                <View style={styles.metricsRow}>
                                                    <View style={styles.metricTile}>
                                                        <Text style={styles.metricLabel}>AVERAGE</Text>
                                                        <Text
                                                            style={[
                                                                styles.metricValue,
                                                                { color: tier.accent },
                                                            ]}
                                                        >
                                                            {selectedStudent.avgMarks}%
                                                        </Text>
                                                    </View>

                                                    <View style={styles.metricTile}>
                                                        <Text style={styles.metricLabel}>SCORE</Text>
                                                        <Text style={styles.metricValue}>
                                                            {selectedStudent.totalObtained}/{selectedStudent.totalMax}
                                                        </Text>
                                                    </View>

                                                    <View style={styles.metricTile}>
                                                        <Text style={styles.metricLabel}>SUBJECTS</Text>
                                                        <Text style={styles.metricValue}>
                                                            {selectedStudent.subjects.length}
                                                        </Text>
                                                    </View>
                                                </View>

                                                <Text style={styles.tapCueText}>
                                                    Tap card to view subject marks
                                                </Text>
                                            </LinearGradient>
                                        </Animated.View>

                                        {/* BACK SIDE (Subject Marks Breakdown) */}
                                        <Animated.View
                                            style={[
                                                styles.cardFace,
                                                {
                                                    opacity: backOpacity,
                                                    transform: [
                                                        { perspective: 1200 },
                                                        { rotateY: backRotate },
                                                    ],
                                                },
                                            ]}
                                        >
                                            <LinearGradient
                                                colors={tier.cardGradient}
                                                style={[
                                                    styles.cardSurface,
                                                    { borderColor: tier.border },
                                                ]}
                                            >
                                                <View style={styles.cardTopRow}>
                                                    <View>
                                                        <Text style={styles.backEyebrow}>SUBJECT MARKS</Text>
                                                        <Text style={styles.backTitle} numberOfLines={1}>
                                                            {selectedStudent.full_name}
                                                        </Text>
                                                    </View>
                                                    <View
                                                        style={[
                                                            styles.cardRankChip,
                                                            { backgroundColor: tier.accentSoft },
                                                        ]}
                                                    >
                                                        <Text
                                                            style={[
                                                                styles.cardRankChipText,
                                                                { color: tier.accent },
                                                            ]}
                                                        >
                                                            {selectedStudent.avgMarks}%
                                                        </Text>
                                                    </View>
                                                </View>

                                                <ScrollView
                                                    style={styles.subjectsScroll}
                                                    showsVerticalScrollIndicator={false}
                                                >
                                                    {selectedStudent.subjects.map((sub, i) => {
                                                        const gradeColor = getGradeColor(sub.grade);
                                                        return (
                                                            <View key={i} style={styles.subjectRow}>
                                                                <View style={{ flex: 1 }}>
                                                                    <Text
                                                                        style={styles.subjectName}
                                                                        numberOfLines={1}
                                                                    >
                                                                        {sub.subject_name}
                                                                    </Text>
                                                                    <Text style={styles.subjectCode}>
                                                                        {sub.subject_code}
                                                                    </Text>
                                                                </View>
                                                                <Text style={styles.subjectMarks}>
                                                                    {sub.marks_obtained}/{sub.max_marks}
                                                                </Text>
                                                                <View
                                                                    style={[
                                                                        styles.gradePill,
                                                                        {
                                                                            backgroundColor: `${gradeColor}22`,
                                                                        },
                                                                    ]}
                                                                >
                                                                    <Text
                                                                        style={[
                                                                            styles.gradePillText,
                                                                            { color: gradeColor },
                                                                        ]}
                                                                    >
                                                                        {sub.grade}
                                                                    </Text>
                                                                </View>
                                                            </View>
                                                        );
                                                    })}
                                                </ScrollView>

                                                <Text style={styles.tapCueText}>
                                                    Tap card to flip back
                                                </Text>
                                            </LinearGradient>
                                        </Animated.View>
                                    </View>
                                </Pressable>
                            </Animated.View>

                            <AppleTouchable style={styles.closeBtn} onPress={handleCloseCard}>
                                <Ionicons name="close" size={20} color="#FFFFFF" />
                                <Text style={styles.closeBtnText}>Close</Text>
                            </AppleTouchable>
                        </Animated.View>
                    );
                })()}
            </Modal>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        paddingTop: Platform.OS === 'ios' ? 58 : 42,
        paddingHorizontal: 18,
        paddingBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    headerBackBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.12)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitleWrap: {
        flex: 1,
        alignItems: 'center',
        paddingHorizontal: 10,
    },
    headerEyebrow: {
        fontSize: 10.5,
        fontWeight: '700',
        letterSpacing: 1.4,
        color: 'rgba(255, 255, 255, 0.55)',
    },
    headerTitle: {
        fontSize: 22,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: -0.4,
        marginTop: 2,
    },
    examPill: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        gap: 6,
        backgroundColor: 'rgba(255, 255, 255, 0.07)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.12)',
        borderRadius: 999,
        paddingVertical: 6,
        paddingHorizontal: 14,
        marginBottom: 14,
    },
    examPillText: {
        color: 'rgba(255, 255, 255, 0.88)',
        fontSize: 12.5,
        fontWeight: '600',
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 12,
    },
    loadingText: {
        color: 'rgba(255, 255, 255, 0.65)',
        fontSize: 14,
        fontWeight: '600',
    },
    scrollContent: {
        paddingHorizontal: 16,
        paddingTop: 4,
        paddingBottom: 112,
    },
    emptyCard: {
        marginTop: 32,
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
        padding: 32,
        alignItems: 'center',
    },
    emptyIconCircle: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 14,
    },
    emptyTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: '#FFFFFF',
        letterSpacing: -0.2,
    },
    emptySubtitle: {
        marginTop: 6,
        fontSize: 13.5,
        lineHeight: 19,
        color: 'rgba(255, 255, 255, 0.55)',
        textAlign: 'center',
    },
    listSurface: {
        gap: 10,
    },
    studentCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.055)',
        borderWidth: 1,
        borderRadius: 18,
        paddingVertical: 12,
        paddingHorizontal: 14,
        gap: 12,
    },
    studentCardCurrent: {
        backgroundColor: 'rgba(10, 132, 255, 0.12)',
    },
    rankPill: {
        width: 32,
        height: 32,
        borderRadius: 11,
        justifyContent: 'center',
        alignItems: 'center',
    },
    rankText: {
        fontSize: 14,
        fontWeight: '800',
        fontVariant: ['tabular-nums'],
    },
    avatarRing: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1.5,
        padding: 1.5,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
    },
    avatarImage: {
        width: '100%',
        height: '100%',
        borderRadius: 20,
    },
    avatarFallback: {
        width: '100%',
        height: '100%',
        borderRadius: 20,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitial: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    studentInfoCol: {
        flex: 1,
        minWidth: 0,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    studentName: {
        color: '#FFFFFF',
        fontSize: 15.5,
        fontWeight: '700',
        letterSpacing: -0.2,
        flexShrink: 1,
    },
    youBadge: {
        backgroundColor: '#0A84FF',
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 2,
    },
    youBadgeText: {
        color: '#FFFFFF',
        fontSize: 10,
        fontWeight: '700',
    },
    studentMeta: {
        color: 'rgba(255, 255, 255, 0.56)',
        fontSize: 12,
        fontWeight: '500',
        marginTop: 2,
        fontVariant: ['tabular-nums'],
    },
    scoreCol: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    scoreValue: {
        fontSize: 17,
        fontWeight: '800',
        letterSpacing: -0.3,
        fontVariant: ['tabular-nums'],
    },

    // Modal & 3D Flip Card
    modalScrim: {
        flex: 1,
        backgroundColor: 'rgba(5, 7, 13, 0.84)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 22,
    },
    cardContainer: {
        width: '100%',
        maxWidth: 332,
        height: 458,
    },
    cardFlipStage: {
        width: '100%',
        height: '100%',
        position: 'relative',
    },
    cardFace: {
        position: 'absolute',
        width: '100%',
        height: '100%',
        backfaceVisibility: 'hidden',
    },
    cardSurface: {
        flex: 1,
        borderRadius: 28,
        borderWidth: 1,
        padding: 20,
        justifyContent: 'space-between',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 18 },
        shadowOpacity: 0.45,
        shadowRadius: 28,
        elevation: 14,
    },
    cardTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    cardRankChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: 999,
    },
    cardRankChipText: {
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.2,
    },
    flipHintPill: {
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    cardPortraitFrame: {
        width: 152,
        height: 152,
        borderRadius: 26,
        borderWidth: 1.5,
        alignSelf: 'center',
        overflow: 'hidden',
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
    },
    cardPortraitImg: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    cardPortraitFallback: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    cardPortraitInitial: {
        fontSize: 56,
        fontWeight: '800',
    },
    cardIdentityBlock: {
        alignItems: 'center',
        gap: 4,
    },
    cardStudentName: {
        fontSize: 22,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: -0.4,
        textAlign: 'center',
    },
    cardClassLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: 'rgba(255, 255, 255, 0.6)',
        textAlign: 'center',
    },
    metricsRow: {
        flexDirection: 'row',
        gap: 8,
    },
    metricTile: {
        flex: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.09)',
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 6,
        alignItems: 'center',
    },
    metricLabel: {
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 0.8,
        color: 'rgba(255, 255, 255, 0.5)',
    },
    metricValue: {
        fontSize: 15,
        fontWeight: '800',
        color: '#FFFFFF',
        marginTop: 3,
        fontVariant: ['tabular-nums'],
    },
    tapCueText: {
        fontSize: 11.5,
        fontWeight: '600',
        color: 'rgba(255, 255, 255, 0.45)',
        textAlign: 'center',
    },

    // Back Face Subject Marks
    backEyebrow: {
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 1.1,
        color: 'rgba(255, 255, 255, 0.5)',
    },
    backTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: -0.3,
        marginTop: 2,
    },
    subjectsScroll: {
        flex: 1,
        marginVertical: 12,
    },
    subjectRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.055)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 8,
        gap: 10,
    },
    subjectName: {
        color: '#FFFFFF',
        fontSize: 13.5,
        fontWeight: '700',
    },
    subjectCode: {
        color: 'rgba(255, 255, 255, 0.45)',
        fontSize: 11,
        fontWeight: '500',
        marginTop: 1,
    },
    subjectMarks: {
        color: 'rgba(255, 255, 255, 0.9)',
        fontSize: 13.5,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
    },
    gradePill: {
        minWidth: 34,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        alignItems: 'center',
    },
    gradePillText: {
        fontSize: 12,
        fontWeight: '800',
    },
    closeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 18,
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 999,
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
    },
    closeBtnText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '700',
    },
});
