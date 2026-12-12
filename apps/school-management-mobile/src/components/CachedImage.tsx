import React, { useEffect, useState } from 'react';
import { Platform, StyleProp, StyleSheet, ImageStyle as RNImageStyle } from 'react-native';
import { Image as ExpoImage, type ImageContentFit, type ImageSource, type ImageStyle } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';

const MEDIA_CACHE_DIR = FileSystem.documentDirectory
    ? `${FileSystem.documentDirectory}gkvs_media_cache/`
    : null;

const memoryUriCache = new Map<string, string>();
const inFlightDownloads = new Map<string, Promise<string>>();
let dirReadyPromise: Promise<void> | null = null;

function ensureCacheDir(): Promise<void> {
    if (!MEDIA_CACHE_DIR) return Promise.resolve();
    if (!dirReadyPromise) {
        dirReadyPromise = FileSystem.getInfoAsync(MEDIA_CACHE_DIR)
            .then(async (info) => {
                if (!info.exists) {
                    await FileSystem.makeDirectoryAsync(MEDIA_CACHE_DIR, { intermediates: true });
                }
            })
            .catch(() => undefined);
    }
    return dirReadyPromise;
}

function hashUrl(url: string): string {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < url.length; i++) {
        const ch = url.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function getCacheExtension(url: string): string {
    const clean = url.split('?')[0].toLowerCase();
    const match = clean.match(/\.(png|jpg|jpeg|webp|gif)$/);
    return match ? match[1] : 'img';
}

function shouldPersistLocally(uri: string): boolean {
    return /^https?:\/\//i.test(uri);
}

export async function getCachedMediaUri(remoteUri: string): Promise<string> {
    const cached = memoryUriCache.get(remoteUri);
    if (cached) return cached;

    if (Platform.OS === 'web' || !MEDIA_CACHE_DIR || !shouldPersistLocally(remoteUri)) {
        return remoteUri;
    }

    const existingPromise = inFlightDownloads.get(remoteUri);
    if (existingPromise) return existingPromise;

    const downloadTask = (async () => {
        try {
            await ensureCacheDir();
            const targetPath = `${MEDIA_CACHE_DIR}${hashUrl(remoteUri)}.${getCacheExtension(remoteUri)}`;
            const fileInfo = await FileSystem.getInfoAsync(targetPath);
            if (fileInfo.exists && (fileInfo.size ?? 0) > 0) {
                memoryUriCache.set(remoteUri, targetPath);
                return targetPath;
            }

            const result = await FileSystem.downloadAsync(remoteUri, targetPath);
            if (result.status >= 200 && result.status < 300) {
                memoryUriCache.set(remoteUri, result.uri);
                return result.uri;
            }
            return remoteUri;
        } catch {
            return remoteUri;
        } finally {
            inFlightDownloads.delete(remoteUri);
        }
    })();

    inFlightDownloads.set(remoteUri, downloadTask);
    return downloadTask;
}

function mapResizeModeToContentFit(mode?: string): ImageContentFit {
    switch (mode) {
        case 'contain':
            return 'contain';
        case 'stretch':
            return 'fill';
        case 'center':
            return 'none';
        case 'cover':
        default:
            return 'cover';
    }
}

export interface CachedImageProps {
    source: ImageSource | number | { uri?: string | null } | null | undefined;
    style?: StyleProp<RNImageStyle>;
    resizeMode?: 'cover' | 'contain' | 'stretch' | 'repeat' | 'center';
    contentFit?: ImageContentFit;
    transition?: number;
}

/**
 * Drop-in replacement for React Native Image that permanently saves downloaded Supabase Storage
 * images on the user's phone (`FileSystem.documentDirectory`) + Expo disk cache so they never re-download.
 */
export function CachedImage({
    source,
    style,
    resizeMode,
    contentFit,
    transition = 120,
}: CachedImageProps) {
    const remoteUri =
        source && typeof source === 'object' && !Array.isArray(source) && 'uri' in source
            ? source.uri || undefined
            : undefined;

    const [downloadedEntry, setDownloadedEntry] = useState<{ remote: string; local: string } | null>(null);

    const immediateUri = !remoteUri
        ? undefined
        : Platform.OS === 'web' || !shouldPersistLocally(remoteUri)
          ? remoteUri
          : memoryUriCache.get(remoteUri);

    useEffect(() => {
        let active = true;
        if (!remoteUri || Platform.OS === 'web' || !shouldPersistLocally(remoteUri) || memoryUriCache.get(remoteUri)) {
            return;
        }
        void getCachedMediaUri(remoteUri).then((localUri) => {
            if (active) {
                setDownloadedEntry({ remote: remoteUri, local: localUri });
            }
        });
        return () => {
            active = false;
        };
    }, [remoteUri]);

    const resolvedUri =
        immediateUri ??
        (remoteUri && downloadedEntry?.remote === remoteUri ? downloadedEntry.local : undefined);

    const flatStyle = StyleSheet.flatten(style) as (RNImageStyle & { resizeMode?: string }) | undefined;
    const effectiveFit = contentFit ?? mapResizeModeToContentFit(resizeMode ?? flatStyle?.resizeMode);

    if (typeof source === 'number') {
        return (
            <ExpoImage
                source={source}
                style={style as StyleProp<ImageStyle>}
                contentFit={effectiveFit}
                cachePolicy="disk"
                transition={transition}
            />
        );
    }

    if (!resolvedUri) {
        return null;
    }

    return (
        <ExpoImage
            source={{ uri: resolvedUri }}
            style={style as StyleProp<ImageStyle>}
            contentFit={effectiveFit}
            cachePolicy="disk"
            transition={transition}
        />
    );
}
