import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHUNK_SIZE = 1800;
const keyQueues = new Map<string, Promise<unknown>>();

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

async function setRawItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
        await AsyncStorage.setItem(key, value);
        return;
    }
    const safeKey = sanitizeKey(key);
    await enqueueKeyOp(safeKey, async () => {
        const prevCountStr = await SecureStore.getItemAsync(`${safeKey}.__chunks`);
        const prevCount = prevCountStr ? Number.parseInt(prevCountStr, 10) : 0;
        const totalChunks = Math.ceil(value.length / CHUNK_SIZE) || 1;
        await SecureStore.setItemAsync(`${safeKey}.__chunks`, String(totalChunks));
        for (let i = 0; i < totalChunks; i++) {
            const chunk = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
            await SecureStore.setItemAsync(`${safeKey}.__chunk_${i}`, chunk);
        }
        if (Number.isFinite(prevCount) && prevCount > totalChunks) {
            for (let i = totalChunks; i < prevCount; i++) {
                await SecureStore.deleteItemAsync(`${safeKey}.__chunk_${i}`).catch(() => undefined);
            }
        }
    });
}

async function getRawItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
        return AsyncStorage.getItem(key);
    }
    const safeKey = sanitizeKey(key);
    return enqueueKeyOp(safeKey, async () => {
        const chunkCountStr = await SecureStore.getItemAsync(`${safeKey}.__chunks`);
        if (!chunkCountStr) {
            // Fallback for legacy unchunked values written under safeKey
            return SecureStore.getItemAsync(safeKey);
        }
        const count = Number.parseInt(chunkCountStr, 10);
        if (!Number.isFinite(count) || count <= 0) {
            return null;
        }
        const parts: string[] = [];
        for (let i = 0; i < count; i++) {
            const part = await SecureStore.getItemAsync(`${safeKey}.__chunk_${i}`);
            if (part === null) return null;
            parts.push(part);
        }
        return parts.join('');
    });
}

async function removeRawItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
        await AsyncStorage.removeItem(key);
        return;
    }
    const safeKey = sanitizeKey(key);
    await enqueueKeyOp(safeKey, async () => {
        const chunkCountStr = await SecureStore.getItemAsync(`${safeKey}.__chunks`);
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
 * Chunked SecureStore adapter compatible with both Supabase Auth storage and Zustand authStore.
 */
export const secureStorage = {
    getItem: getRawItem,
    setItem: setRawItem,
    removeItem: removeRawItem,
};
