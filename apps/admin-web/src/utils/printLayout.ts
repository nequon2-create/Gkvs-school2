import { printWithDocumentTitle } from './printDocumentTitle';

export type PrintTemplateId = 'full' | 'left' | 'right' | 'cut';
export type PrintDocumentKind = 'marks_card' | 'report_card' | 'receipt' | 'certificate';
export type PrintOrientation = 'portrait' | 'landscape';

export interface PrintTemplateMeta {
    id: PrintTemplateId;
    name: string;
    sub: string;
    explain: string;
    orient: PrintOrientation;
    top: number;
    left: number;
    width: number;
    previewHeight: number;
    size: number;
}

export interface PrintLayoutSettings {
    templateId: PrintTemplateId;
    size: number;
    top: number;
    left: number;
}

export const PRINT_TEMPLATES: readonly PrintTemplateMeta[] = [
    {
        id: 'full',
        name: '1. Full A4 Page',
        sub: 'Full Portrait',
        explain: 'Fills one full Portrait A4 sheet cleanly.',
        orient: 'portrait',
        top: 8,
        left: 8,
        width: 194,
        previewHeight: 250,
        size: 100,
    },
    {
        id: 'left',
        name: '2. Half A4 (Left)',
        sub: 'Left Half',
        explain: 'Prints only on Left half of Landscape A4.',
        orient: 'landscape',
        top: 8,
        left: 8,
        width: 154,
        previewHeight: 175,
        size: 85,
    },
    {
        id: 'right',
        name: '3. Half A4 (Right)',
        sub: 'Right Half',
        explain: 'Prints only on Right half (reuse half-used A4).',
        orient: 'landscape',
        top: 8,
        left: 156,
        width: 154,
        previewHeight: 175,
        size: 85,
    },
    {
        id: 'cut',
        name: '4. Cut Piece Paper',
        sub: 'Cut Corner Piece',
        explain: 'Prints inside 1 cut A4 piece placed in tray corner.',
        orient: 'portrait',
        top: 6,
        left: 6,
        width: 170,
        previewHeight: 175,
        size: 62,
    },
] as const;

const DYNAMIC_PRINT_STYLE_ID = 'gkvs-dynamic-print-style';
const STORAGE_PREFIX = 'gkvs_print_settings_v1_';

export function getPrintTemplate(templateId: PrintTemplateId): PrintTemplateMeta {
    return PRINT_TEMPLATES.find((t) => t.id === templateId) || PRINT_TEMPLATES[0];
}

export function getDefaultSettingsForTemplate(templateId: PrintTemplateId): PrintLayoutSettings {
    const tpl = getPrintTemplate(templateId);
    return {
        templateId: tpl.id,
        size: tpl.size,
        top: tpl.top,
        left: tpl.left,
    };
}

export function getDefaultPrintSettingsForKind(docKind: PrintDocumentKind): PrintLayoutSettings {
    const defaultTpl: PrintTemplateId = docKind === 'receipt' ? 'left' : 'full';
    return getDefaultSettingsForTemplate(defaultTpl);
}

