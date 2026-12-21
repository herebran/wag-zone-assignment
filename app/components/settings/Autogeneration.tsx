/**
 * What "Generate from schedule" goes by to work out a day: when the pharmacy closes for lunch, which shift is in charge
 * of its delivery and when that is due, whether an earlier shift can have it, when each task it gives out is due, and
 * whether PCP goes to everyone.
 * A change counts for the boards generated after it. A board already generated stays as it is.
 */
import {
    Box,
    Button,
    Checkbox,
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
import { useId, type ReactNode } from 'react';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { STANDARD_NOTES } from '@/lib/board';
import type { AutogenerationSettings, ClockFormat, TaskSettings } from '@/lib/records';
import { GENERATED_TASKS, type GeneratedTask } from '@/lib/rotation';
import {
    DEFAULT_SETTINGS,
    describeBeforeClosing,
    EVERYONE_HINT,
    MINUTES_BEFORE_CLOSING,
    TASK_RULE_HINTS,
} from '@/lib/settings';
import {
    ALL_TIMES,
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

/** Wide enough for the longest label, "Delivery tech shift start", and the longest time, "12:00 AM (midnight)". */
const FIELD_WIDTH = 200;

/** Wide enough for the longest due time, "30 minutes before closing". */
const DUE_WIDTH = 250;

/** Wide enough for the longest example an empty text shows, "e.g., 12:45 AM or Opening". */
const TEXT_MIN_WIDTH = 230;

/** The tasks a schedule gives out, in the order the sheet prints them. */
const TASKS = [...GENERATED_TASKS].sort((a, b) => STANDARD_NOTES.indexOf(a.what) - STANDARD_NOTES.indexOf(b.what));

export default function Autogeneration() {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const clockFormat = usePharmacyState((state) => state.settings.clockFormat);
    const autogeneration = usePharmacyState((state) => state.settings.autogeneration);

    // A 24-hour pharmacy closes at the midnight that ends the day.
    const closeTime = usePharmacyState(({ settings }) => (settings.isOpenAllDay ? '24:00' : settings.closeTime));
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
                description='Skip scheduling time slots while the pharmacy is closed.'
                isOn={autogeneration.hasLunch}
                startLabel='Closes at'
                endLabel='Reopens at'
                startTime={autogeneration.lunchStartTime}
                endTime={autogeneration.lunchEndTime}
                times={ALL_TIMES}
                clockFormat={clockFormat}
                onToggle={(hasLunch) => change({ hasLunch })}
                onChange={(lunchStartTime, lunchEndTime) => change({ lunchStartTime, lunchEndTime })}
            />
            <StretchFields
                name='Delivery'
                description='Keep one technician off regular workflow to handle delivery until the due time.'
                isOn={autogeneration.hasDelivery}
                startLabel='Delivery tech shift start'
                endLabel='Delivery due time'
                startTime={autogeneration.deliveryStartTime}
                endTime={autogeneration.deliveryEndTime}
                times={HOURS}
                hasFixedEnd
                clockFormat={clockFormat}
                onToggle={(hasDelivery) => change({ hasDelivery })}
                onChange={(deliveryStartTime, deliveryEndTime) => change({ deliveryStartTime, deliveryEndTime })}
            >
                <FormControlLabel
                    disableTypography
                    disabled={!autogeneration.hasDelivery}
                    control={
                        <Checkbox
                            checked={autogeneration.canEarlierShiftsTakeDelivery}
                            onChange={(event) => change({ canEarlierShiftsTakeDelivery: event.target.checked })}
                        />
                    }
                    label={
                        <Stack component='span'>
                            <Typography
                                variant='body2'
                                component='span'
                                color={autogeneration.hasDelivery ? 'textPrimary' : 'textDisabled'}
                            >
                                Include earlier shifts
                            </Typography>
                            <Typography
                                variant='body2'
                                component='span'
                                color={autogeneration.hasDelivery ? 'textSecondary' : 'textDisabled'}
                            >
                                {describeDeliveryShifts(autogeneration, clockFormat)}
                            </Typography>
                        </Stack>
                    }
                />
            </StretchFields>
            <Stack spacing={1.5}>
                <Stack spacing={0.5}>
                    <FormLabel id={tasksLabelId}>Task due times</FormLabel>
                    <Typography variant='body2' color='textSecondary'>
                        Shown in the "When" column under "Other notes and priorities." Relative times adjust to each
                        day's hours (e.g., 8 PM).
                    </Typography>
                </Stack>
                <Box
                    role='group'
                    aria-labelledby={tasksLabelId}
                    sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: 2 }}
                >
                    {TASKS.map((task) => {
                        const isPcp = task.what === 'PCP';

                        return (
                            <TaskFields
                                key={task.what}
                                task={task}
                                settings={autogeneration.tasks[task.what]}
                                hint={isPcp && autogeneration.isPcpForEveryone ? EVERYONE_HINT : undefined}
                                closingTime={formatShortTime(closeTime, clockFormat)}
                                isDisabled={task.rule === 'delivery' && !autogeneration.hasDelivery}
                                onChange={(settings) =>
                                    change({ tasks: { ...autogeneration.tasks, [task.what]: settings } })
                                }
                            >
                                {isPcp && (
                                    <FormControlLabel
                                        label='Assign to all'
                                        control={
                                            <Checkbox
                                                size='small'
                                                checked={autogeneration.isPcpForEveryone}
                                                onChange={(event) => change({ isPcpForEveryone: event.target.checked })}
                                            />
                                        }
                                        slotProps={{ typography: { variant: 'body2' } }}
                                    />
                                )}
                            </TaskFields>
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
                Reset to defaults
            </Button>
        </Stack>
    );
}

/**
 * Who can have the delivery, with its own times. Ticked: "Technicians starting at or before 12:00 PM (and staying
 * through 4:00 PM) rotate." Without the box, someone in at the shift start has it even if they leave before it is due.
 */
function describeDeliveryShifts(autogeneration: AutogenerationSettings, clockFormat: ClockFormat): string {
    const shiftStart = formatTime(autogeneration.deliveryStartTime, clockFormat);
    if (!autogeneration.canEarlierShiftsTakeDelivery) {
        return `Only technicians starting at ${shiftStart} are eligible.`;
    }

    const dueTime = formatTime(autogeneration.deliveryEndTime, clockFormat);
    return `Technicians starting at or before ${shiftStart} (and staying through ${dueTime}) rotate.`;
}

interface TaskFieldsProps {
    task: GeneratedTask;
    settings: TaskSettings;

    /** Who it goes to, where that is not its rule's: PCP for everyone. */
    hint?: string;

    /** When the pharmacy closes, as a board writes it: "10 PM". The example an empty text shows. */
    closingTime: string;
    isDisabled: boolean;
    onChange: (settings: TaskSettings) => void;

    /** More choices about it, under the hint. */
    children?: ReactNode;
}

/**
 * When one task is due: a time picked from a list, or the pharmacy's own text, typed beside the list.
 */
function TaskFields({ task, settings, hint, closingTime, isDisabled, onChange, children }: TaskFieldsProps) {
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
                    <MenuItem value='text'>Custom</MenuItem>
                </TextField>
                {settings.due === 'text' && (
                    <TextField
                        size='small'
                        label='Display label'
                        value={settings.when}
                        placeholder={`e.g., ${closingTime} or Opening`}
                        autoComplete='off'
                        disabled={isDisabled}
                        onChange={(event) => onChange({ due: 'text', when: event.target.value })}
                        slotProps={{
                            // Up on the border while empty too, like the list's, so the example shows.
                            inputLabel: { shrink: true },
                            htmlInput: { 'aria-label': `${task.what} display label` },
                        }}
                        sx={{ flex: 1, minWidth: TEXT_MIN_WIDTH, maxWidth: DUE_WIDTH }}
                    />
                )}
            </Stack>
            {/* Under both fields, so the text stays next to its list on a narrow screen. */}
            <FormHelperText id={hintId} variant='outlined' disabled={isDisabled}>
                {hint ?? TASK_RULE_HINTS[task.rule]}
            </FormHelperText>
            {children}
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

    /** More choices about it, under its times. */
    children?: ReactNode;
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
    children,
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
                disableTypography
                control={<Switch checked={isOn} onChange={(event) => onToggle(event.target.checked)} />}
                label={
                    <Stack component='span'>
                        <Typography variant='body2' component='span' sx={{ fontWeight: 700 }}>
                            {name}
                        </Typography>
                        <Typography variant='body2' component='span'>
                            {description}
                        </Typography>
                    </Stack>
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
            {children}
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
