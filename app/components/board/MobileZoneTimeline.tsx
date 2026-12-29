/**
 * The zone grid on a phone held sideways, turned on its side too: a row for each station and the day running from left
 * to right, so every zone shows at once. The sheet's eight time slots fit without scrolling. More scroll sideways, and
 * the stations' names stay in place.
 */
import {
    Paper,
    Table,
    TableBody,
    TableCell,
    tableCellClasses,
    TableContainer,
    TableHead,
    TableRow,
} from '@mui/material';
import AssignmentCell from '@/components/board/AssignmentCell';
import {
    FROZEN_COLUMN,
    MOBILE_GRID_BOX,
    MOBILE_TABLE_STYLES,
    YELLOW_HEADING_SHADOW,
    ZONE_TABLE_STYLES,
} from '@/components/board/sheetStyles';
import TimeSlotButton from '@/components/board/TimeSlotButton';
import type { Settings, TimeSlot } from '@/lib/records';
import { findZoneColor, listVisibleZones, TIME_SLOT_COLOR } from '@/lib/zones';
import { SHEET_COLORS } from '@/theme';

const ZONE_WIDTH = 92;

/** The narrowest a time slot gets: room for "10:30 AM", or for most of a full name when the board writes those. */
const SLOT_WIDTH = 70;
const FULL_NAME_SLOT_WIDTH = 104;

export interface MobileZoneTimelineProps {
    timeSlots: readonly TimeSlot[];
    settings: Settings;
}

export default function MobileZoneTimeline({ timeSlots, settings }: MobileZoneTimelineProps) {
    const slotWidth = settings.nameStyle === 'abbreviation' ? SLOT_WIDTH : FULL_NAME_SLOT_WIDTH;

    return (
        <Paper variant='outlined' sx={MOBILE_GRID_BOX}>
            <TableContainer>
                <Table
                    size='small'
                    aria-label='Zone assignments by zone'
                    sx={[
                        ZONE_TABLE_STYLES,
                        MOBILE_TABLE_STYLES,
                        {
                            minWidth: ZONE_WIDTH + timeSlots.length * (slotWidth + 2),
                            '& th:first-of-type': FROZEN_COLUMN,
                            [`& .${tableCellClasses.body}`]: { height: 32, py: 0.25 },

                            // The shared styles shade the first cell of a row as the times. Here it is a station.
                            '& tbody td:first-of-type': { bgcolor: SHEET_COLORS.cell },
                            '& tbody tr:nth-of-type(even) td:first-of-type': { bgcolor: SHEET_COLORS.alternateCell },
                        },
                    ]}
                >
                    <TableHead>
                        <TableRow>
                            <TableCell sx={{ width: ZONE_WIDTH, bgcolor: TIME_SLOT_COLOR }}>Zone</TableCell>
                            {timeSlots.map((slot, slotIndex) => (
                                // oxlint-disable-next-line react/no-array-index-key -- time slots are only added and removed at the end, so the index is stable
                                <TableCell key={slotIndex} sx={{ bgcolor: SHEET_COLORS.timeCell }}>
                                    <TimeSlotButton slot={slot} slotIndex={slotIndex} settings={settings} />
                                </TableCell>
                            ))}
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {listVisibleZones(settings.hiddenZones).map((zone) => (
                            <TableRow key={zone.key}>
                                <TableCell
                                    variant='head'
                                    component='th'
                                    scope='row'
                                    sx={[
                                        { bgcolor: findZoneColor(zone.key) },
                                        zone.key === 'yellow' && YELLOW_HEADING_SHADOW,
                                    ]}
                                >
                                    {zone.label}
                                </TableCell>
                                {timeSlots.map((slot, slotIndex) => (
                                    // oxlint-disable-next-line react/no-array-index-key -- time slots are only added and removed at the end, so the index is stable
                                    <TableCell key={slotIndex}>
                                        <AssignmentCell
                                            target={{ kind: 'zone', slotIndex, zone: zone.key }}
                                            technicianIds={slot.assignments[zone.key]}
                                            label={`${zone.label}, time slot ${slotIndex + 1}`}
                                            isLead={zone.key === 'cpwLead'}
                                        />
                                    </TableCell>
                                ))}
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>
        </Paper>
    );
}
