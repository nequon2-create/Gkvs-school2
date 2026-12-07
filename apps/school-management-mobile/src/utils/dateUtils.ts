export interface WeeklyAttendanceItem {
    day: string;
    date: string;
    status: 'Present' | 'Absent' | 'Unmarked';
}

const WEEK_DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/**
 * Formats a Date in the device's local timezone as YYYY-MM-DD (avoiding UTC shifts from toISOString).
 */
export function formatLocalDate(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Returns local Mon–Sun dates for the current calendar week.
 */
export function getCurrentWeekDays(referenceDate: Date = new Date()): { day: string; date: string }[] {
    const base = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
    const dayOfWeek = base.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    base.setDate(base.getDate() + diffToMonday);

    return WEEK_DAY_LABELS.map((label, idx) => {
        const d = new Date(base);
        d.setDate(base.getDate() + idx);
        return { day: label, date: formatLocalDate(d) };
    });
}

/**
 * Maps student_attendance rows onto the current Mon–Sun week days.
 */
export function buildWeeklyAttendance(
    weekDays: { day: string; date: string }[],
    records: { date?: string | null; is_present?: boolean | null }[] = []
): WeeklyAttendanceItem[] {
    const map: Record<string, 'Present' | 'Absent'> = {};
    records.forEach((rec) => {
        if (!rec.date) return;
        const normalizedDate = String(rec.date).slice(0, 10);
        if (rec.is_present === true) {
            map[normalizedDate] = 'Present';
        } else if (rec.is_present === false) {
            map[normalizedDate] = 'Absent';
        }
    });

    return weekDays.map(({ day, date }) => ({
        day,
        date,
        status: map[date] ?? 'Unmarked',
    }));
}
