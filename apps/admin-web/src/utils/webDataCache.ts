const WEB_CACHE_PREFIX = 'gkvs_web_cache:';
const memoryCache = new Map<string, { data: unknown; updatedAt: number }>();

export function getWebCache<T>(key: string, ttlMs: number): T | null {
    const now = Date.now();
    const inMem = memoryCache.get(key);
    if (inMem && now - inMem.updatedAt < ttlMs) {
        return inMem.data as T;
    }

    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(`${WEB_CACHE_PREFIX}${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { data: T; updatedAt: number };
        if (now - parsed.updatedAt < ttlMs) {
            memoryCache.set(key, parsed);
            return parsed.data;
        }
        window.sessionStorage.removeItem(`${WEB_CACHE_PREFIX}${key}`);
    } catch {
        // Ignore storage read errors
    }
    return null;
}

export function setWebCache<T>(key: string, data: T): void {
    const entry = { data, updatedAt: Date.now() };
    memoryCache.set(key, entry);

    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(`${WEB_CACHE_PREFIX}${key}`, JSON.stringify(entry));
    } catch {
        // Ignore sessionStorage quota limits; memoryCache still holds entry
    }
}

export function invalidateWebCache(...keys: string[]): void {
    for (const key of keys) {
        memoryCache.delete(key);
        if (typeof window !== 'undefined') {
            try {
                window.sessionStorage.removeItem(`${WEB_CACHE_PREFIX}${key}`);
            } catch {
                // Ignore
            }
        }
    }
}

export function clearAllWebCache(): void {
    memoryCache.clear();
    if (typeof window === 'undefined') return;
    try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.sessionStorage.length; i++) {
            const k = window.sessionStorage.key(i);
            if (k && k.startsWith(WEB_CACHE_PREFIX)) {
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
        // Ignore
    }
}
