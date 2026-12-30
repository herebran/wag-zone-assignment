import { vi } from 'vitest';
import type { MobileLayout } from '@/hooks/useMobileLayout';

/** The page's size on an iPhone 13 Pro, upright and on its side, in CSS pixels. */
const SIZES: Readonly<Record<MobileLayout, { width: number; height: number }>> = {
    portrait: { width: 390, height: 664 },
    landscape: { width: 750, height: 342 },
};

/**
 * The browser's answer to a media query, which jsdom has none of. It never changes, so nothing listens to it.
 */
export function createMediaQueryList(media: string, matches: boolean): MediaQueryList {
    return {
        matches,
        media,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
    };
}

/**
 * Makes the app think it is on a phone, until `vi.restoreAllMocks()`. jsdom has no screen to measure, so this answers
 * the media queries itself: those about the width, the height and the pointer.
 */
export function showOnMobile(mobileLayout: MobileLayout): void {
    const size = SIZES[mobileLayout];

    const isMet = (condition: string): boolean => {
        const [, limit, side, pixels] = /\((min|max)-(width|height): ?([\d.]+)px\)/.exec(condition) ?? [];
        if (limit) {
            const length = size[side as 'width' | 'height'];
            return limit === 'min' ? length >= Number(pixels) : length <= Number(pixels);
        }

        return condition === '(pointer: coarse)';
    };

    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
        createMediaQueryList(query, query.split(' and ').every(isMet))
    );
}

/**
 * Makes the app think an iPhone has it open, from the Home Screen or in the browser. Returns what undoes it.
 */
export function openOnIphone(isFromHomeScreen: boolean): () => void {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: isFromHomeScreen });

    return () => {
        Reflect.deleteProperty(navigator, 'standalone');
    };
}
