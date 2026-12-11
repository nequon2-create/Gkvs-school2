/**
 * Client-side image compression and cache-control helpers to minimize Supabase Storage egress.
 */
export const LONG_CACHE_CONTROL = '31536000';

export interface CompressOptions {
    maxDimension?: number;
    quality?: number;
}

/**
 * Resize and re-encode browser image files (to WebP/JPEG) before uploading so large
 * camera/screenshot files shrink dramatically without noticeable visual loss.
 */
export async function compressImageFile(
    file: File,
    { maxDimension = 800, quality = 0.8 }: CompressOptions = {}
): Promise<File> {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
        return file;
    }

    // Already small enough (< 80 KB) — keep as-is
    if (file.size <= 80 * 1024) {
        return file;
    }

    try {
        const imageUrl = URL.createObjectURL(file);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Failed to decode image'));
            el.src = imageUrl;
        }).finally(() => {
            URL.revokeObjectURL(imageUrl);
        });

        let { width, height } = img;
        if (width <= 0 || height <= 0) return file;

        if (width > maxDimension || height > maxDimension) {
            const scale = maxDimension / Math.max(width, height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;

        ctx.drawImage(img, 0, 0, width, height);

        const toBlob = (mimeType: string) =>
            new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mimeType, quality));

        let blob = await toBlob('image/webp');
        let targetExt = 'webp';
        let targetMime = 'image/webp';

        if (!blob || blob.type !== 'image/webp') {
            blob = await toBlob('image/jpeg');
            targetExt = 'jpg';
            targetMime = 'image/jpeg';
        }

        if (!blob || blob.size >= file.size) {
            return file;
        }

        const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
        return new File([blob], `${baseName}.${targetExt}`, {
            type: targetMime,
            lastModified: Date.now(),
        });
    } catch {
        return file;
    }
}
