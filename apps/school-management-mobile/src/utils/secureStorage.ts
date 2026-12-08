import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHUNK_SIZE = 1800;

function sanitizeKey(key: string): string {
    return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function setRawItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
        await AsyncStorage.setItem(key, value);
        return;
    }
    const safeKey = sanitizeKey(key);
    const totalChunks = Math.ceil(value.length / CHUNK_SIZE) || 1;
    await SecureStore.setItemAsync(`${safeKey}.__chunks`, String(totalChunks));
    for (let i = 0; i < totalChunks; i++) {
        const chunk = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        await SecureStore.setItemAsync(`${safeKey}.__chunk_${i}`, chunk);
    }
}

async function getRawItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
        return AsyncStorage.getItem(key);
    }
    const safeKey = sanitizeKey(key);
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
}

async function removeRawItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
        await AsyncStorage.removeItem(key);
        return;
    }
    const safeKey = sanitizeKey(key);
    const chunkCountStr = await SecureStore.getItemAsync(`${safeKey}.__chunks`);
    if (chunkCountStr) {
        const count = Number.parseInt(chunkCountStr, 10);
        if (Number.isFinite(count) && count > 0) {
            for (let i = 0; i < count; i++) {
                await SecureStore.deleteItemAsync(`${safeKey}.__chunk_${i}`);
            }
        }
        await SecureStore.deleteItemAsync(`${safeKey}.__chunks`);
    }
    await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
}

/**
 * Chunked SecureStore adapter compatible with both Supabase Auth storage and Zustand authStore.
 */
export const secureStorage = {
    getItem: getRawItem,
    setItem: setRawItem,
    removeItem: removeRawItem,
};
