/**
 * The zone grid on a phone: a row for each time slot and a column for each station, as on the sheet.
 *
 * Upright, the times stay in place while the stations scroll sideways. Green and Blue Zone's four stations fit side by
 * side, and the buttons above show fewer stations, wider. On its side, every station fits, and their names stay in place
 * while the page scrolls down.
 */
import {
    Box,
    Paper,
    Table,
    TableBody,
    TableCell,
    tableCellClasses,
    TableContainer,
    TableHead,
    TableRow,
    ToggleButton,
    ToggleButtonGroup,
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import AssignmentCell from '@/components/board/AssignmentCell';
import {
    FROZEN_COLUMN,
    MOBILE_GRID_BOX,
    MOBILE_TABLE_STYLES,
    YELLOW_HEADING_SHADOW,
    ZONE_TABLE_STYLES,
} from '@/components/board/sheetStyles';
import TimeSlotButton from '@/components/board/TimeSlotButton';
import { DEFAULT_TIME_SLOT_COUNT } from '@/lib/board';
import type { Settings, TimeSlot, ZoneKey } from '@/lib/records';
import { findZone, findZoneColor, listVisibleZoneGroups, TIME_SLOT_COLOR, type ZoneGroup } from '@/lib/zones';

const TIME_WIDTH = 62;

/** How wide a station is at least: room for "Chris N.", or for most of a full name when the board writes those. */
const STATION_WIDTH = 68;
const FULL_NAME_STATION_WIDTH = 104;

/**
 * Four stations of that width fit an iPhone's screen exactly, and nothing would show that there are more to the side. On
 * a screen that wide they get a few pixels less, so that a part of the next one shows. A narrower screen cuts one anyway.
 */
const FOUR_STATIONS_SCREEN = '@media (min-width: 390px)';
const STATIONS_IN_VIEW = 4.25;

const PORTRAIT_ROWS = {
    // Firefox gives the height to spare to the rows with no height set. So the heading has one, which its text
    // outgrows, and a time slot's row gets its least height from its buttons.
    [`& .${tableCellClasses.head}`]: { height: '1px' },
    [`& .${tableCellClasses.body}`]: { height: 'auto' },
    '& tbody button': { minHeight: 36 },
} satisfies SxProps<Theme>;

const LANDSCAPE_ROWS = {
    [`& .${tableCellClasses.body}`]: { height: 32, py: 0.25 },
} satisfies SxProps<Theme>;

/** The outline covers the gaps between the headings, where the rows under them would show. */
const FROZEN_HEADINGS = {
    [`& .${tableCellClasses.head}`]: {
        position: 'sticky',
        top: 0,
        zIndex: 1,
        outline: 2,
        outlineColor: 'background.paper',
    },
} satisfies SxProps<Theme>;

interface ZoneFilter {
    /** Which filter it is. "Other" keeps this name when its button shows the only zone in it. */
    name: string;

    /** What its button says. */
    label: string;
    zones: readonly ZoneKey[];

    /** The zone's colour. None for a filter of several zones. */
    color?: string;
}

export interface MobileZoneTableProps {
    timeSlots: readonly TimeSlot[];
    settings: Settings;

    /** Whether the phone is on its side, where every zone shows and there are no filters. */
    isLandscape: boolean;

    /** The name of the filter picked, or null before one is. */
    filterName: string | null;
    onFilterChange: (name: string) => void;
}

export default function MobileZoneTable(props: MobileZoneTableProps) {
    const { timeSlots, settings, isLandscape, filterName, onFilterChange } = props;

    // The zones that were picked can be turned off since. Show all of them then.
    const filters = listFilters(settings.hiddenZones);
    const pickedFilter = isLandscape ? undefined : filters.find(({ name }) => name === filterName);
    const filter = pickedFilter ?? filters[0];

    // Full names are too wide for every station to fit, even on its side. The table then scrolls sideways in its box,
    // and a heading cannot stay in place on the page from inside a box that scrolls.
    const hasAbbreviations = settings.nameStyle === 'abbreviation';
    const isFitting = isLandscape && hasAbbreviations;
    const stationWidth = hasAbbreviations ? STATION_WIDTH : FULL_NAME_STATION_WIDTH;
    const tableWidth = TIME_WIDTH + filter.zones.length * (stationWidth + 2);

    // Tapping the filter that is on would turn it off. Ignore that, so one is always on.
    const chooseFilter = (_event: unknown, chosenName: string | null) => {
        if (chosenName !== null) {
            onFilterChange(chosenName);
        }
    };

    return (
        <>
            {!isLandscape && (
                <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size='small'
                    color='primary'
                    value={filter.name}
                    onChange={chooseFilter}
                    aria-label='Zones to show'
                    sx={{ mb: 1, bgcolor: 'background.paper' }}
                >
                    {filters.map(({ name, label, color }) => (
                        <ToggleButton key={name} value={name} sx={{ gap: 0.75, py: 0.5, whiteSpace: 'nowrap' }}>
                            {color && (
                                <Box aria-hidden sx={{ width: 10, height: 10, borderRadius: '2px', bgcolor: color }} />
                            )}
                            {label}
                        </ToggleButton>
                    ))}
                </ToggleButtonGroup>
            )}
            <Paper
                variant='outlined'
                sx={[
                    MOBILE_GRID_BOX,
                    !isLandscape && {
                        // The rows share the height left on the screen: all of it with a full sheet's time slots, less
                        // with fewer, so that a few rows are not huge. As grids, this and the container stretch the
                        // table to fill it.
                        display: 'grid',
                        flexGrow: Math.min(timeSlots.length / DEFAULT_TIME_SLOT_COUNT, 1),
                    },
                ]}
            >
                <TableContainer sx={[!isLandscape && { display: 'grid' }, isFitting && { overflow: 'visible' }]}>
                    <Table
                        size='small'
                        aria-label='Zone assignments by time slot'
                        sx={[
                            ZONE_TABLE_STYLES,
                            MOBILE_TABLE_STYLES,
                            isLandscape ? LANDSCAPE_ROWS : PORTRAIT_ROWS,
                            isFitting
                                ? FROZEN_HEADINGS
                                : {
                                      minWidth: tableWidth,
                                      '& th:first-of-type, & td:first-of-type': FROZEN_COLUMN,
                                  },
                            !isLandscape &&
                                hasAbbreviations && {
                                    [FOUR_STATIONS_SCREEN]: {
                                        minWidth: `min(${tableWidth}px, ${fitStations(filter.zones.length)})`,

                                        // The names keep the room they had.
                                        [`& .${tableCellClasses.body}`]: { px: 0 },
                                    },
                                },
                        ]}
                    >
                        <TableHead>
                            <TableRow>
                                <TableCell sx={{ width: TIME_WIDTH, bgcolor: TIME_SLOT_COLOR }}>Time</TableCell>
                                {filter.zones.map((key) => (
                                    <TableCell
                                        key={key}
                                        sx={[
                                            { bgcolor: findZoneColor(key) },
                                            key === 'yellow' && YELLOW_HEADING_SHADOW,
                                        ]}
                                    >
                                        {findZone(key).label}
                                    </TableCell>
                                ))}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {timeSlots.map((slot, slotIndex) => (
                                // oxlint-disable-next-line react/no-array-index-key -- time slots are only added and removed at the end, so the index is stable
                                <TableRow key={slotIndex}>
                                    <TableCell>
                                        <TimeSlotButton slot={slot} slotIndex={slotIndex} settings={settings} />
                                    </TableCell>
                                    {filter.zones.map((key) => (
                                        <TableCell key={key}>
                                            <AssignmentCell
                                                target={{ kind: 'zone', slotIndex, zone: key }}
                                                technicianIds={slot.assignments[key]}
                                                label={`${findZone(key).label}, time slot ${slotIndex + 1}`}
                                                isLead={key === 'cpwLead'}
                                            />
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </TableContainer>
            </Paper>
        </>
    );
}

/**
 * The width of a table that shows STATIONS_IN_VIEW of its stations at once, beside the times and the gaps around them.
 */
function fitStations(stationCount: number): string {
    const timeRoom = `${TIME_WIDTH + 4}px`;

    return `${timeRoom} + (100% - ${timeRoom}) * ${stationCount / STATIONS_IN_VIEW}`;
}

/**
 * All the zones, each zone with more than one station (Green and Blue), then the rest together.
 */
function listFilters(hiddenZones: readonly ZoneKey[]): ZoneFilter[] {
    const groups = listVisibleZoneGroups(hiddenZones);
    const allZones = groups.flatMap((group) => group.zones);
    const otherGroups = groups.filter((group) => !group.stationColor);

    const filters: ZoneFilter[] = [
        { name: 'All', label: `All (${allZones.length})`, zones: allZones },
        ...groups.filter((group) => group.stationColor).map((group) => createGroupFilter(group.label, group)),
    ];
    if (otherGroups.length === 1) {
        filters.push(createGroupFilter('Other', otherGroups[0]));
    } else if (otherGroups.length > 1) {
        filters.push({ name: 'Other', label: 'Other', zones: otherGroups.flatMap((group) => group.zones) });
    }

    return filters;
}

function createGroupFilter(name: string, { label, color, zones }: ZoneGroup): ZoneFilter {
    return { name, label: label.replace(' Zone', ''), color, zones };
}
