/**
 * A start time and an end time on an upright phone: side by side, each with half of the row. Each is at least as wide as
 * its longest text, and where that leaves no room for both, the end goes under the start. On a wider screen each has a
 * width of its own, set where it is used.
 */
import { selectClasses } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';

/** Wide enough for the longest label, "Delivery tech shift start". */
export const START_FIELD = {
    flex: { xs: 1, sm: '0 1 auto' },
    minWidth: { xs: 158, sm: 0 },
} satisfies SxProps<Theme>;

/** Wide enough for the label "Delivery due time". The longest time, "12:00 AM (midnight)", takes two lines. */
export const END_FIELD = {
    flex: { xs: 1, sm: '0 1 auto' },
    minWidth: { xs: 124, sm: 0 },
    [`&& .${selectClasses.select}`]: { whiteSpace: { xs: 'normal', sm: 'nowrap' } },
} satisfies SxProps<Theme>;

/** The row they are in. A field on two lines leaves the other one level with its top. */
export const TIME_FIELDS_ROW = {
    flexWrap: 'wrap',
    alignItems: { xs: 'flex-start', sm: 'center' },
} satisfies SxProps<Theme>;
