/**
 * What "Generate from schedule" goes by to work out a day: when the pharmacy closes for lunch, when its delivery
 * arrives and is put away, and what is written under "When" for each task it gives out. A change counts for the boards
 * generated after it. A board already generated stays as it is.
 */
import {
    Box,
    Button,
    FormControlLabel,
    FormLabel,
    MenuItem,
    Stack,
    Switch,
    TextField,
    Typography,
} from '@mui/material';
import { IconRestore } from '@tabler/icons-react';
import { useSnackbar } from 'notistack';
import { useId } from 'react';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { STANDARD_NOTES } from '@/lib/board';
import type { AutogenerationSettings, ClockFormat, TaskName } from '@/lib/records';
import { GENERATED_TASKS } from '@/lib/rotation';
import { DEFAULT_SETTINGS, TASK_RULE_HINTS } from '@/lib/settings';
import {
    ALL_TIMES,
    findTime,
    findTimeAt,
    formatTime,
    formatTimeRange,
    MINUTES_PER_DAY,
    MINUTES_PER_HOUR,
    type ClockTime,
} from '@/lib/times';

/** The delivery is counted in whole hours, as the shifts are. */
const HOURS: readonly ClockTime[] = ALL_TIMES.filter((time) => time.minutes % MINUTES_PER_HOUR === 0);

/** The tasks a schedule gives out, in the order the sheet prints them. */
const TASKS = [...GENERATED_TASKS].sort((a, b) => STANDARD_NOTES.indexOf(a.what) - STANDARD_NOTES.indexOf(b.what));

export default function Autogeneration() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const clockFormat = usePharmacyState((state) => state.settings.clockFormat);
    const autogeneration = usePharmacyState((state) => state.settings.autogeneration);
    const tasksLabelId = useId();

    const isDefault = JSON.stringify(autogeneration) === JSON.stringify(DEFAULT_SETTINGS.autogeneration);
    const deliveryHours = formatTimeRange(
        autogeneration.deliveryStartTime,
        autogeneration.deliveryEndTime,
        clockFormat,
        true
    );

    const change = (changes: Partial<AutogenerationSettings>) => {
        pharmacy.updateSettings({ autogeneration: { ...autogeneration, ...changes } });
    };

    const setWhen = (what: TaskName, when: string) => {
        change({ tasks: { ...autogeneration.tasks, [what]: { when } } });
    };

    const restoreDefaults = () => {
        pharmacy.updateSettings({ autogeneration: DEFAULT_SETTINGS.autogeneration });
        enqueueSnackbar('Defaults restored');
    };

    return (
        <Stack spacing={3}>
            <StretchFields
                name='Lunch'
                description='the pharmacy closes for it. No time slot runs through lunch, and the one before it is written up to its end.'
                isOn={autogeneration.hasLunch}
                startLabel='Lunch starts'
                endLabel='Lunch ends'
                startTime={autogeneration.lunchStartTime}
                endTime={autogeneration.lunchEndTime}
                times={ALL_TIMES}
                clockFormat={clockFormat}
                onToggle={(hasLunch) => change({ hasLunch })}
                onChange={(lunchStartTime, lunchEndTime) => change({ lunchStartTime, lunchEndTime })}
            />
            <StretchFields
                name='Delivery'
                description='one of the technicians who start when it arrives puts it away. They are given no station until it is put away, or until an hour before that on a day when a time slot starts then.'
                isOn={autogeneration.hasDelivery}
                startLabel='Delivery arrives'
                endLabel='Put away by'
                startTime={autogeneration.deliveryStartTime}
                endTime={autogeneration.deliveryEndTime}
                times={HOURS}
                clockFormat={clockFormat}
                onToggle={(hasDelivery) => change({ hasDelivery })}
                onChange={(deliveryStartTime, deliveryEndTime) => change({ deliveryStartTime, deliveryEndTime })}
            />
            <Stack spacing={1.5}>
                <Stack spacing={0.5}>
                    <FormLabel id={tasksLabelId}>Other notes and priorities: When/Due</FormLabel>
                    <Typography variant='body2' color='textSecondary'>
                        What is written under When for each task the schedule gives out. A field left empty writes
                        nothing, but for the delivery's two tasks, which then get the hours of the delivery.
                    </Typography>
                </Stack>
                <Box
                    role='group'
                    aria-labelledby={tasksLabelId}
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
                        gap: 2,
                    }}
                >
                    {TASKS.map(({ what, rule }) => {
                        const isDelivery = rule === 'delivery';

                        return (
                            <TextField
                                key={what}
                                size='small'
                                label={what}
                                value={autogeneration.tasks[what].when}
                                placeholder={isDelivery ? deliveryHours : 'Left blank'}
                                helperText={TASK_RULE_HINTS[rule]}
                                autoComplete='off'
                                disabled={isDelivery && !autogeneration.hasDelivery}
                                onChange={(event) => setWhen(what, event.target.value)}
                                // The label stays above the field, so an empty one shows what it will write.
                                slotProps={{ inputLabel: { shrink: true } }}
                            />
                        );
                    })}
                </Box>
            </Stack>
            <Button
                variant='outlined'
                size='small'
                startIcon={<IconRestore />}
                disabled={isDefault}
                onClick={restoreDefaults}
                sx={{ alignSelf: 'flex-start' }}
            >
                Restore the defaults
            </Button>
        </Stack>
    );
}

