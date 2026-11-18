/**
 * What "Generate from schedule" goes by to work out a day: when the pharmacy closes for lunch, which shift is in charge
 * of its delivery and when that is due, and what is written under "When" for each task it gives out. A change counts
 * for the boards generated after it. A board already generated stays as it is.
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
import type { AutogenerationSettings, ClockFormat } from '@/lib/records';
import { formatClosingDueTime, GENERATED_TASKS, type GeneratedTask } from '@/lib/rotation';
import { DEFAULT_SETTINGS, TASK_RULE_HINTS } from '@/lib/settings';
import {
    ALL_TIMES,
    findClosingMinutes,
    findTime,
    findTimeAt,
    formatShortTime,
    formatTime,
    MINUTES_PER_DAY,
    MINUTES_PER_HOUR,
    type ClockTime,
} from '@/lib/times';

/** The delivery's times are whole hours, as the shifts are counted. */
const HOURS: readonly ClockTime[] = ALL_TIMES.filter((time) => time.minutes % MINUTES_PER_HOUR === 0);

/** Wide enough for the longest label, "Shift in charge starts at", and the longest time, "12:00 AM (midnight)". */
const FIELD_WIDTH = 200;

/** The tasks a schedule gives out, in the order the sheet prints them. */
const TASKS = [...GENERATED_TASKS].sort((a, b) => STANDARD_NOTES.indexOf(a.what) - STANDARD_NOTES.indexOf(b.what));

export default function Autogeneration() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const settings = usePharmacyState((state) => state.settings);
    const { clockFormat, autogeneration } = settings;
    const tasksLabelId = useId();

    const isDefault = JSON.stringify(autogeneration) === JSON.stringify(DEFAULT_SETTINGS.autogeneration);

    // What a task has under "When" by default: the time it is due, which follows the delivery's due time or the
    // pharmacy's closing time, or else a word.
    const deliveryDueTime = formatShortTime(autogeneration.deliveryEndTime, clockFormat);
    const closingDueTime = formatClosingDueTime(findClosingMinutes(settings), clockFormat);
    const findDefaultWhen = ({ what, due }: GeneratedTask): string => {
        switch (due) {
            case 'delivery':
                return deliveryDueTime;
            case 'closing':
                return closingDueTime;
            default:
                return DEFAULT_SETTINGS.autogeneration.tasks[what].when;
        }
    };

    const change = (changes: Partial<AutogenerationSettings>) => {
        pharmacy.updateSettings({ autogeneration: { ...autogeneration, ...changes } });
    };

    // A field that says the time its task is due keeps following that time. Anything else is the pharmacy's own
    // wording, an empty field too.
    const setWhen = (task: GeneratedTask, when: string) => {
        const isAutomatic = task.due !== 'none' && when === findDefaultWhen(task);

        change({ tasks: { ...autogeneration.tasks, [task.what]: { isAutomatic, when: isAutomatic ? '' : when } } });
    };

    const restoreDefaults = () => {
        pharmacy.updateSettings({ autogeneration: DEFAULT_SETTINGS.autogeneration });
        enqueueSnackbar('Defaults restored');
    };

    return (
        <Stack spacing={3}>
            <StretchFields
                name='Lunch closure'
                description='time slots are planned around the hours the pharmacy is closed.'
                isOn={autogeneration.hasLunch}
                startLabel='Closed for lunch'
                endLabel='Reopens'
                startTime={autogeneration.lunchStartTime}
                endTime={autogeneration.lunchEndTime}
                times={ALL_TIMES}
                clockFormat={clockFormat}
                onToggle={(hasLunch) => change({ hasLunch })}
                onChange={(lunchStartTime, lunchEndTime) => change({ lunchStartTime, lunchEndTime })}
            />
            <StretchFields
                name='Delivery'
                description="one technician is in charge of the day's delivery and takes no station until it is due."
                isOn={autogeneration.hasDelivery}
                startLabel='Shift in charge starts at'
                endLabel='Due time'
                startTime={autogeneration.deliveryStartTime}
                endTime={autogeneration.deliveryEndTime}
                times={HOURS}
                hasFixedEnd
                clockFormat={clockFormat}
                onToggle={(hasDelivery) => change({ hasDelivery })}
                onChange={(deliveryStartTime, deliveryEndTime) => change({ deliveryStartTime, deliveryEndTime })}
            />
            <Stack spacing={1.5}>
                <Stack spacing={0.5}>
                    <FormLabel id={tasksLabelId}>Task due times</FormLabel>
                    <Typography variant='body2' color='textSecondary'>
                        The text shown in the "When" column of "Other notes and priorities".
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
                    {TASKS.map((task) => {
                        const { isAutomatic, when } = autogeneration.tasks[task.what];
                        const defaultWhen = findDefaultWhen(task);

                        return (
                            <TextField
                                key={task.what}
                                size='small'
                                label={task.what}
                                value={isAutomatic ? defaultWhen : when}
                                placeholder={defaultWhen}
                                helperText={TASK_RULE_HINTS[task.rule]}
                                autoComplete='off'
                                disabled={task.rule === 'delivery' && !autogeneration.hasDelivery}
                                onChange={(event) => setWhen(task, event.target.value)}
                                // The label stays above the field, so an emptied one can show its placeholder.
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
                Restore defaults
            </Button>
        </Stack>
    );
}

interface StretchFieldsProps {
    /** What the switch turns on: 'Delivery'. */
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

    /** Whether the end stays where it is when the start moves. A due time does, and the end of lunch does not. */
    hasFixedEnd?: boolean;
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
    hasFixedEnd = false,
    clockFormat,
    onToggle,
    onChange,
}: StretchFieldsProps) {
    const startMinutes = readMinutes(startTime);
    const endMinutes = readMinutes(endTime);

    // A new start keeps the stretch as long as it was, as far as midnight. A fixed end stays where it is, while the
    // start is still before it.
    const moveStart = (movedStartTime: string) => {
        const movedStartMinutes = readMinutes(movedStartTime);
        const isEndKept = hasFixedEnd && endMinutes > movedStartMinutes;
        const movedEndMinutes = Math.min(movedStartMinutes + endMinutes - startMinutes, MINUTES_PER_DAY);

        onChange(movedStartTime, isEndKept ? endTime : findTimeAt(movedEndMinutes));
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
                    sx={{ width: FIELD_WIDTH }}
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
                    sx={{ width: FIELD_WIDTH }}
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
