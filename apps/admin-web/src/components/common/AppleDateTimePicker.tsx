import './AppleDateTimePicker.css';

interface AppleDateTimePickerProps {
    dateValue: string; // YYYY-MM-DD
    timeValue: string; // HH:mm (24-hour format)
    onDateChange: (dateStr: string) => void;
    onTimeChange: (timeStr: string) => void;
    label?: string;
    required?: boolean;
    disabled?: boolean;
}

const MONTHS = [
    { index: 0, short: 'Jan', full: 'January' },
    { index: 1, short: 'Feb', full: 'February' },
    { index: 2, short: 'Mar', full: 'March' },
    { index: 3, short: 'Apr', full: 'April' },
    { index: 4, short: 'May', full: 'May' },
    { index: 5, short: 'Jun', full: 'June' },
    { index: 6, short: 'Jul', full: 'July' },
    { index: 7, short: 'Aug', full: 'August' },
    { index: 8, short: 'Sep', full: 'September' },
    { index: 9, short: 'Oct', full: 'October' },
    { index: 10, short: 'Nov', full: 'November' },
    { index: 11, short: 'Dec', full: 'December' }
];

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS_12 = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
const PERIODS = ['AM', 'PM'];

const parseDateParts = (isoDate: string) => {
    const today = new Date();
    if (!isoDate) {
        return { day: today.getDate(), month: today.getMonth(), year: today.getFullYear() };
    }
    const parts = isoDate.split('T')[0].split('-');
    if (parts.length === 3) {
        return {
            year: parseInt(parts[0], 10) || today.getFullYear(),
            month: Math.max(0, Math.min(11, (parseInt(parts[1], 10) || 1) - 1)),
            day: parseInt(parts[2], 10) || 1
        };
    }
    return { day: today.getDate(), month: today.getMonth(), year: today.getFullYear() };
};

const parseTimeParts = (timeStr: string) => {
    if (!timeStr) return { hour12: '09', minute: '30', period: 'AM' };
    const parts = timeStr.split(':');
    const h24 = parseInt(parts[0], 10);
    const rawH = Number.isNaN(h24) ? 9 : h24;
    const rawM = parseInt(parts[1], 10);
    const m = Number.isNaN(rawM) ? 30 : rawM;
    const period = rawH >= 12 ? 'PM' : 'AM';
    let h12 = rawH % 12;
    if (h12 === 0) h12 = 12;
    const snapM = (Math.round(m / 5) * 5) % 60;
    return {
        hour12: String(h12).padStart(2, '0'),
        minute: String(snapM).padStart(2, '0'),
        period
    };
};

