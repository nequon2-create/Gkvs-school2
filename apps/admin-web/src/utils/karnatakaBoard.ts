export type KarnatakaGrade = 'A+' | 'A' | 'B+' | 'B' | 'C';

export interface KarnatakaGradeInfo {
    grade: KarnatakaGrade;
    point: number;
    label: string;
    range: string;
    color: string;
    bg: string;
    text: string;
}

export const KARNATAKA_GRADE_KEY: KarnatakaGradeInfo[] = [
    { grade: 'A+', point: 10, label: 'Outstanding', range: '90% - 100%', color: '#16A34A', bg: '#DCFCE7', text: '#166534' },
    { grade: 'A', point: 9, label: 'Excellent', range: '70% - 89%', color: '#059669', bg: '#ECFDF5', text: '#065F46' },
    { grade: 'B+', point: 8, label: 'Very Good', range: '50% - 69%', color: '#0071E3', bg: '#EFF6FF', text: '#1D4ED8' },
    { grade: 'B', point: 7, label: 'Good', range: '30% - 49%', color: '#D97706', bg: '#FEF3C7', text: '#92400E' },
    { grade: 'C', point: 6, label: 'Needs Support', range: '29% or Less', color: '#DC2626', bg: '#FEE2E2', text: '#991B1B' },
];

export const KARNATAKA_PASS_MIN_PERCENT = 30;

function round1(value: number): number {
    return Math.round((value + Number.EPSILON) * 10) / 10;
}

function scaleSlot(score: CceSlotScore | undefined, targetWeight: number): { value: number; max: number; raw?: CceSlotScore } {
    if (!score || score.max <= 0) {
        return { value: 0, max: 0 };
    }
    const scaled = score.max === targetWeight ? score.obtained : round1((score.obtained / score.max) * targetWeight);
    return { value: scaled, max: targetWeight, raw: score };
}

export function getKarnatakaPercentage(marksObtained: number, maxMarks: number): number {
    if (!maxMarks || maxMarks <= 0) return 0;
    return Math.round((marksObtained / maxMarks) * 100);
}

export function getKarnatakaGradeInfo(marksObtained: number, maxMarks: number): KarnatakaGradeInfo {
    const pct = getKarnatakaPercentage(marksObtained, maxMarks);
    if (pct >= 90) return KARNATAKA_GRADE_KEY[0];
    if (pct >= 70) return KARNATAKA_GRADE_KEY[1];
    if (pct >= 50) return KARNATAKA_GRADE_KEY[2];
    if (pct >= 30) return KARNATAKA_GRADE_KEY[3];
    return KARNATAKA_GRADE_KEY[4];
}

export function getKarnatakaGradeInfoByPercent(percentage: number): KarnatakaGradeInfo {
    const pct = Math.round(percentage || 0);
    if (pct >= 90) return KARNATAKA_GRADE_KEY[0];
    if (pct >= 70) return KARNATAKA_GRADE_KEY[1];
    if (pct >= 50) return KARNATAKA_GRADE_KEY[2];
    if (pct >= 30) return KARNATAKA_GRADE_KEY[3];
    return KARNATAKA_GRADE_KEY[4];
}

export function formatKarnatakaExamLabel(name: string): string {
    if (!name) return '';
    return name.trim().toUpperCase();
}

export type CceSlot = 'FA1' | 'FA2' | 'SA1' | 'FA3' | 'FA4' | 'SA2';

export function normalizeExamSlot(examName?: string | null, examType?: string | null): CceSlot | null {
    const raw = `${examName || ''} ${examType || ''}`.trim().toUpperCase();
    if (!raw) return null;
    if (/\bF(A)?1\b/.test(raw)) return 'FA1';
    if (/\bF(A)?2\b/.test(raw)) return 'FA2';
    if (/\bS(A)?1\b/.test(raw)) return 'SA1';
    if (/\bF(A)?3\b/.test(raw)) return 'FA3';
    if (/\bF(A)?4\b/.test(raw)) return 'FA4';
    if (/\bS(A)?2\b/.test(raw)) return 'SA2';
    return null;
}

