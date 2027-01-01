/**
 * The app's look: Material UI's theme in Zone Assignment's blue, on a warm grey page. Components keep Material UI's own
 * styles. Only what the whole app shares is set here.
 */
import { createTheme } from '@mui/material/styles';
import type { CSSProperties } from 'react';

/**
 * The font for everything except the sheet's title: Inter, which Walgreens uses on its own pages. It ships with the app
 * (index.tsx). The fonts listed after it are fallbacks.
 */
const SITE_FONT = '"Inter Variable", "Helvetica", "Arial", sans-serif';

/**
 * The font for the sheet's title, "Priority Zone Assignment", and nothing else: Source Serif 4, standing in for Tiempos
 * Headline. It also ships with the app. The fonts listed after it are fallbacks.
 */
const TITLE_FONT =
    '"Source Serif 4 Variable", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';

/**
 * The fixed-width font for the text export and the numbers typed on the sheet. It uses whatever the computer has.
 */
export const FIXED_WIDTH_FONT =
    'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/** The sheet's own colours, which Material UI's palette has no names for. */
export const SHEET_COLORS = {
    heading: '#2b2b2e',

    /** A zone grid cell, and the same cell on every second row. */
    cell: '#f4f5f7',
    alternateCell: '#f0eeec',

    /** A Time Slot cell, and the same cell on every second row. */
    timeCell: '#efe9e7',
    alternateTimeCell: '#e4dcd8',

    /** A cell that labels its row, like a Phlomometer queue or a printed note. */
    labelCell: '#eceef1',
} as const;

/**
 * The parts of a phone's screen under its notch and its home bar. The page reaches under them (viewport-fit in
 * index.html) and keeps its content out by these. They are 0 on a screen that has neither.
 */
export const SAFE_AREA = {
    top: 'env(safe-area-inset-top, 0px)',
    left: 'env(safe-area-inset-left, 0px)',
    right: 'env(safe-area-inset-right, 0px)',
    bottom: 'env(safe-area-inset-bottom, 0px)',
} as const;

/** The space beside the content on a phone. The notch is wider than the space when the phone is on its side. */
export const MOBILE_GUTTERS = {
    pl: `max(12px, ${SAFE_AREA.left})`,
    pr: `max(12px, ${SAFE_AREA.right})`,
} as const;

/** The height of the bar with the page's tabs at the bottom of an upright phone, in pixels. */
export const BOTTOM_NAVIGATION_HEIGHT = 56;

// Adds two text styles to Material UI's Typography: the sheet's title and its section headings.
declare module '@mui/material/styles' {
    interface TypographyVariants {
        sheetTitle: CSSProperties;
        sheetSection: CSSProperties;
    }

    interface TypographyVariantsOptions {
        sheetTitle?: CSSProperties;
        sheetSection?: CSSProperties;
    }
}

declare module '@mui/material/Typography' {
    interface TypographyPropsVariantOverrides {
        sheetTitle: true;
        sheetSection: true;
    }
}

/**
 * Makes an icon in a button follow the button's font size, like Material UI's own icons. Without it a Tabler icon is
 * always 24 pixels. Outside a button, an icon sets its own size (`size={20}`).
 */
const ICON_SIZED_BY_FONT = { '& > svg': { width: '1em', height: '1em' } };

/** Less room at the sides of a dialog on an upright phone. */
const NARROW_ON_MOBILE = { '@media (max-width: 599.95px)': { paddingLeft: 16, paddingRight: 16 } };

const theme = createTheme({
    palette: {
        primary: { main: '#1e5ba5' },
        error: { main: '#b42318' },
        warning: { main: '#b45309' },
        background: { default: '#f4f2ef' },
    },
    typography: {
        fontFamily: SITE_FONT,

        // Button text is shown as written, not in capitals.
        button: { textTransform: 'none', fontWeight: 600 },
        sheetTitle: {
            fontFamily: TITLE_FONT,
            fontSize: '2.25rem',
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: '-0.02em',
            color: SHEET_COLORS.heading,
        },
        sheetSection: {
            fontFamily: SITE_FONT,
            fontSize: '1.1875rem',
            fontWeight: 700,
            lineHeight: 1.3,
            color: SHEET_COLORS.heading,
        },
    },
    components: {
        MuiButtonBase: {
            // Two quick taps on a button, like Undo, are two taps. Without this a phone zooms in.
            styleOverrides: { root: { touchAction: 'manipulation' } },
        },
        MuiButton: {
            defaultProps: { disableElevation: true },
            styleOverrides: {
                root: { whiteSpace: 'nowrap' },
                startIcon: ICON_SIZED_BY_FONT,
                endIcon: ICON_SIZED_BY_FONT,
            },
        },
        MuiIconButton: {
            styleOverrides: { root: ICON_SIZED_BY_FONT },
        },

        // On a phone a dialog takes nearly the whole screen, upright or on its side.
        MuiDialog: {
            styleOverrides: {
                paper: {
                    '@media (max-width: 599.95px), (max-height: 500px)': {
                        width: 'calc(100% - 24px)',
                        maxHeight: 'calc(100% - 24px)',
                        margin: 12,
                    },
                },
            },
        },

        // An upright phone's dialogs keep less room at the sides, for the text and the buttons alike.
        MuiDialogTitle: { styleOverrides: { root: NARROW_ON_MOBILE } },
        MuiDialogContent: { styleOverrides: { root: NARROW_ON_MOBILE } },

        // A dialog's buttons line up with its text, and keep clear of its bottom edge.
        MuiDialogActions: {
            styleOverrides: {
                root: ({ theme }) => ({
                    padding: theme.spacing(1, 3, 2),

                    // An upright phone has room for the words but not for the icons too.
                    [theme.breakpoints.down('sm')]: {
                        padding: theme.spacing(1, 2, 2),
                        '& .MuiButton-startIcon': { display: 'none' },
                    },
                }),
            },
        },
        MuiTypography: {
            defaultProps: {
                variantMapping: { sheetTitle: 'h1', sheetSection: 'h2' },
            },
        },
    },
});

export default theme;