export function AppleDateTimePicker({
    dateValue,
    timeValue,
    onDateChange,
    onTimeChange,
    label,
    required = false,
    disabled = false,
}: AppleDateTimePickerProps) {
    const { day: selDay, month: selMonth, year: selYear } = parseDateParts(dateValue);
    const { hour12: selHour, minute: selMinute, period: selPeriod } = parseTimeParts(timeValue);

    const baseYear = new Date().getFullYear();
    const yearOptions = Array.from(
        new Set([baseYear - 1, baseYear, baseYear + 1, baseYear + 2, selYear])
    ).sort((a, b) => a - b);

    const getDaysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
    const daysInMonth = getDaysInMonth(selYear, selMonth);
    const clampedDay = Math.min(selDay, daysInMonth);
    const dayOptions = Array.from({ length: daysInMonth }, (_, i) => i + 1);

    const currentDateObj = new Date(selYear, selMonth, clampedDay);
    const dayIdx = currentDateObj.getDay();
    const dayName = DAYS_OF_WEEK[dayIdx];
    const isSunday = dayIdx === 0;

    const emitDate = (nextDay: number, nextMonth: number, nextYear: number) => {
        const maxD = getDaysInMonth(nextYear, nextMonth);
        const validDay = Math.min(nextDay, maxD);
        const mm = String(nextMonth + 1).padStart(2, '0');
        const dd = String(validDay).padStart(2, '0');
        onDateChange(`${nextYear}-${mm}-${dd}`);
    };

    const emitTime = (nextHour12: string, nextMin: string, nextPeriod: string) => {
        let h24 = parseInt(nextHour12, 10);
        if (nextPeriod === 'PM' && h24 !== 12) h24 += 12;
        if (nextPeriod === 'AM' && h24 === 12) h24 = 0;
        onTimeChange(`${String(h24).padStart(2, '0')}:${nextMin}`);
    };

    return (
        <div className="apple-dt-container">
            {label && (
                <label className="apple-dt-label">
                    {label} {required && <span className="apple-dt-req">*</span>}
                </label>
            )}

            {/* Exact order: Day Name -> Date -> Month -> Year -> Time */}
            <div className="apple-dt-inline-grid">
                {/* 1. Auto Default Day Name */}
                <div className="apple-dt-field">
                    <span className="apple-dt-col-lbl">Day Name</span>
                    <div
                        className={`apple-dt-day-pill ${isSunday ? 'sunday' : ''}`}
                        title="Automatically calculated from Date, Month & Year"
                    >
                        {isSunday && <span className="apple-dt-sunday-dot" aria-hidden="true" />}
                        <span>{dayName}</span>
                    </div>
                </div>

                {/* 2. Separate Date Select */}
                <div className="apple-dt-field">
                    <label className="apple-dt-col-lbl">Date</label>
                    <select
                        className="apple-dt-select"
                        value={clampedDay}
                        disabled={disabled}
                        onChange={(e) => emitDate(Number(e.target.value), selMonth, selYear)}
                        aria-label="Exam Date"
                    >
                        {dayOptions.map((d) => {
                            const wd = DAYS_SHORT[new Date(selYear, selMonth, d).getDay()];
                            return (
                                <option key={d} value={d}>
                                    {String(d).padStart(2, '0')} ({wd})
                                </option>
                            );
                        })}
                    </select>
                </div>

                {/* 3. Separate Month Select */}
                <div className="apple-dt-field">
                    <label className="apple-dt-col-lbl">Month</label>
                    <select
                        className="apple-dt-select"
                        value={selMonth}
                        disabled={disabled}
                        onChange={(e) => emitDate(clampedDay, Number(e.target.value), selYear)}
                        aria-label="Exam Month"
                    >
                        {MONTHS.map((m) => (
                            <option key={m.index} value={m.index}>
                                {m.short} ({String(m.index + 1).padStart(2, '0')})
                            </option>
                        ))}
                    </select>
                </div>

                {/* 4. Separate Year Select */}
                <div className="apple-dt-field">
                    <label className="apple-dt-col-lbl">Year</label>
                    <select
                        className="apple-dt-select"
                        value={selYear}
                        disabled={disabled}
                        onChange={(e) => emitDate(clampedDay, selMonth, Number(e.target.value))}
                        aria-label="Exam Year"
                    >
                        {yearOptions.map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </select>
                </div>

                {/* 5. Separate Time Selectors */}
                <div className="apple-dt-field apple-dt-time-field">
                    <span className="apple-dt-col-lbl">Time</span>
                    <div className="apple-dt-time-group">
                        <select
                            className="apple-dt-select time-part"
                            value={selHour}
                            disabled={disabled}
                            onChange={(e) => emitTime(e.target.value, selMinute, selPeriod)}
                            aria-label="Exam Hour"
                        >
                            {HOURS_12.map((h) => (
                                <option key={h} value={h}>{h}</option>
                            ))}
                        </select>
                        <span className="apple-dt-colon">:</span>
                        <select
                            className="apple-dt-select time-part"
                            value={selMinute}
                            disabled={disabled}
                            onChange={(e) => emitTime(selHour, e.target.value, selPeriod)}
                            aria-label="Exam Minute"
                        >
                            {MINUTES.map((min) => (
                                <option key={min} value={min}>{min}</option>
                            ))}
                        </select>
                        <select
                            className="apple-dt-select period-part"
                            value={selPeriod}
                            disabled={disabled}
                            onChange={(e) => emitTime(selHour, selMinute, e.target.value)}
                            aria-label="AM or PM"
                        >
                            {PERIODS.map((p) => (
                                <option key={p} value={p}>{p}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {isSunday && (
                <div className="apple-dt-sunday-hint" role="note">
                    Note: Selected date falls on a Sunday.
                </div>
            )}
        </div>
    );
}