const EXAM_ORDER_MAP: Record<CceSlot, number> = {
    FA1: 1,
    FA2: 2,
    SA1: 3,
    FA3: 4,
    FA4: 5,
    SA2: 6,
};

export function getKarnatakaExamSortRank(examName?: string | null, examType?: string | null): number {
    const slot = normalizeExamSlot(examName, examType);
    return slot ? EXAM_ORDER_MAP[slot] : 7;
}

export function compareKarnatakaExams(
    a: {
        exam_name?: string | null;
        examName?: string | null;
        exam_type?: string | null;
        examType?: string | null;
        exam_date?: string | null;
        examDate?: string | null;
    },
    b: {
        exam_name?: string | null;
        examName?: string | null;
        exam_type?: string | null;
        examType?: string | null;
        exam_date?: string | null;
        examDate?: string | null;
    }
): number {
    const nameA = a.exam_name ?? a.examName ?? '';
    const typeA = a.exam_type ?? a.examType ?? null;
    const nameB = b.exam_name ?? b.examName ?? '';
    const typeB = b.exam_type ?? b.examType ?? null;

    const rankA = getKarnatakaExamSortRank(nameA, typeA);
    const rankB = getKarnatakaExamSortRank(nameB, typeB);
    if (rankA !== rankB) return rankA - rankB;

    const timeA = new Date(a.exam_date ?? a.examDate ?? 0).getTime() || 0;
    const timeB = new Date(b.exam_date ?? b.examDate ?? 0).getTime() || 0;
    if (timeA !== timeB) return timeA - timeB;
    return nameA.localeCompare(nameB);
}

export interface RawKarnatakaMarkInput {
    id: string;
    subject_id?: string | null;
    subject_name?: string | null;
    marks_obtained: number;
    max_marks: number;
    remarks?: string | null;
    exam_name?: string | null;
    exam_type?: string | null;
}

export interface CceSlotScore {
    obtained: number;
    max: number;
}

/**
 * Semester 1 (SA1 Marksheet): FA1 [15] + FA2 [15] + SA1 [20] = 50 + Sem 1 Grade
 * Generated ONLY for subjects that actually have SA1 marks entered.
 */
export interface KarnatakaSA1SubjectRow {
    subjectKey: string;
    subjectName: string;
    fa1?: CceSlotScore;
    fa2?: CceSlotScore;
    sa1: CceSlotScore;
    hasFAs: boolean;
    fa1Scaled: number; // out of 15 (0 if FA1 not entered)
    fa2Scaled: number; // out of 15 (0 if FA2 not entered)
    sa1Scaled: number; // out of 20 (or raw SA1 obtained when no FAs exist)
    sem1Total: number; // out of 50 (or active entered max)
    sem1Max: number;   // 50 when FA1+FA2+SA1 entered, or sum of active caps / SA1.max if standalone
    percentage: number;
    gradeInfo: KarnatakaGradeInfo;
    status: 'PASS' | 'NC';
}

export interface KarnatakaSA1MarksheetSummary {
    rows: KarnatakaSA1SubjectRow[];
    hasAnyTermFAs: boolean;
    fa1Total: number;
    fa1Max: number;
    fa2Total: number;
    fa2Max: number;
    sa1Total: number;
    sa1Max: number;
    grandTotal: number;
    grandMax: number;
    percentage: number;
    gradeInfo: KarnatakaGradeInfo;
    status: 'PASS' | 'NC';
    totalPoints: number;
    maxPoints: number;
    avgPoint: number;
}

/**
 * Semester 2 & Annual (SA2 Marksheet):
 *   Sem 1: FA1 [15] + FA2 [15] + SA1 [20] = 50 + Sem 1 Grade
 *   Sem 2: FA3 [15] + FA4 [15] + SA2 [20] = 50 + Sem 2 Grade
 *   Final: Annual Total = Sem 1 + Sem 2 (100) + Final Grade
 * Generated ONLY for subjects that actually have SA2 marks entered.
 */
