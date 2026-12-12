const WEB_CACHE_PREFIX = 'gkvs_web_cache:';
const memoryCache = new Map<string, { data: unknown; updatedAt: number }>();

function pruneOldestLocalStorageEntries(count = 5): void {
    if (typeof window === 'undefined') return;
    try {
        const entries: { key: string; updatedAt: number }[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (!k || !k.startsWith(WEB_CACHE_PREFIX)) continue;
            try {
                const parsed = JSON.parse(window.localStorage.getItem(k) || '{}') as { updatedAt?: number };
                entries.push({ key: k, updatedAt: parsed.updatedAt || 0 });
            } catch {
                entries.push({ key: k, updatedAt: 0 });
            }
        }
        entries
            .sort((a, b) => a.updatedAt - b.updatedAt)
            .slice(0, count)
            .forEach((entry) => window.localStorage.removeItem(entry.key));
    } catch {
        // Ignore storage pruning errors
    }
}

export function getWebCache<T>(key: string, ttlMs: number): T | null {
    const now = Date.now();
    const inMem = memoryCache.get(key);
    if (inMem && now - inMem.updatedAt < ttlMs) {
        return inMem.data as T;
    }

    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(`${WEB_CACHE_PREFIX}${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { data: T; updatedAt: number };
        if (now - parsed.updatedAt < ttlMs) {
            memoryCache.set(key, parsed);
            return parsed.data;
        }
        window.localStorage.removeItem(`${WEB_CACHE_PREFIX}${key}`);
    } catch {
        // Ignore storage read errors
    }
    return null;
}

export function setWebCache<T>(key: string, data: T): void {
    const entry = { data, updatedAt: Date.now() };
    memoryCache.set(key, entry);

    if (typeof window === 'undefined') return;
    const storageKey = `${WEB_CACHE_PREFIX}${key}`;
    const serialized = JSON.stringify(entry);
    try {
        window.localStorage.setItem(storageKey, serialized);
    } catch {
        // Evict oldest cached entries and retry once if browser localStorage quota is tight
        pruneOldestLocalStorageEntries(6);
        try {
            window.localStorage.setItem(storageKey, serialized);
        } catch {
            // memoryCache still retains the entry
        }
    }
}

export function invalidateWebCache(...keys: string[]): void {
    for (const key of keys) {
        memoryCache.delete(key);
        if (typeof window !== 'undefined') {
            try {
                window.localStorage.removeItem(`${WEB_CACHE_PREFIX}${key}`);
            } catch {
                // Ignore
            }
        }
    }
}

export function invalidateWebCachePrefix(...prefixes: string[]): void {
    if (prefixes.length === 0) return;

    for (const key of Array.from(memoryCache.keys())) {
        if (prefixes.some((prefix) => key.startsWith(prefix))) {
            memoryCache.delete(key);
        }
    }

    if (typeof window === 'undefined') return;
    try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (!k || !k.startsWith(WEB_CACHE_PREFIX)) continue;
            const cacheKey = k.slice(WEB_CACHE_PREFIX.length);
            if (prefixes.some((prefix) => cacheKey.startsWith(prefix))) {
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
        // Ignore
    }
}

export function clearAllWebCache(): void {
    memoryCache.clear();
    if (typeof window === 'undefined') return;
    try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (k && k.startsWith(WEB_CACHE_PREFIX)) {
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
        // Ignore
    }
}
