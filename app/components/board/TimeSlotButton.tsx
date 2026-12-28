/**
 * A time slot's start and end on a phone, one above the other. They are one button, which opens a sheet with a list for
 * each.
 */
import { Box, ButtonBase, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import TimeSelect from '@/components/board/TimeSelect';
import BottomSheet from '@/components/elements/BottomSheet';
import usePharmacy from '@/hooks/usePharmacy';
import { setSlotTime } from '@/lib/board';
import type { Settings, TimeSlot } from '@/lib/records';
import { formatShortTime, formatTimeRange, listOfferedTimes } from '@/lib/times';
import { FIXED_WIDTH_FONT } from '@/theme';

type SlotEdge = 'startTime' | 'endTime';

const EDGES: readonly { edge: SlotEdge; name: string }[] = [
    { edge: 'startTime', name: 'Start' },
    { edge: 'endTime', name: 'End' },
];

export interface TimeSlotButtonProps {
    slot: TimeSlot;
    slotIndex: number;
    settings: Settings;
}

export default function TimeSlotButton({ slot, slotIndex, settings }: TimeSlotButtonProps) {
    const pharmacy = usePharmacy();
    const [isOpen, setIsOpen] = useState(false);

    const { clockFormat, timeStepMinutes } = settings;
    const slotName = `time slot ${slotIndex + 1}`;
    const timeRange = formatTimeRange(slot.startTime, slot.endTime, clockFormat, true);
    const times = listOfferedTimes(settings);

    const setTime = (edge: SlotEdge, time: string) => {
        pharmacy.changeBoard((board) => setSlotTime(board, slotIndex, edge, time, { times, timeStepMinutes }));
    };

    return (
        <>
            <ButtonBase
                aria-haspopup='dialog'
                aria-label={timeRange ? `Time slot ${slotIndex + 1}: ${timeRange}` : `Set the time of ${slotName}`}
                onClick={() => setIsOpen(true)}
                sx={{
                    // Reach over the whole table cell.
                    position: 'static',
                    '&::after': { content: '""', position: 'absolute', inset: 0 },
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    fontFamily: FIXED_WIDTH_FONT,
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    lineHeight: 1.35,
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                }}
            >
                {EDGES.map(({ edge, name }) => (
                    <Box
                        key={edge}
                        component='span'
                        sx={{
                            display: 'block',
                            color: slot[edge] ? 'text.primary' : 'text.disabled',
                            fontWeight: slot[edge] ? 700 : 400,
                        }}
                    >
                        {formatShortTime(slot[edge], clockFormat) || name}
                    </Box>
                ))}
            </ButtonBase>
            <BottomSheet isOpen={isOpen} title={`Time slot ${slotIndex + 1}`} onClose={() => setIsOpen(false)}>
                <Stack direction='row' spacing={2} sx={{ py: 1 }}>
                    {EDGES.map(({ edge, name }) => (
                        <Box key={edge} sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant='body2' color='textSecondary' sx={{ mb: 0.5 }}>
                                {name}
                            </Typography>
                            <TimeSelect
                                isLarge
                                label={`${name} of ${slotName}`}
                                placeholder={name}
                                value={slot[edge]}
                                times={times}
                                clockFormat={clockFormat}
                                onChange={(time) => setTime(edge, time)}
                            />
                        </Box>
                    ))}
                </Stack>
            </BottomSheet>
        </>
    );
}
