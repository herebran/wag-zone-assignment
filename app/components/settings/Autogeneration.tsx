/**
 * What "Generate from schedule" goes by to work out a day: when the pharmacy closes for lunch, which shift is in charge
 * of its delivery and when that is due, whether an earlier shift can have it, and when each task it gives out is due
 * and who it goes to.
 * A change counts for the boards generated after it. A board already generated stays as it is.
 */
import {
    Box,
    Checkbox,
    Divider,
    FormControlLabel,
    inputBaseClasses,
    MenuItem,
    Paper,
    selectClasses,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField,
    Typography,
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { useId, type ReactNode } from 'react';
import SettingSwitch from '@/components/elements/SettingSwitch';
import { END_FIELD, START_FIELD, TIME_FIELDS_ROW } from '@/components/settings/timeFieldStyles';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { STANDARD_NOTES } from '@/lib/board';
import type { AutogenerationSettings, ClockFormat, TaskAssignee, TaskName, TaskSettings } from '@/lib/records';
import { GENERATED_TASKS } from '@/lib/rotation';
import { DEFAULT_SETTINGS, describeBeforeClosing, MINUTES_BEFORE_CLOSING, TASK_ASSIGNEES } from '@/lib/settings';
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
import { SHEET_COLORS } from '@/theme';

/** The delivery's times are whole hours, as the shifts are counted. */
const HOURS: readonly ClockTime[] = ALL_TIMES.filter((time) => time.minutes % MINUTES_PER_HOUR === 0);

/** Wide enough for the longest label, "Delivery tech shift start", and the longest time, "12:00 AM (midnight)". */
const FIELD_WIDTH = 200;

/** Wide enough for the longest due time, "30 minutes before closing". */
const DUE_WIDTH = 250;

/** Wide enough for the longest example an empty text shows, "e.g., 12:45 AM or Opening". */
const TEXT_WIDTH = 230;

/** Wide enough for the longest choice of who, "All technicians on shift". */
const ASSIGNEE_WIDTH = 250;

/**
 * The tasks' table scrolls sideways on a screen too narrow for its fields. On an upright phone it has no least width: a
 * task's fields are one above the other.
 */
const TASKS_MIN_WIDTH = 860;

/** The tasks' names on an upright phone: room for "WCB/CMD", the longest word in them. The lists get the rest. */
const NARROW_TASK_WIDTH = 82;

/**
 * A task's lists on an upright phone. A choice too long for one line goes on to a second, so none is cut off. The
 * doubled `&&` outranks the padding Material UI gives a list.
 */
const NARROW_LIST = {
    width: '100%',
    [`&& .${selectClasses.select}.${inputBaseClasses.input}`]: {
        pr: 3.25,
        fontSize: '0.9375rem',
        whiteSpace: 'normal',
    },
} satisfies SxProps<Theme>;

/** The grey of the tasks' table head and of the lines under it, as the board's own tables have it. */
const TASKS_SHADE = SHEET_COLORS.labelCell;

/** The tasks a schedule gives out, in the order the sheet prints them. */
const TASKS = [...GENERATED_TASKS].sort((a, b) => STANDARD_NOTES.indexOf(a) - STANDARD_NOTES.indexOf(b));

/** Under the tasks: what the choices of who that are not plain from their names do. */
const ASSIGNEE_NOTES: readonly { term: string; text: string }[] = [
    {
        term: 'Split across technicians',
        text: "divides the day's technicians evenly across all tasks with this setting, so each technician gets one.",
    },
    {
        term: '1, 2, or 3 technicians',
        text: 'picks technicians with the fewest tasks that day, spread from earliest to latest shift.',
    },
    {
        term: 'All technicians on shift',
        text: 'assigns every scheduled technician for that day (pharmacists excluded) and displays as "All".',
    },
];

export default function Autogeneration() {
    const pharmacy = usePharmacy();
    const clockFormat = usePharmacyState((state) => state.settings.clockFormat);
    const autogeneration = usePharmacyState((state) => state.settings.autogeneration);

    // A 24-hour pharmacy closes at the midnight that ends the day.
    const closeTime = usePharmacyState(({ settings }) => (settings.isOpenAllDay ? '24:00' : settings.closeTime));
    const tasksLabelId = useId();
    const isNarrow = useMobileLayout() === 'portrait';

    const change = (changes: Partial<AutogenerationSettings>) => {
        pharmacy.updateSettings({ autogeneration: { ...autogeneration, ...changes } });
    };

    return (
        <Stack spacing={3} divider={<Divider />}>
            {/* Side by side where there is room. The line between them stands up then. */}
            <Stack
                direction={{ xs: 'column', lg: 'row' }}
                spacing={3}
                divider={
                    <Divider
                        sx={{
                            alignSelf: 'stretch',
                            height: 'auto',
                            borderBottomWidth: { xs: 'thin', lg: 0 },
                            borderRightWidth: { xs: 0, lg: 'thin' },
                        }}
                    />
                }
            >
                <Box sx={{ flex: 1, minWidth: 0 }}>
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
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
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
                        onChange={(deliveryStartTime, deliveryEndTime) =>
                            change({ deliveryStartTime, deliveryEndTime })
                        }
                    >
                        <FormControlLabel
                            disableTypography
                            disabled={!autogeneration.hasDelivery}
                            sx={{ alignItems: 'flex-start' }}
                            control={
                                <Checkbox
                                    checked={autogeneration.canEarlierShiftsTakeDelivery}
                                    onChange={(event) => change({ canEarlierShiftsTakeDelivery: event.target.checked })}
                                    sx={{ mt: -0.75 }}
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
                </Box>
            </Stack>
            <Stack spacing={1.5}>
                <Stack spacing={0.5}>
                    {/* As the lunch's and the delivery's above it. */}
                    <Typography id={tasksLabelId} variant='body2' sx={{ fontWeight: 700 }}>
                        Task due times & assignments
                    </Typography>
                    <Typography variant='body2' color='textSecondary'>
                        Shown in the "When" column under "Other notes and priorities." Relative times adjust to each
                        day's hours (e.g., 8 PM).
                    </Typography>
                </Stack>
                <Paper variant='outlined' sx={{ overflow: 'hidden' }}>
                    <TableContainer>
                        <Table
                            size='small'
                            aria-labelledby={tasksLabelId}
                            sx={{
                                ...(isNarrow
                                    ? { tableLayout: 'fixed', '& th, & td': { px: 1 } }
                                    : { minWidth: TASKS_MIN_WIDTH }),
                                '& tbody tr:last-of-type td, & tbody tr:last-of-type th': { borderBottom: 0 },
                            }}
                        >
                            <TableHead>
                                <TableRow
                                    sx={{
                                        bgcolor: TASKS_SHADE,
                                        '& th': {
                                            color: 'text.secondary',
                                            fontSize: '0.72rem',
                                            fontWeight: 700,
                                            letterSpacing: '0.04em',
                                            textTransform: 'uppercase',
                                            py: 1,
                                        },
                                    }}
                                >
                                    {/* Set widths, so a custom text opening in a row moves no other column. */}
                                    <TableCell sx={{ width: isNarrow ? NARROW_TASK_WIDTH : '18%' }}>Task</TableCell>
                                    <TableCell sx={{ width: isNarrow ? 'auto' : '52%' }}>
                                        {isNarrow ? 'When and who' : 'Due time ("When")'}
                                    </TableCell>
                                    {!isNarrow && <TableCell sx={{ width: '30%' }}>Assigned to</TableCell>}
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {TASKS.map((what) => (
                                    <TaskRow
                                        key={what}
                                        what={what}
                                        settings={autogeneration.tasks[what]}
                                        assignee={autogeneration.assignees[what]}
                                        closingTime={formatShortTime(closeTime, clockFormat)}
                                        hasDelivery={autogeneration.hasDelivery}
                                        onChange={(settings) =>
                                            change({ tasks: { ...autogeneration.tasks, [what]: settings } })
                                        }
                                        onAssign={(assignee) =>
                                            change({ assignees: { ...autogeneration.assignees, [what]: assignee } })
                                        }
                                    />
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                    <Divider />
                    <Stack spacing={0.5} sx={{ px: 2, py: 1.5, bgcolor: TASKS_SHADE }}>
                        {ASSIGNEE_NOTES.map(({ term, text }) => (
                            <Typography key={term} variant='body2' color='textSecondary'>
                                <Box component='strong' sx={{ color: 'text.primary' }}>
                                    {term}
                                </Box>{' '}
                                {text}
                            </Typography>
                        ))}
                    </Stack>
                </Paper>
            </Stack>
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

interface TaskRowProps {
    what: TaskName;
    settings: TaskSettings;
    assignee: TaskAssignee;

    /** When the pharmacy closes, as a board writes it: "10 PM". The example an empty text shows. */
    closingTime: string;
    hasDelivery: boolean;
    onChange: (settings: TaskSettings) => void;
    onAssign: (assignee: TaskAssignee) => void;
}

/**
 * One task: when it is due, a time picked from a list or the pharmacy's own text typed beside it, and who it goes to.
 */
function TaskRow({ what, settings, assignee, closingTime, hasDelivery, onChange, onAssign }: TaskRowProps) {
    const isNarrow = useMobileLayout() === 'portrait';

    // A task for whoever has the delivery has nobody while there is none, so its time greys out.
    const isDisabled = assignee === 'delivery' && !hasDelivery;

    // Due with the delivery is for its tasks, and stays offered while chosen.
    const isDeliveryOffered = assignee === 'delivery' || settings.due === 'delivery';

    // What the list holds for a time before closing is its minutes.
    const chosen = settings.due === 'closing' ? String(settings.minutesBeforeClosing) : settings.due;

    // A custom text starts as the text the task has by default, where it has one: "Opening".
    const defaults = DEFAULT_SETTINGS.autogeneration.tasks[what];
    const choose = (choice: string) => {
        if (choice === 'delivery') {
            onChange({ due: 'delivery' });
        } else if (choice === 'text') {
            onChange({ due: 'text', when: defaults.due === 'text' ? defaults.when : '' });
        } else {
            onChange({ due: 'closing', minutesBeforeClosing: Number(choice) });
        }
    };

    const assign = (value: string) => {
        const choice = TASK_ASSIGNEES.find((candidate) => candidate.value === value);
        if (choice) {
            onAssign(choice.value);
        }
    };

    const assigneeField = (
        <TextField
            select
            size='small'
            label={isNarrow ? 'Assigned to' : undefined}
            value={assignee}
            onChange={(event) => assign(event.target.value)}
            slotProps={{
                // Without this the label is its name for screen readers, the same on every task.
                select: { labelId: undefined },
                htmlInput: { 'aria-label': `${what} assigned to` },
            }}
            sx={isNarrow ? NARROW_LIST : { width: ASSIGNEE_WIDTH }}
        >
            {TASK_ASSIGNEES.map((choice) => (
                <MenuItem key={choice.value} value={choice.value}>
                    {choice.label}
                </MenuItem>
            ))}
        </TextField>
    );

    return (
        <TableRow sx={{ '& td, & th': { py: 1.25 } }}>
            <TableCell component='th' scope='row' sx={{ fontWeight: 700 }}>
                {what}
            </TableCell>
            <TableCell>
                <Stack direction={isNarrow ? 'column' : 'row'} spacing={1.5}>
                    <TextField
                        select
                        size='small'
                        label={isNarrow ? 'Due time' : undefined}
                        value={chosen}
                        disabled={isDisabled}
                        onChange={(event) => choose(event.target.value)}
                        slotProps={{
                            select: { labelId: undefined },
                            htmlInput: { 'aria-label': `${what} due time` },
                        }}
                        sx={isNarrow ? NARROW_LIST : { width: DUE_WIDTH }}
                    >
                        {isDeliveryOffered && <MenuItem value='delivery'>Delivery due time</MenuItem>}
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
                                htmlInput: { 'aria-label': `${what} display label` },
                            }}
                            sx={{ width: isNarrow ? '100%' : TEXT_WIDTH }}
                        />
                    )}
                    {isNarrow && assigneeField}
                </Stack>
            </TableCell>
            {!isNarrow && <TableCell>{assigneeField}</TableCell>}
        </TableRow>
    );
}

interface StretchFieldsProps {
    /** What the switch turns on: 'Delivery'. */
    name: string;

    /** What that means for the boards, under the name. */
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
        <Stack spacing={1.75}>
            <SettingSwitch name={name} description={description} isOn={isOn} onChange={onToggle} />
            <Stack direction='row' spacing={2} useFlexGap sx={TIME_FIELDS_ROW}>
                <TextField
                    select
                    size='small'
                    label={startLabel}
                    value={startTime}
                    disabled={!isOn}
                    onChange={(event) => moveStart(event.target.value)}
                    sx={[{ width: FIELD_WIDTH }, START_FIELD]}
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
                    sx={[{ width: FIELD_WIDTH }, END_FIELD]}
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
