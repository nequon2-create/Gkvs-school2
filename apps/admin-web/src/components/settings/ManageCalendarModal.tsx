import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Save, X } from 'lucide-react';

interface ManageCalendarModalProps {
    onClose: () => void;
    onSuccess: () => void;
}

export function ManageCalendarModal({ onClose, onSuccess }: ManageCalendarModalProps) {
    const [calendarEmbedUrl, setCalendarEmbedUrl] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetchCalendarSettings();
    }, []);

    const fetchCalendarSettings = async () => {
        try {
            const { data, error } = await supabase
                .from('school_settings')
                .select('calendar_embed_url')
                .limit(1)
                .maybeSingle();

            if (error && error.code !== 'PGRST116') {
                throw error;
            }

            if (data?.calendar_embed_url) {
                setCalendarEmbedUrl(data.calendar_embed_url);
            }
        } catch (err: any) {
            console.error('Error fetching calendar settings:', err);
            setError('Failed to load calendar settings.');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSaving(true);

        try {
            const { data: existing, error: checkError } = await supabase
                .from('school_settings')
                .select('id')
                .limit(1)
                .maybeSingle();

            if (checkError && checkError.code !== 'PGRST116') throw checkError;

            if (existing) {
                const { error: updateError } = await supabase
                    .from('school_settings')
                    .update({ calendar_embed_url: calendarEmbedUrl })
                    .eq('id', existing.id);

                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await supabase
                    .from('school_settings')
                    .insert([{ calendar_embed_url: calendarEmbedUrl }]);

                if (insertError) throw insertError;
            }

            onSuccess();
        } catch (err: any) {
            console.error('Error saving calendar settings:', err);
            setError(err.message || 'Failed to save settings');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            onClick={onClose}
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.48)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                zIndex: 1200,
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    background: '#FFFFFF',
                    borderRadius: '20px',
                    width: '100%',
                    maxWidth: '520px',
                    boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
                    border: '1px solid #E5E7EB',
                    overflow: 'hidden',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 22px', borderBottom: '1px solid #E5E7EB' }}>
                    <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1D1D1F', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Calendar size={20} color="#0071E3" />
                        <span>Manage Academic Calendar</span>
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#475569' }}
                    >
                        <X size={17} />
                    </button>
                </div>

                <form onSubmit={handleSave} style={{ padding: '20px 22px' }}>
                    {error && (
                        <div style={{ marginBottom: '14px', padding: '10px 14px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px', fontWeight: 600 }}>
                            {error}
                        </div>
                    )}

                    <div style={{ marginBottom: '16px' }}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                            Google Calendar Public Embed URL
                        </label>
                        <p style={{ fontSize: '12.5px', color: '#64748B', margin: '0 0 10px', lineHeight: 1.45 }}>
                            Paste the iframe <code>src</code> URL from Google Calendar settings (Settings &gt; Integrate calendar &gt; Public URL).
                        </p>
                        {loading ? (
                            <div style={{ height: '40px', background: '#F1F5F9', borderRadius: '10px' }} />
                        ) : (
                            <input
                                type="url"
                                required
                                value={calendarEmbedUrl}
                                onChange={(e) => setCalendarEmbedUrl(e.target.value)}
                                placeholder="https://calendar.google.com/calendar/embed?src=..."
                                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '14px', boxSizing: 'border-box', outline: 'none' }}
                            />
                        )}
                    </div>

                    {calendarEmbedUrl && !loading && (
                        <div style={{ marginBottom: '16px', border: '1px solid #E2E8F0', borderRadius: '12px', overflow: 'hidden', background: '#F8FAFC', padding: '8px' }}>
                            <p style={{ fontSize: '11px', color: '#64748B', margin: '0 0 6px', fontWeight: 700, textTransform: 'uppercase' }}>Preview</p>
                            <iframe
                                src={calendarEmbedUrl}
                                style={{ border: 0, width: '100%', height: '240px', borderRadius: '8px', background: '#FFFFFF' }}
                                title="Calendar Preview"
                            />
                        </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '12px', borderTop: '1px solid #E5E7EB' }}>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={saving}
                            style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving || loading}
                            style={{ padding: '10px 18px', borderRadius: '10px', border: 'none', background: '#0071E3', color: '#FFFFFF', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', opacity: saving || loading ? 0.6 : 1 }}
                        >
                            <Save size={16} />
                            {saving ? 'Saving...' : 'Save Settings'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
