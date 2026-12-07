import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import {
    PRINT_TEMPLATES,
    getDefaultSettingsForTemplate,
    getPrintTemplate,
    loadSavedPrintSettings,
    savePrintSettings,
    type PrintDocumentKind,
    type PrintLayoutSettings,
    type PrintTemplateId,
} from '../../utils/printLayout';

interface PrintOptionsModalProps {
    isOpen: boolean;
    docKind: PrintDocumentKind;
    documentLabel?: string;
    onClose: () => void;
    onPrint: (settings: PrintLayoutSettings) => void;
}

function TemplateMiniIcon({ id }: { id: PrintTemplateId }) {
    if (id === 'full') {
        return (
            <div style={{ width: 28, height: 38, border: '1.5px solid #94A3B8', borderRadius: 4, background: '#fff', padding: 2, display: 'flex' }}>
                <div style={{ width: '100%', height: '100%', background: '#0071E3', borderRadius: 2 }} />
            </div>
        );
    }
    if (id === 'left') {
        return (
            <div style={{ width: 38, height: 28, border: '1.5px solid #94A3B8', borderRadius: 4, background: '#fff', padding: 2, display: 'flex', gap: 2 }}>
                <div style={{ width: '50%', height: '100%', background: '#0071E3', borderRadius: 2 }} />
                <div style={{ width: '50%', height: '100%', border: '1px dashed #CBD5E1', borderRadius: 2 }} />
            </div>
        );
    }
    if (id === 'right') {
        return (
            <div style={{ width: 38, height: 28, border: '1.5px solid #94A3B8', borderRadius: 4, background: '#fff', padding: 2, display: 'flex', gap: 2 }}>
                <div style={{ width: '50%', height: '100%', border: '1px dashed #CBD5E1', borderRadius: 2 }} />
                <div style={{ width: '50%', height: '100%', background: '#0071E3', borderRadius: 2 }} />
            </div>
        );
    }
    return (
        <div style={{ width: 28, height: 38, border: '1.5px solid #94A3B8', borderRadius: 4, background: '#fff', padding: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <div style={{ display: 'flex', height: '50%', gap: 1 }}>
                <div style={{ width: '50%', height: '100%', background: '#0071E3', borderRadius: 1 }} />
                <div style={{ width: '50%', height: '100%', border: '1px dashed #CBD5E1', borderRadius: 1 }} />
            </div>
            <div style={{ height: '50%', borderTop: '1px dashed #CBD5E1' }} />
        </div>
    );
}

export function PrintOptionsModal({
    isOpen,
    docKind,
    documentLabel = 'Document',
    onClose,
    onPrint,
}: PrintOptionsModalProps) {
    const [settings, setSettings] = useState<PrintLayoutSettings>(() => loadSavedPrintSettings(docKind));

    useEffect(() => {
        if (isOpen) {
            setSettings(loadSavedPrintSettings(docKind));
        }
    }, [isOpen, docKind]);

    if (!isOpen) return null;

    const activeTpl = getPrintTemplate(settings.templateId);
    const pageW = activeTpl.orient === 'landscape' ? 297 : 210;
    const pageH = activeTpl.orient === 'landscape' ? 210 : 297;
    const scalePx = 0.38;

    const slotWidthPx = activeTpl.width * scalePx * (settings.size / 100);
    const slotHeightPx = activeTpl.previewHeight * scalePx * (settings.size / 100);

    const handleSelectTemplate = (id: PrintTemplateId) => {
        const next = getDefaultSettingsForTemplate(id);
        setSettings(next);
        savePrintSettings(docKind, next);
    };

    const handleReset = () => {
        const next = getDefaultSettingsForTemplate(settings.templateId);
        setSettings(next);
        savePrintSettings(docKind, next);
    };

    const handleSliderChange = (key: 'size' | 'top' | 'left', value: number) => {
        setSettings((prev) => {
            const next = { ...prev, [key]: value };
            savePrintSettings(docKind, next);
            return next;
        });
    };

    return (
        <div
            className="no-print gkvs-print-options-overlay"
            onClick={onClose}
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.56)',
                backdropFilter: 'blur(6px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 12000,
                padding: '16px',
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    background: '#FFFFFF',
                    borderRadius: '20px',
                    width: '100%',
                    maxWidth: '580px',
                    padding: '22px',
                    boxShadow: '0 24px 60px rgba(0, 0, 0, 0.28)',
                    border: '1px solid #E5E7EB',
                    color: '#1D1D1F',
                }}
            >
                {/* Modal Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1D1D1F' }}>
                            A4 Print Options
                        </h3>
                        <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#6E6E73' }}>
                            Choose paper layout and adjust Size, Top, and Left space for {documentLabel}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close print options"
                        style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            border: '1px solid #E5E7EB',
                            background: '#F8FAFC',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: '#4B5563',
                        }}
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* 4 Simple Templates */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginBottom: '14px' }}>
                    {PRINT_TEMPLATES.map((tpl) => {
                        const selected = tpl.id === settings.templateId;
                        return (
                            <button
                                key={tpl.id}
                                type="button"
                                onClick={() => handleSelectTemplate(tpl.id)}
                                style={{
                                    padding: '10px 8px',
                                    borderRadius: '14px',
                                    border: selected ? '2px solid #0071E3' : '1px solid #E5E7EB',
                                    background: selected ? '#EFF6FF' : '#FAFAFA',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: '7px',
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                }}
                            >
                                <div style={{ height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <TemplateMiniIcon id={tpl.id} />
                                </div>
                                <div>
                                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#1D1D1F', lineHeight: 1.2 }}>
                                        {tpl.name}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#6E6E73', marginTop: '2px' }}>
                                        {tpl.sub}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* Live A4 Position Preview */}
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '16px',
                        padding: '12px 14px',
                        borderRadius: '14px',
                        background: '#F8FAFC',
                        border: '1px solid #E5E7EB',
                        marginBottom: '14px',
                    }}
                >
                    <div style={{ flexShrink: 0 }}>
                        <div
                            style={{
                                position: 'relative',
                                width: `${pageW * scalePx}px`,
                                height: `${pageH * scalePx}px`,
                                background: '#FFFFFF',
                                border: '1px solid #CBD5E1',
                                boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
                                overflow: 'hidden',
                            }}
                        >
                            {(activeTpl.id === 'left' || activeTpl.id === 'right') && (
                                <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', borderLeft: '1px dashed #EF4444', pointerEvents: 'none' }} />
                            )}
                            {activeTpl.id === 'cut' && (
                                <div style={{ position: 'absolute', top: 0, left: 0, width: '50%', height: '50%', borderRight: '1px dashed #EF4444', borderBottom: '1px dashed #EF4444', pointerEvents: 'none' }} />
                            )}

                            <div
                                style={{
                                    position: 'absolute',
                                    top: `${settings.top * scalePx}px`,
                                    left: `${settings.left * scalePx}px`,
                                    width: `${slotWidthPx}px`,
                                    height: `${slotHeightPx}px`,
                                    background: '#EFF6FF',
                                    border: '2px solid #0071E3',
                                    borderRadius: '3px',
                                    overflow: 'hidden',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'space-between',
                                    padding: '4px',
                                    boxSizing: 'border-box',
                                }}
                            >
                                <div style={{ fontSize: '7px', fontWeight: 700, textAlign: 'center', borderBottom: '1px solid #93C5FD', paddingBottom: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#1E293B' }}>
                                    {documentLabel.toUpperCase()}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', opacity: 0.85 }}>
                                    <div style={{ height: '4px', background: '#CBD5E1', borderRadius: '2px', width: '75%' }} />
                                    <div style={{ height: '4px', background: '#CBD5E1', borderRadius: '2px', width: '100%' }} />
                                    <div style={{ height: '4px', background: '#93C5FD', borderRadius: '2px', width: '85%' }} />
                                </div>
                                <div style={{ fontSize: '6px', fontWeight: 700, textAlign: 'right', color: '#0071E3' }}>
                                    AUTO FIT
                                </div>
                            </div>
                        </div>
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: '#1D1D1F', marginBottom: '4px' }}>
                            {activeTpl.name}
                        </div>
                        <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#64748B', lineHeight: 1.4 }}>
                            {activeTpl.explain}
                        </p>
                        <div style={{ display: 'inline-block', padding: '4px 8px', borderRadius: '6px', background: '#E2E8F0', fontFamily: 'monospace', fontSize: '11px', fontWeight: 600, color: '#1E293B' }}>
                            {activeTpl.orient.toUpperCase()} • Size {settings.size}% • Top {settings.top}mm • Left {settings.left}mm
                        </div>
                    </div>
                </div>

                {/* Downside: Size, Top, Left Sliders */}
                <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: '12px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', marginBottom: '14px' }}>
                        <div style={{ background: '#F8FAFC', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '8px 10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                                <span>Size</span>
                                <span style={{ color: '#0071E3', fontFamily: 'monospace' }}>{settings.size}%</span>
                            </div>
                            <input
                                type="range"
                                min={50}
                                max={110}
                                value={settings.size}
                                onChange={(e) => handleSliderChange('size', Number(e.target.value))}
                                style={{ width: '100%', accentColor: '#0071E3' }}
                            />
                        </div>

                        <div style={{ background: '#F8FAFC', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '8px 10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                                <span>Top</span>
                                <span style={{ color: '#0071E3', fontFamily: 'monospace' }}>{settings.top} mm</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={150}
                                value={settings.top}
                                onChange={(e) => handleSliderChange('top', Number(e.target.value))}
                                style={{ width: '100%', accentColor: '#0071E3' }}
                            />
                        </div>

                        <div style={{ background: '#F8FAFC', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '8px 10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                                <span>Left</span>
                                <span style={{ color: '#0071E3', fontFamily: 'monospace' }}>{settings.left} mm</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={160}
                                value={settings.left}
                                onChange={(e) => handleSliderChange('left', Number(e.target.value))}
                                style={{ width: '100%', accentColor: '#0071E3' }}
                            />
                        </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <button
                            type="button"
                            onClick={handleReset}
                            style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#0071E3',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                padding: 0,
                            }}
                        >
                            Reset Size/Position
                        </button>

                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                                type="button"
                                onClick={onClose}
                                style={{
                                    padding: '9px 16px',
                                    borderRadius: '10px',
                                    border: '1px solid #D1D5DB',
                                    background: '#F9FAFB',
                                    color: '#374151',
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => onPrint(settings)}
                                style={{
                                    padding: '9px 18px',
                                    borderRadius: '10px',
                                    border: 'none',
                                    background: '#0071E3',
                                    color: '#FFFFFF',
                                    fontSize: '13px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                }}
                            >
                                <Printer size={15} /> Print Now
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