export interface KarnatakaSA2SubjectRow {
    subjectKey: string;
    subjectName: string;
    fa1?: CceSlotScore;
    fa2?: CceSlotScore;
    sa1?: CceSlotScore;
    fa3?: CceSlotScore;
    fa4?: CceSlotScore;
    sa2: CceSlotScore;
    hasSem1: boolean;
    hasSem2FAs: boolean;
    // Sem 1 scaled (15 + 15 + 20 = 50)
    fa1Scaled: number;
    fa2Scaled: number;
    sa1Scaled: number;
    sem1Total: number;
    sem1Max: number;
    sem1Pct: number;
    sem1GradeInfo: KarnatakaGradeInfo | null;
    // Sem 2 scaled (15 + 15 + 20 = 50)
    fa3Scaled: number;
    fa4Scaled: number;
    sa2Scaled: number;
    sem2Total: number;
    sem2Max: number;
    sem2Pct: number;
    sem2GradeInfo: KarnatakaGradeInfo;
    // Final Annual (100)
    annualTotal: number;
    annualMax: number;
    percentage: number;
    gradeInfo: KarnatakaGradeInfo;
    status: 'PASS' | 'NC';
}

export interface KarnatakaSA2MarksheetSummary {
    rows: KarnatakaSA2SubjectRow[];
    hasAnySem1: boolean;
    hasAnySem2FAs: boolean;
    sem1GrandTotal: number;
    sem1GrandMax: number;
    sem2GrandTotal: number;
    sem2GrandMax: number;
    grandTotal: number;
    grandMax: number;
    percentage: number;
    gradeInfo: KarnatakaGradeInfo;
    status: 'PASS' | 'NC';
    totalPoints: number;
    maxPoints: number;
    avgPoint: number;
}

