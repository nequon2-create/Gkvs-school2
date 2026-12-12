import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_PREFIX = 'gkvs_user_cache:';

interface CacheEnvelope<T> {
    data: T;
    updatedAt: number;
}

function buildKey(userId: string, scope: string): string {
    return `${CACHE_PREFIX}${userId}:${scope}`;
}

export async function getCachedData<T>(
    userId: string | undefined | null,
    scope: string
): Promise<CacheEnvelope<T> | null> {
    if (!userId) return null;
    try {
        const raw = await AsyncStorage.getItem(buildKey(userId, scope));
        if (!raw) return null;
        return JSON.parse(raw) as CacheEnvelope<T>;
    } catch {
        return null;
    }
}

export async function setCachedData<T>(
    userId: string | undefined | null,
    scope: string,
    data: T
): Promise<void> {
    if (!userId) return;
    try {
        const payload: CacheEnvelope<T> = {
            data,
            updatedAt: Date.now(),
        };
        await AsyncStorage.setItem(buildKey(userId, scope), JSON.stringify(payload));
    } catch {
        // Ignore storage quota errors cleanly
    }
}

export function isCacheFresh(updatedAt: number | undefined | null, ttlMs: number): boolean {
    if (!updatedAt) return false;
    return Date.now() - updatedAt < ttlMs;
}

export async function clearUserDataCache(userId: string): Promise<void> {
    if (!userId) return;
    try {
        const allKeys = await AsyncStorage.getAllKeys();
        const userPrefix = `${CACHE_PREFIX}${userId}:`;
        const keysToDelete = allKeys.filter((k) => k.startsWith(userPrefix));
        if (keysToDelete.length > 0) {
            await AsyncStorage.multiRemove(keysToDelete);
        }
    } catch {
        // Ignore cleanup errors
    }
}

export async function clearAllUserDataCache(): Promise<void> {
    try {
        const allKeys = await AsyncStorage.getAllKeys();
        const keysToDelete = allKeys.filter((k) => k.startsWith(CACHE_PREFIX));
        if (keysToDelete.length > 0) {
            await AsyncStorage.multiRemove(keysToDelete);
        }
    } catch {
        // Ignore cleanup errors
    }
}
