/**
 * The start or the end of a time slot on a phone: the times to pick from, listed in the sheet itself. It is the list a
 * Select opens, without the Select, so nothing opens over the sheet. The arrow keys move through it, and typing a time
 * goes to it.
 */
import { MenuItem, MenuList, Stack, Typography } from '@mui/material';
import { IconCheck } from '@tabler/icons-react';
import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import type { ClockFormat } from '@/lib/records';
import { formatTime, formatTimeChoice, isTimeOffList, type ClockTime } from '@/lib/times';

/** Six and a half rows of an upright phone. The half row shows that the list goes on. */
const MOST_HEIGHT = 312;

export interface TimeListProps {
    /** The words above the list: 'Start'. */
    heading: string;

    /** The list's name for screen readers: 'Start of time slot 1'. */
    label: string;
    value: string;
    times: readonly ClockTime[];
    clockFormat: ClockFormat;
    onChange: (time: string) => void;
}

export default function TimeList({ heading, label, value, times, clockFormat, onChange }: TimeListProps) {
    const listRef = useRef<HTMLUListElement>(null);
    const chosenRef = useRef<HTMLLIElement>(null);

    // Shows the chosen time when the sheet opens, and again when picking a start sets the end. Only the list scrolls:
    // scrollIntoView would move the sheet and the page too.
    useEffect(() => {
        const list = listRef.current;
        const chosen = chosenRef.current;
        if (!list || !chosen) {
            return;
        }

        const top = chosen.offsetTop - list.scrollTop;
        const isInView = top >= 0 && top + chosen.offsetHeight <= list.clientHeight;
        if (!isInView) {
            list.scrollTop = chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2;
        }
    }, [value]);

    const describeChoice = (time: string) => ({
        isChosen: time === value,
        chosenRef,
        onChoose: () => {
            // A tap on the time already chosen changes nothing. Setting a start again could set the end.
            if (time !== value) {
                onChange(time);
            }
        },
    });

    return (
        <Stack sx={{ flex: 1, minWidth: 0 }}>
            <Typography aria-hidden variant='caption' color='textSecondary' sx={{ mb: 0.5, fontWeight: 700 }}>
                {heading}
            </Typography>
            <MenuList
                ref={listRef}
                role='listbox'
                aria-label={label}
                disableListWrap
                disablePadding
                sx={{
                    minHeight: 0,
                    maxHeight: MOST_HEIGHT,
                    overflowY: 'auto',

                    // At its end the list stops, and does not scroll what is behind it.
                    overscrollBehavior: 'contain',
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                }}
            >
                <TimeChoice {...describeChoice('')}>
                    <em>No time</em>
                </TimeChoice>
                {isTimeOffList(value, times) && (
                    <TimeChoice {...describeChoice(value)}>{formatTimeChoice(value, times, clockFormat)}</TimeChoice>
                )}
                {times.map((time) => (
                    <TimeChoice key={time.value} {...describeChoice(time.value)}>
                        {formatTime(time.value, clockFormat)}
                    </TimeChoice>
                ))}
            </MenuList>
        </Stack>
    );
}

interface TimeChoiceProps {
    isChosen: boolean;

    /** Points to the chosen row, for the list to scroll to. */
    chosenRef: Ref<HTMLLIElement>;
    children: ReactNode;
    onChoose: () => void;
}

function TimeChoice({ isChosen, chosenRef, children, onChoose }: TimeChoiceProps) {
    return (
        <MenuItem
            ref={isChosen ? chosenRef : undefined}
            role='option'
            aria-selected={isChosen}
            selected={isChosen}
            onClick={onChoose}
            sx={{
                justifyContent: 'space-between',
                color: isChosen ? 'primary.main' : undefined,
                fontWeight: isChosen ? 700 : undefined,
            }}
        >
            <span>{children}</span>
            {isChosen && <IconCheck size={18} />}
        </MenuItem>
    );
}