interface StretchFieldsProps {
    /** What the switch turns on: 'Lunch'. */
    name: string;

    /** What that means for the boards, after the name and a colon. */
    description: string;
    isOn: boolean;
    startLabel: string;
    endLabel: string;
    startTime: string;
    endTime: string;

    /** The times to pick from. */
    times: readonly ClockTime[];
    clockFormat: ClockFormat;
    onToggle: (isOn: boolean) => void;
    onChange: (startTime: string, endTime: string) => void;
}

/**
 * A part of the day the pharmacy sets for itself: a switch for whether it has one, and when it starts and ends. The end
 * is always after the start.
 */
function StretchFields({
    name,
    description,
    isOn,
    startLabel,
    endLabel,
    startTime,
    endTime,
    times,
    clockFormat,
    onToggle,
    onChange,
}: StretchFieldsProps) {
    const startMinutes = readMinutes(startTime);

    // A new start keeps the stretch as long as it was, as far as midnight.
    const moveStart = (movedStartTime: string) => {
        const length = readMinutes(endTime) - startMinutes;
        const endMinutes = Math.min(readMinutes(movedStartTime) + length, MINUTES_PER_DAY);

        onChange(movedStartTime, findTimeAt(endMinutes));
    };

    return (
        <Stack spacing={1.5}>
            <FormControlLabel
                control={<Switch checked={isOn} onChange={(event) => onToggle(event.target.checked)} />}
                label={
                    <Typography variant='body2'>
                        <strong>{name}</strong>: {description}
                    </Typography>
                }
            />
            <Stack direction='row' spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                <TextField
                    select
                    size='small'
                    label={startLabel}
                    value={startTime}
                    disabled={!isOn}
                    onChange={(event) => moveStart(event.target.value)}
                    sx={{ width: 170 }}
                >
                    {listChoices(times, startTime, (time) => time.minutes < MINUTES_PER_DAY).map((time) => (
                        <MenuItem key={time.value} value={time.value}>
                            {formatTime(time.value, clockFormat)}
                        </MenuItem>
                    ))}
                </TextField>
                <TextField
                    select
                    size='small'
                    label={endLabel}
                    value={endTime}
                    disabled={!isOn}
                    onChange={(event) => onChange(startTime, event.target.value)}
                    sx={{ width: 190 }}
                >
                    {listChoices(times, endTime, (time) => time.minutes > startMinutes).map((time) => (
                        <MenuItem key={time.value} value={time.value}>
                            {formatTime(time.value, clockFormat)}
                            {time.value === '24:00' && ' (midnight)'}
                        </MenuItem>
                    ))}
                </TextField>
            </Stack>
        </Stack>
    );
}

function readMinutes(time: string): number {
    return findTime(time)?.minutes ?? 0;
}

/**
 * The times to pick one end of a stretch from, earliest first. The time it has now is always among them: a backup can
 * bring one the list does not offer.
 */
function listChoices(
    times: readonly ClockTime[],
    currentTime: string,
    isOffered: (time: ClockTime) => boolean
): ClockTime[] {
    return ALL_TIMES.filter((time) => time.value === currentTime || (times.includes(time) && isOffered(time)));
}
