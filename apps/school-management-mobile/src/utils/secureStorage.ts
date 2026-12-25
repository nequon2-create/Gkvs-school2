import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHUNK_SIZE = 1800;
const BACKUP_PREFIX = '__gkvs_sec_bak_';
const keyQueues = new Map<string, Promise<unknown>>();

type SlotName = 'a' | 'b';

interface ChunkMeta {
    slot: SlotName;
    count: number;
}

function sanitizeKey(key: string): string {
    return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function enqueueKeyOp<T>(safeKey: string, op: () => Promise<T>): Promise<T> {
    const previous = keyQueues.get(safeKey) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(op);
    keyQueues.set(safeKey, next);
    return next.finally(() => {
        if (keyQueues.get(safeKey) === next) {
            keyQueues.delete(safeKey);
        }
    });
}

function parseMeta(raw: string | null): ChunkMeta | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as Partial<ChunkMeta>;
        if ((parsed.slot === 'a' || parsed.slot === 'b') && Number.isFinite(parsed.count) && (parsed.count ?? 0) > 0) {
            return { slot: parsed.slot, count: Number(parsed.count) };
        }
    } catch {
        // Ignore malformed meta
    }
    return null;
}

async function safeSecureGet(key: string): Promise<string | null> {
    try {
        return await SecureStore.getItemAsync(key);
    } catch {
        // Retry once in case Android Keystore threw a transient wake/cold-start error
        try {
            return await SecureStore.getItemAsync(key);
        } catch {
            return null;
        }
    }
}

async function writeToSecureSlots(safeKey: string, value: string): Promise<boolean> {
    try {
        const prevMeta = parseMeta(await safeSecureGet(`${safeKey}.__meta`));
        const nextSlot: SlotName = prevMeta?.slot === 'a' ? 'b' : 'a';
        const totalChunks = Math.ceil(value.length / CHUNK_SIZE) || 1;

        // Stage all chunks in the standby slot FIRST so an app kill mid-write
        // never corrupts the currently active slot referenced by `.__meta`.
        for (let i = 0; i < totalChunks; i++) {
            const chunk = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
            await SecureStore.setItemAsync(`${safeKey}.__${nextSlot}_${i}`, chunk);
        }

        // Atomically commit pointer to the newly staged slot.
        const nextMeta: ChunkMeta = { slot: nextSlot, count: totalChunks };
        await SecureStore.setItemAsync(`${safeKey}.__meta`, JSON.stringify(nextMeta));

        // Best-effort cleanup of previous slot chunks and legacy chunk keys.
        if (prevMeta) {
            for (let i = 0; i < prevMeta.count; i++) {
                await SecureStore.deleteItemAsync(`${safeKey}.__${prevMeta.slot}_${i}`).catch(() => undefined);
            }
        }
        const legacyCountStr = await safeSecureGet(`${safeKey}.__chunks`);
        if (legacyCountStr) {
            const legacyCount = Number.parseInt(legacyCountStr, 10);
            if (Number.isFinite(legacyCount) && legacyCount > 0) {
                for (let i = 0; i < legacyCount; i++) {
                    await SecureStore.deleteItemAsync(`${safeKey}.__chunk_${i}`).catch(() => undefined);
                }
            }
            await SecureStore.deleteItemAsync(`${safeKey}.__chunks`).catch(() => undefined);
        }

        return true;
    } catch {
        return false;
    }
}

async function readFromSecureSlots(safeKey: string): Promise<string | null> {
    // 1. Try atomic A/B slot format
    const meta = parseMeta(await safeSecureGet(`${safeKey}.__meta`));
    if (meta) {
        const parts: string[] = [];
        let valid = true;
        for (let i = 0; i < meta.count; i++) {
            const part = await safeSecureGet(`${safeKey}.__${meta.slot}_${i}`);
            if (part === null) {
                valid = false;
                break;
            }
            parts.push(part);
        }
        if (valid) return parts.join('');
    }

    // 2. Fallback for legacy `.__chunks` format (users upgrading from older app builds)
    const legacyCountStr = await safeSecureGet(`${safeKey}.__chunks`);
    if (legacyCountStr) {
        const count = Number.parseInt(legacyCountStr, 10);
        if (Number.isFinite(count) && count > 0) {
            const parts: string[] = [];
            let valid = true;
            for (let i = 0; i < count; i++) {
                const part = await safeSecureGet(`${safeKey}.__chunk_${i}`);
                if (part === null) {
                    valid = false;
                    break;
                }
                parts.push(part);
            }
            if (valid) return parts.join('');
        }
    }

    // 3. Fallback for legacy unchunked key
    return safeSecureGet(safeKey);
}

async function setRawItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
        await AsyncStorage.setItem(key, value);
        return;
    }
    const safeKey = sanitizeKey(key);
    await enqueueKeyOp(safeKey, async () => {
        // Persist resilient backup in AsyncStorage so Android Keystore hiccups after reboot/update
        // never drop the active user session.
        await AsyncStorage.setItem(`${BACKUP_PREFIX}${safeKey}`, value).catch(() => undefined);
        await writeToSecureSlots(safeKey, value);
    });
}

async function getRawItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
        return AsyncStorage.getItem(key);
    }
    const safeKey = sanitizeKey(key);
    return enqueueKeyOp(safeKey, async () => {
        const secureValue = await readFromSecureSlots(safeKey);
        if (secureValue !== null) {
            return secureValue;
        }

        // Recover gracefully from AsyncStorage backup if SecureStore threw or reset on Android
        const backupValue = await AsyncStorage.getItem(`${BACKUP_PREFIX}${safeKey}`).catch(() => null);
        if (backupValue !== null) {
            // Silently repair SecureStore in background without failing the read
            void writeToSecureSlots(safeKey, backupValue);
            return backupValue;
        }

        return null;
    });
}

async function removeRawItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
        await AsyncStorage.removeItem(key);
        return;
    }
    const safeKey = sanitizeKey(key);
    await enqueueKeyOp(safeKey, async () => {
        await AsyncStorage.removeItem(`${BACKUP_PREFIX}${safeKey}`).catch(() => undefined);

        const meta = parseMeta(await safeSecureGet(`${safeKey}.__meta`));
        if (meta) {
            for (let i = 0; i < meta.count; i++) {
                await SecureStore.deleteItemAsync(`${safeKey}.__${meta.slot}_${i}`).catch(() => undefined);
            }
        }
        // Clean both slots best-effort in case a standby write existed
        for (const slot of ['a', 'b'] as SlotName[]) {
            for (let i = 0; i < 10; i++) {
                await SecureStore.deleteItemAsync(`${safeKey}.__${slot}_${i}`).catch(() => undefined);
            }
        }
        await SecureStore.deleteItemAsync(`${safeKey}.__meta`).catch(() => undefined);

        const chunkCountStr = await safeSecureGet(`${safeKey}.__chunks`);
        if (chunkCountStr) {
            const count = Number.parseInt(chunkCountStr, 10);
            if (Number.isFinite(count) && count > 0) {
                for (let i = 0; i < count; i++) {
                    await SecureStore.deleteItemAsync(`${safeKey}.__chunk_${i}`).catch(() => undefined);
                }
            }
            await SecureStore.deleteItemAsync(`${safeKey}.__chunks`).catch(() => undefined);
        }
        await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
    });
}

/**
 * Atomic, double-buffered SecureStore adapter with AsyncStorage Keystore-glitch fallback,
 * compatible with both Supabase Auth storage and Zustand authStore.
 */
export const secureStorage = {
    getItem: getRawItem,
    setItem: setRawItem,
    removeItem: removeRawItem,
};
