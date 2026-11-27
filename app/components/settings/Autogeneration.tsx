/**
 * What "Generate from schedule" goes by to work out a day: when the pharmacy closes for lunch, which shift is in charge
 * of its delivery and when that is due, and when each task it gives out is due. A change counts for the boards
 * generated after it. A board already generated stays as it is.
 */
import {
    Box,
    Button,
    FormControlLabel,
    FormHelperText,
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
import type { AutogenerationSettings, ClockFormat, TaskSettings } from '@/lib/records';
import { GENERATED_TASKS, type GeneratedTask } from '@/lib/rotation';
import { DEFAULT_SETTINGS, describeBeforeClosing, MINUTES_BEFORE_CLOSING, TASK_RULE_HINTS } from '@/lib/settings';
import {
    ALL_TIMES,
    findTime,
    findTimeAt,
    formatTime,
    MINUTES_PER_DAY,
    MINUTES_PER_HOUR,
    type ClockTime,
} from '@/lib/times';

/** The delivery's times are whole hours, as the shifts are counted. */
const HOURS: readonly ClockTime[] = ALL_TIMES.filter((time) => time.minutes % MINUTES_PER_HOUR === 0);

/** Wide enough for the longest label, "Shift in charge starts at", and the longest time, "12:00 AM (midnight)". */
const FIELD_WIDTH = 200;

/** Wide enough for the longest due time, "30 minutes before closing". */
const DUE_WIDTH = 250;

/** The tasks a schedule gives out, in the order the sheet prints them. */
const TASKS = [...GENERATED_TASKS].sort((a, b) => STANDARD_NOTES.indexOf(a.what) - STANDARD_NOTES.indexOf(b.what));

export default function Autogeneration() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const clockFormat = usePharmacyState((state) => state.settings.clockFormat);
    const autogeneration = usePharmacyState((state) => state.settings.autogeneration);
    const tasksLabelId = useId();

    const isDefault = JSON.stringify(autogeneration) === JSON.stringify(DEFAULT_SETTINGS.autogeneration);

    const change = (changes: Partial<AutogenerationSettings>) => {
        pharmacy.updateSettings({ autogeneration: { ...autogeneration, ...changes } });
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
                        Shown in the "When" column of "Other notes and priorities". Times are worked out for each day
                        and written like "8 PM".
                    </Typography>
                </Stack>
                <Box
                    role='group'
                    aria-labelledby={tasksLabelId}
                    sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: 2 }}
                >
                    {TASKS.map((task) => (
                        <TaskFields
                            key={task.what}
                            task={task}
                            settings={autogeneration.tasks[task.what]}
                            isDisabled={task.rule === 'delivery' && !autogeneration.hasDelivery}
                            onChange={(settings) =>
                                change({ tasks: { ...autogeneration.tasks, [task.what]: settings } })
                            }
                        />
                    ))}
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

interface TaskFieldsProps {
    task: GeneratedTask;
    settings: TaskSettings;
    isDisabled: boolean;
    onChange: (settings: TaskSettings) => void;
}

/**
 * When one task is due: a time picked from a list, or the pharmacy's own text, typed beside the list.
 */
function TaskFields({ task, settings, isDisabled, onChange }: TaskFieldsProps) {
    const hintId = useId();

    // What the list holds for a time before closing is its minutes.
    const chosen = settings.due === 'closing' ? String(settings.minutesBeforeClosing) : settings.due;

    // A custom text starts as the text the task has by default, where it has one: "Opening".
    const defaults = DEFAULT_SETTINGS.autogeneration.tasks[task.what];
    const choose = (choice: string) => {
        if (choice === 'delivery') {
            onChange({ due: 'delivery' });
        } else if (choice === 'text') {
            onChange({ due: 'text', when: defaults.due === 'text' ? defaults.when : '' });
        } else {
            onChange({ due: 'closing', minutesBeforeClosing: Number(choice) });
        }
    };

    return (
        <Stack>
            <Stack direction='row' spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                <TextField
                    select
                    size='small'
                    label={task.what}
                    value={chosen}
                    disabled={isDisabled}
                    onChange={(event) => choose(event.target.value)}
                    slotProps={{ select: { SelectDisplayProps: { 'aria-describedby': hintId } } }}
                    sx={{ width: DUE_WIDTH }}
                >
                    {task.rule === 'delivery' && <MenuItem value='delivery'>Delivery due time</MenuItem>}
                    {MINUTES_BEFORE_CLOSING.map((minutes) => (
                        <MenuItem key={minutes} value={String(minutes)}>
                            {describeBeforeClosing(minutes)}
                        </MenuItem>
                    ))}
                    <MenuItem value='text'>Custom text</MenuItem>
                </TextField>
                {settings.due === 'text' && (
                    <TextField
                        size='small'
                        value={settings.when}
                        placeholder='Text to show'
                        autoComplete='off'
                        disabled={isDisabled}
                        onChange={(event) => onChange({ due: 'text', when: event.target.value })}
                        slotProps={{ htmlInput: { 'aria-label': `${task.what} custom text` } }}
                        sx={{ flex: 1, minWidth: 140, maxWidth: DUE_WIDTH }}
                    />
                )}
            </Stack>
            {/* Under both fields, so the text stays next to its list on a narrow screen. */}
            <FormHelperText id={hintId} variant='outlined' disabled={isDisabled}>
                {TASK_RULE_HINTS[task.rule]}
            </FormHelperText>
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
