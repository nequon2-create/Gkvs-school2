import { useState, useRef } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface UploadLogoModalProps {
    onClose: () => void;
    onSuccess: (url: string) => void;
}

export function UploadLogoModal({ onClose, onSuccess }: UploadLogoModalProps) {
    const [uploading, setUploading] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files || e.target.files.length === 0) return;

        const selectedFile = e.target.files[0];
        setError(null);
        setFile(selectedFile);

        const reader = new FileReader();
        reader.onloadend = () => {
            setPreviewUrl(reader.result as string);
        };
        reader.readAsDataURL(selectedFile);
    };

    const handleUpload = async () => {
        if (!file) return;

        setError(null);
        setUploading(true);

        try {
            const { compressImageFile, LONG_CACHE_CONTROL } = await import('../../utils/imageCompression');
            const optimizedFile = await compressImageFile(file, { maxDimension: 600, quality: 0.8 });
            const fileExt = optimizedFile.name.split('.').pop() || 'webp';
            const fileName = `logo-${Date.now()}.${fileExt}`;

            const { error: uploadError } = await supabase.storage
                .from('school-assets')
                .upload(fileName, optimizedFile, {
                    cacheControl: LONG_CACHE_CONTROL,
                    contentType: optimizedFile.type || undefined,
                    upsert: true,
                });

            if (uploadError) throw uploadError;

            const { data: urlData } = supabase.storage
                .from('school-assets')
                .getPublicUrl(fileName);

            const photoUrl = urlData.publicUrl;

            const { data: existing } = await supabase
                .from('school_settings')
                .select('id')
                .limit(1)
                .maybeSingle();

            if (existing) {
                await supabase.from('school_settings').update({ logo_url: photoUrl }).eq('id', existing.id);
            } else {
                await supabase.from('school_settings').insert([{ logo_url: photoUrl }]);
            }

            onSuccess(photoUrl);
        } catch (err: any) {
            console.error('Error uploading logo:', err);
            setError(err?.message || 'Failed to upload logo.');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div
            onClick={() => !uploading && onClose()}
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
                    maxWidth: '400px',
                    boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
                    border: '1px solid #E5E7EB',
                    overflow: 'hidden',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 22px', borderBottom: '1px solid #E5E7EB' }}>
                    <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1D1D1F', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>🖼️</span> Upload School Logo
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={uploading}
                        aria-label="Close"
                        style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#475569' }}
                    >
                        <X size={17} />
                    </button>
                </div>

                <div style={{ padding: '24px 22px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
                    {error && (
                        <div style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px', fontWeight: 600, boxSizing: 'border-box' }}>
                            {error}
                        </div>
                    )}

                    <div
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                            width: '128px',
                            height: '128px',
                            borderRadius: '50%',
                            overflow: 'hidden',
                            border: '3px dashed #CBD5E1',
                            background: '#F8FAFC',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                        }}
                    >
                        {previewUrl ? (
                            <img src={previewUrl} alt="Logo preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                            <span style={{ color: '#64748B', fontSize: '13px', fontWeight: 600 }}>Click to select</span>
                        )}
                    </div>

                    <p style={{ margin: 0, textAlign: 'center', fontSize: '13px', color: '#64748B', lineHeight: 1.5 }}>
                        Recommended size: 256×256px (PNG or JPG).<br />Max file size: 2MB.
                    </p>

                    <input
                        type="file"
                        ref={fileInputRef}
                        style={{ display: 'none' }}
                        accept="image/jpeg, image/png, image/webp"
                        onChange={handleFileSelect}
                    />

                    <div style={{ display: 'flex', gap: '10px', width: '100%', paddingTop: '8px', borderTop: '1px solid #E5E7EB' }}>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={uploading}
                            style={{ flex: 1, padding: '10px 16px', borderRadius: '10px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleUpload}
                            disabled={uploading || !file}
                            style={{ flex: 1, padding: '10px 16px', borderRadius: '10px', border: 'none', background: '#0071E3', color: '#FFFFFF', fontSize: '14px', fontWeight: 600, cursor: 'pointer', opacity: uploading || !file ? 0.5 : 1 }}
                        >
                            {uploading ? 'Uploading...' : 'Save Logo'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
