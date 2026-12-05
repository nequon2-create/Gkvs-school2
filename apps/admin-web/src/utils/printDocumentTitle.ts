/**
 * Utilities for setting meaningful, student-specific `document.title` values during
 * `window.print()`, which Chromium / Edge / Safari use as the default "Save as PDF" filename.
 */

export function sanitizePrintFilename(value: string): string {
    return value
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/g, '');
}

/**
 * Strips trailing "S/o ..." or "D/o ..." relation suffixes when building concise filenames
 * while preserving the student's full name first for clean folder sorting.
 */
export function buildStudentDocumentTitle(
    docLabel: string,
    studentName?: string | null,
    extra?: string | null
): string {
    const cleanStudent = sanitizePrintFilename(studentName || '')
        .replace(/\s+(S\/o|D\/o)\s+.*$/i, '')
        .trim();

    const parts = [cleanStudent, docLabel, extra]
        .map(part => sanitizePrintFilename(part || ''))
        .filter(Boolean);

    return parts.join(' - ') || 'GKVS School Document';
}

/**
 * Temporarily applies `title` to `document.title` right before `window.print()`,
 * restoring the original title when `afterprint` fires.
 */
export function printWithDocumentTitle(
    title: string,
    beforePrint?: () => void,
    afterPrint?: () => void
): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const originalTitle = document.title;
    const sanitized = sanitizePrintFilename(title);
    if (sanitized) {
        document.title = sanitized;
    }

    let restored = false;
    const cleanup = () => {
        if (restored) return;
        restored = true;
        document.title = originalTitle;
        afterPrint?.();
        window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    beforePrint?.();
    window.print();
}
