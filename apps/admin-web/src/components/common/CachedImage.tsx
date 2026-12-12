import React, { useEffect, useState } from 'react';
import {
    getCachedMediaObjectUrl,
    getImmediateCachedMediaUrl,
    isCacheableRemoteMedia,
} from '../../utils/mediaCache';

export interface CachedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
    src?: string;
}

/**
 * Drop-in `<img>` replacement that loads Supabase Storage images once, persists them in
 * browser CacheStorage (`gkvs-media-cache-v1`), and defaults to `loading="lazy"`.
 */
export function CachedImage({
    src,
    loading = 'lazy',
    decoding = 'async',
    ...rest
}: CachedImageProps) {
    const [cachedEntry, setCachedEntry] = useState<{ remote: string; objectUrl: string } | null>(null);

    const immediateSrc = !src ? undefined : getImmediateCachedMediaUrl(src);

    useEffect(() => {
        let active = true;
        if (!src || !isCacheableRemoteMedia(src) || getImmediateCachedMediaUrl(src)) {
            return;
        }

        void getCachedMediaObjectUrl(src).then((cachedUrl) => {
            if (active && cachedUrl) {
                setCachedEntry({ remote: src, objectUrl: cachedUrl });
            }
        });

        return () => {
            active = false;
        };
    }, [src]);

    const resolvedSrc =
        immediateSrc ??
        (src && cachedEntry?.remote === src ? cachedEntry.objectUrl : src);

    return <img src={resolvedSrc} loading={loading} decoding={decoding} {...rest} />;
}