export function loadSavedPrintSettings(docKind: PrintDocumentKind): PrintLayoutSettings {
    const fallback = getDefaultPrintSettingsForKind(docKind);
    if (typeof window === 'undefined') return fallback;
    try {
        const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${docKind}`);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return fallback;
        const tpl = PRINT_TEMPLATES.find((t) => t.id === parsed.templateId);
        if (!tpl) return fallback;
        return {
            templateId: tpl.id,
            size: clampNumber(Number(parsed.size), 50, 110, tpl.size),
            top: clampNumber(Number(parsed.top), 0, 150, tpl.top),
            left: clampNumber(Number(parsed.left), 0, 160, tpl.left),
        };
    } catch {
        return fallback;
    }
}

export function savePrintSettings(docKind: PrintDocumentKind, settings: PrintLayoutSettings): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(`${STORAGE_PREFIX}${docKind}`, JSON.stringify(settings));
    } catch {
        // Ignore storage quota errors
    }
}

function clampNumber(val: number, min: number, max: number, fallback: number): number {
    if (!Number.isFinite(val)) return fallback;
    return Math.min(Math.max(val, min), max);
}

export function buildDynamicPrintCss(docKind: PrintDocumentKind, settings: PrintLayoutSettings): string {
    const tpl = getPrintTemplate(settings.templateId);
    const visualWidthMm = tpl.width * (settings.size / 100);
    const top = clampNumber(settings.top, 0, 150, tpl.top);
    const left = clampNumber(settings.left, 0, 160, tpl.left);

    if (docKind === 'marks_card') {
        const zoom = Number((visualWidthMm / 194).toFixed(4));
        return `
            @page { size: A4 ${tpl.orient} !important; margin: 0 !important; }
            @media print {
                .gkvs-print-options-overlay { display: none !important; }
                #marks-card-overlay {
                    padding: ${top}mm 0 0 ${left}mm !important;
                    margin: 0 !important;
                    box-sizing: border-box !important;
                    background: #ffffff !important;
                }
                #marks-card-overlay .marks-card-container {
                    width: 194mm !important;
                    max-width: none !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    zoom: ${zoom} !important;
                    box-shadow: none !important;
                    border: none !important;
                }
            }
        `;
    }

    if (docKind === 'report_card') {
        const zoom = Number((visualWidthMm / 210).toFixed(4));
        return `
            @page { size: A4 ${tpl.orient} !important; margin: 0 !important; }
            @media print {
                .gkvs-print-options-overlay { display: none !important; }
                .report-card-container {
                    position: absolute !important;
                    top: 0 !important;
                    left: 0 !important;
                    width: 100% !important;
                    padding: ${top}mm 0 0 ${left}mm !important;
                    margin: 0 !important;
                    background: #ffffff !important;
                    box-sizing: border-box !important;
                }
                .report-card {
                    position: static !important;
                    width: 210mm !important;
                    min-height: auto !important;
                    margin: 0 !important;
                    padding: 8mm !important;
                    zoom: ${zoom} !important;
                    box-shadow: none !important;
                    border: none !important;
                }
            }
        `;
    }

    if (docKind === 'receipt') {
        const zoom = Number((visualWidthMm / 136).toFixed(4));
        return `
            @page { size: A4 ${tpl.orient} !important; margin: 0 !important; }
            @page gkvs-receipt-landscape { size: A4 ${tpl.orient} !important; margin: 0 !important; }
            @media print {
                .gkvs-print-options-overlay { display: none !important; }
                .gkvs-print-portal-root {
                    width: 100% !important;
                    height: auto !important;
                    padding: ${top}mm 0 0 ${left}mm !important;
                    margin: 0 !important;
                    overflow: visible !important;
                    box-sizing: border-box !important;
                }
                .gkvs-print-half-a4-canvas {
                    width: auto !important;
                    height: auto !important;
                    display: block !important;
                    margin: 0 !important;
                    padding: 0 !important;
                }
                .ors-sheet--print {
                    width: 136mm !important;
                    max-width: 136mm !important;
                    zoom: ${zoom} !important;
                    margin: 0 !important;
                }
            }
        `;
    }

    const zoom = Number((visualWidthMm / 280).toFixed(4));
    return `
        @page { size: A4 ${tpl.orient} !important; margin: 0 !important; }
        @media print {
            .gkvs-print-options-overlay { display: none !important; }
            .awards-cert-page {
                padding: ${top}mm 0 0 ${left}mm !important;
                margin: 0 !important;
                box-sizing: border-box !important;
            }
            .award-sheet {
                width: 280mm !important;
                max-width: none !important;
                height: auto !important;
                min-height: auto !important;
                margin: 0 !important;
                zoom: ${zoom} !important;
            }
        }
    `;
}

export function injectDynamicPrintStyle(css: string): void {
    if (typeof document === 'undefined') return;
    let styleEl = document.getElementById(DYNAMIC_PRINT_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = DYNAMIC_PRINT_STYLE_ID;
        document.head.appendChild(styleEl);
    } else {
        document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;
}

export function removeDynamicPrintStyle(): void {
    if (typeof document === 'undefined') return;
    const styleEl = document.getElementById(DYNAMIC_PRINT_STYLE_ID);
    if (styleEl) {
        styleEl.remove();
    }
}

export function executePrintWithLayout(params: {
    docKind: PrintDocumentKind;
    title: string;
    settings: PrintLayoutSettings;
    delayMs?: number;
    beforePrint?: () => void;
    afterPrint?: () => void;
}): void {
    const { docKind, title, settings, delayMs = 60, beforePrint, afterPrint } = params;
    savePrintSettings(docKind, settings);
    const css = buildDynamicPrintCss(docKind, settings);

    const run = () => {
        injectDynamicPrintStyle(css);
        printWithDocumentTitle(
            title,
            beforePrint,
            () => {
                removeDynamicPrintStyle();
                afterPrint?.();
            }
        );
    };

    if (delayMs > 0) {
        window.setTimeout(run, delayMs);
    } else {
        run();
    }
}
