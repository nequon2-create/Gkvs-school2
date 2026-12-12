const MEDIA_CACHE_NAME = 'gkvs-media-cache-v1';
const MAX_MEMORY_ENTRIES = 400;

const blobUrlCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string>>();

export function isCacheableRemoteMedia(url?: string | null): url is string {
    if (!url) return false;
    return /^https?:\/\//i.test(url) && (url.includes('/storage/v1/object/') || url.includes('.r2.dev'));
}

function rememberBlobUrl(remoteUrl: string, objectUrl: string) {
    if (blobUrlCache.size >= MAX_MEMORY_ENTRIES) {
        const oldestKey = blobUrlCache.keys().next().value;
        if (oldestKey) {
            blobUrlCache.delete(oldestKey);
        }
    }
    blobUrlCache.set(remoteUrl, objectUrl);
}

export function getImmediateCachedMediaUrl(remoteUrl?: string | null): string | undefined {
    if (!remoteUrl) return undefined;
    if (!isCacheableRemoteMedia(remoteUrl)) return remoteUrl;
    return blobUrlCache.get(remoteUrl);
}

/**
 * Resolve a remote Storage image through browser CacheStorage (`gkvs-media-cache-v1`),
 * saving it permanently on disk so subsequent renders never hit Supabase CDN again.
 */
export async function getCachedMediaObjectUrl(remoteUrl: string): Promise<string> {
    const existing = blobUrlCache.get(remoteUrl);
    if (existing) return existing;

    if (!isCacheableRemoteMedia(remoteUrl) || typeof window === 'undefined' || !('caches' in window)) {
        return remoteUrl;
    }

    const pending = inFlightRequests.get(remoteUrl);
    if (pending) return pending;

    const task = (async () => {
        try {
            const cache = await window.caches.open(MEDIA_CACHE_NAME);
            let response = await cache.match(remoteUrl);

            if (!response) {
                const fetched = await fetch(remoteUrl, { mode: 'cors' });
                if (!fetched.ok) {
                    return remoteUrl;
                }
                await cache.put(remoteUrl, fetched.clone());
                response = fetched;
            }

            const blob = await response.blob();
            if (blob.size === 0) return remoteUrl;
            const objectUrl = URL.createObjectURL(blob);
            rememberBlobUrl(remoteUrl, objectUrl);
            return objectUrl;
        } catch {
            return remoteUrl;
        } finally {
            inFlightRequests.delete(remoteUrl);
        }
    })();

    inFlightRequests.set(remoteUrl, task);
    return task;
}

export async function prefetchCachedMedia(
    urls: Array<string | null | undefined>,
    limit = 40,
): Promise<void> {
    if (typeof window === 'undefined') return;
    const unique = Array.from(
        new Set(urls.filter((u): u is string => isCacheableRemoteMedia(u))),
    ).slice(0, limit);
    if (unique.length === 0) return;

    await Promise.allSettled(unique.map((url) => getCachedMediaObjectUrl(url)));
}

export async function downloadCachedMedia(remoteUrl: string, fileName?: string): Promise<void> {
    const resolved = await getCachedMediaObjectUrl(remoteUrl);
    const link = document.createElement('a');
    link.href = resolved;
    link.download = fileName || `gkvs-file-${Date.now()}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}