export function buildKarnatakaMarksheets(marks: RawKarnatakaMarkInput[]): {
    sa1Marksheet: KarnatakaSA1MarksheetSummary | null;
    sa2Marksheet: KarnatakaSA2MarksheetSummary | null;
} {
    const subjectMap = new Map<
        string,
        {
            name: string;
            slots: Partial<Record<CceSlot, CceSlotScore>>;
        }
    >();

    marks.forEach((m) => {
        const slot = normalizeExamSlot(m.exam_name, m.exam_type);
        if (!slot) return;

        const subjectName = (m.subject_name || 'Subject').trim();
        const subjectKey = m.subject_id || subjectName.toLowerCase();
        if (!subjectMap.has(subjectKey)) {
            subjectMap.set(subjectKey, { name: subjectName, slots: {} });
        }
        const entry = subjectMap.get(subjectKey)!;
        const maxVal = Number(m.max_marks) > 0 ? Number(m.max_marks) : 0;
        const obtVal = Math.max(0, Number(m.marks_obtained) || 0);
        entry.slots[slot] = { obtained: obtVal, max: maxVal };
    });

    const sortedSubjects = Array.from(subjectMap.entries()).sort((a, b) =>
        a[1].name.localeCompare(b[1].name)
    );

    // 1. STRICT: SA1 Marksheet (Semester 1) ONLY exists for subjects with entered SA1 marks
    const sa1Subjects = sortedSubjects.filter(([, item]) => Boolean(item.slots.SA1));

    let sa1Marksheet: KarnatakaSA1MarksheetSummary | null = null;
    if (sa1Subjects.length > 0) {
        const hasAnyTermFAs = sa1Subjects.some(([, item]) =>
            Boolean((item.slots.FA1 && item.slots.FA1.max > 0) || (item.slots.FA2 && item.slots.FA2.max > 0))
        );

        let fa1Total = 0;
        let fa1Max = 0;
        let fa2Total = 0;
        let fa2Max = 0;
        let sa1Total = 0;
        let sa1Max = 0;
        let grandTotal = 0;
        let grandMax = 0;
        let totalPoints = 0;

        const rows: KarnatakaSA1SubjectRow[] = sa1Subjects.map(([subjectKey, item]) => {
            const FA1 = item.slots.FA1;
            const FA2 = item.slots.FA2;
            const SA1 = item.slots.SA1!;

            const fa1Res = scaleSlot(FA1, 15);
            const fa2Res = scaleSlot(FA2, 15);
            const hasFAs = fa1Res.max > 0 || fa2Res.max > 0;

            let sa1Scaled = 0;
            let sa1Cap = 0;
            if (hasFAs) {
                const sa1Res = scaleSlot(SA1, 20);
                sa1Scaled = sa1Res.value;
                sa1Cap = sa1Res.max;
            } else {
                // Standalone SA1 when no Term 1 FAs were entered for this subject
                sa1Scaled = SA1.obtained;
                sa1Cap = SA1.max;
            }

            const sem1Total = round1(fa1Res.value + fa2Res.value + sa1Scaled);
            const sem1Max = fa1Res.max + fa2Res.max + sa1Cap;
            const percentage = sem1Max > 0 ? Math.round((sem1Total / sem1Max) * 100) : 0;
            const gradeInfo = getKarnatakaGradeInfoByPercent(percentage);
            const status: 'PASS' | 'NC' = percentage >= KARNATAKA_PASS_MIN_PERCENT ? 'PASS' : 'NC';

            fa1Total += fa1Res.value;
            fa1Max += fa1Res.max;
            fa2Total += fa2Res.value;
            fa2Max += fa2Res.max;
            sa1Total += sa1Scaled;
            sa1Max += sa1Cap;
            grandTotal += sem1Total;
            grandMax += sem1Max;
            totalPoints += gradeInfo.point;

            return {
                subjectKey,
                subjectName: item.name,
                fa1: FA1,
                fa2: FA2,
                sa1: SA1,
                hasFAs,
                fa1Scaled: fa1Res.value,
                fa2Scaled: fa2Res.value,
                sa1Scaled,
                sem1Total,
                sem1Max,
                percentage,
                gradeInfo,
                status,
            };
        });

        const overallPct = grandMax > 0 ? Math.round((grandTotal / grandMax) * 100) : 0;
        const overallGradeInfo = getKarnatakaGradeInfoByPercent(overallPct);
        const overallStatus: 'PASS' | 'NC' =
            overallPct >= KARNATAKA_PASS_MIN_PERCENT && rows.every((r) => r.status === 'PASS')
                ? 'PASS'
                : 'NC';

        sa1Marksheet = {
            rows,
            hasAnyTermFAs,
            fa1Total: round1(fa1Total),
            fa1Max,
            fa2Total: round1(fa2Total),
            fa2Max,
            sa1Total: round1(sa1Total),
            sa1Max,
            grandTotal: round1(grandTotal),
            grandMax,
            percentage: overallPct,
            gradeInfo: overallGradeInfo,
            status: overallStatus,
            totalPoints,
            maxPoints: rows.length * 10,
            avgPoint: rows.length > 0 ? round1(totalPoints / rows.length) : 0,
        };
    }

    // 2. STRICT: SA2 Marksheet (Semester 2 + Annual 100) ONLY exists for subjects with entered SA2 marks
    const sa2Subjects = sortedSubjects.filter(([, item]) => Boolean(item.slots.SA2));

    let sa2Marksheet: KarnatakaSA2MarksheetSummary | null = null;
    if (sa2Subjects.length > 0) {
        const hasAnySem1 = sa2Subjects.some(([, item]) =>
            Boolean(item.slots.FA1 || item.slots.FA2 || item.slots.SA1)
        );
        const hasAnySem2FAs = sa2Subjects.some(([, item]) =>
            Boolean((item.slots.FA3 && item.slots.FA3.max > 0) || (item.slots.FA4 && item.slots.FA4.max > 0))
        );

        let sem1GrandTotal = 0;
        let sem1GrandMax = 0;
        let sem2GrandTotal = 0;
        let sem2GrandMax = 0;
        let grandTotal = 0;
        let grandMax = 0;
        let totalPoints = 0;

        const rows: KarnatakaSA2SubjectRow[] = sa2Subjects.map(([subjectKey, item]) => {
            const { FA1, FA2, SA1, FA3, FA4 } = item.slots;
            const SA2 = item.slots.SA2!;

            // Semester 1 calculation (FA1 [15] + FA2 [15] + SA1 [20] = 50)
            const fa1Res = scaleSlot(FA1, 15);
            const fa2Res = scaleSlot(FA2, 15);
            const hasSem1FAs = fa1Res.max > 0 || fa2Res.max > 0;
            const sa1Res = SA1 ? (hasSem1FAs ? scaleSlot(SA1, 20) : { value: SA1.obtained, max: SA1.max }) : { value: 0, max: 0 };
            const hasSem1 = fa1Res.max > 0 || fa2Res.max > 0 || sa1Res.max > 0;
            const sem1Total = round1(fa1Res.value + fa2Res.value + sa1Res.value);
            const sem1Max = fa1Res.max + fa2Res.max + sa1Res.max;
            const sem1Pct = sem1Max > 0 ? Math.round((sem1Total / sem1Max) * 100) : 0;
            const sem1GradeInfo = hasSem1 ? getKarnatakaGradeInfoByPercent(sem1Pct) : null;

            // Semester 2 calculation (FA3 [15] + FA4 [15] + SA2 [20] = 50)
            const fa3Res = scaleSlot(FA3, 15);
            const fa4Res = scaleSlot(FA4, 15);
            const hasSem2FAs = fa3Res.max > 0 || fa4Res.max > 0;
            const sa2Res = hasSem2FAs ? scaleSlot(SA2, 20) : { value: SA2.obtained, max: SA2.max };
            const sem2Total = round1(fa3Res.value + fa4Res.value + sa2Res.value);
            const sem2Max = fa3Res.max + fa4Res.max + sa2Res.max;
            const sem2Pct = sem2Max > 0 ? Math.round((sem2Total / sem2Max) * 100) : 0;
            const sem2GradeInfo = getKarnatakaGradeInfoByPercent(sem2Pct);

            // Annual Total = Sem 1 + Sem 2 (out of 100 when both semesters full)
            const annualTotal = round1(sem1Total + sem2Total);
            const annualMax = sem1Max + sem2Max;
            const percentage = annualMax > 0 ? Math.round((annualTotal / annualMax) * 100) : 0;
            const gradeInfo = getKarnatakaGradeInfoByPercent(percentage);
            const status: 'PASS' | 'NC' = percentage >= KARNATAKA_PASS_MIN_PERCENT ? 'PASS' : 'NC';

            sem1GrandTotal += sem1Total;
            sem1GrandMax += sem1Max;
            sem2GrandTotal += sem2Total;
            sem2GrandMax += sem2Max;
            grandTotal += annualTotal;
            grandMax += annualMax;
            totalPoints += gradeInfo.point;

            return {
                subjectKey,
                subjectName: item.name,
                fa1: FA1,
                fa2: FA2,
                sa1: SA1,
                fa3: FA3,
                fa4: FA4,
                sa2: SA2,
                hasSem1,
                hasSem2FAs,
                fa1Scaled: fa1Res.value,
                fa2Scaled: fa2Res.value,
                sa1Scaled: sa1Res.value,
                sem1Total,
                sem1Max,
                sem1Pct,
                sem1GradeInfo,
                fa3Scaled: fa3Res.value,
                fa4Scaled: fa4Res.value,
                sa2Scaled: sa2Res.value,
                sem2Total,
                sem2Max,
                sem2Pct,
                sem2GradeInfo,
                annualTotal,
                annualMax,
                percentage,
                gradeInfo,
                status,
            };
        });

        const overallPct = grandMax > 0 ? Math.round((grandTotal / grandMax) * 100) : 0;
        const overallGradeInfo = getKarnatakaGradeInfoByPercent(overallPct);
        const overallStatus: 'PASS' | 'NC' =
            overallPct >= KARNATAKA_PASS_MIN_PERCENT && rows.every((r) => r.status === 'PASS')
                ? 'PASS'
                : 'NC';

        sa2Marksheet = {
            rows,
            hasAnySem1,
            hasAnySem2FAs,
            sem1GrandTotal: round1(sem1GrandTotal),
            sem1GrandMax,
            sem2GrandTotal: round1(sem2GrandTotal),
            sem2GrandMax,
            grandTotal: round1(grandTotal),
            grandMax,
            percentage: overallPct,
            gradeInfo: overallGradeInfo,
            status: overallStatus,
            totalPoints,
            maxPoints: rows.length * 10,
            avgPoint: rows.length > 0 ? round1(totalPoints / rows.length) : 0,
        };
    }

    return { sa1Marksheet, sa2Marksheet };
}
