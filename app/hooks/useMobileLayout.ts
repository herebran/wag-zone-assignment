import { useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material/styles';

export type MobileLayout = 'portrait' | 'landscape';

/**
 * A phone on its side: wide enough for the computer's layout, but far too short for it. A short window on a computer
 * has a mouse, so it does not count.
 */
const LANDSCAPE_QUERY = '(min-width: 600px) and (max-height: 500px) and (pointer: coarse)';

/**
 * How a phone is held, or null on a tablet or a computer. It goes by the screen's size, not by the device, so an iPhone
 * and an Android phone get the same page, and so does a narrow window.
 */
export default function useMobileLayout(): MobileLayout | null {
    const isPortrait = useMediaQuery<Theme>((theme) => theme.breakpoints.down('sm'));
    const isLandscape = useMediaQuery(LANDSCAPE_QUERY);

    if (isPortrait) {
        return 'portrait';
    }

    return isLandscape ? 'landscape' : null;
}
