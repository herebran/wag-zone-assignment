/**
 * Generate from a schedule: fills a week's boards in from the weekly schedule that Employee Self Service prints, saved
 * as a PDF. The dialog asks for the file, says what it read (the week's days, their hours and who is in), and lets the
 * days to fill in be chosen.
 *
 * The file is read by lib/schedulePdf.ts and lib/schedule.ts, and each day's board is worked out by lib/rotation.ts.
 */
import {
    Alert,
    Button,
    Checkbox,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    List,
    ListItem,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    Paper,
    Stack,
} from '@mui/material';
import { IconFileUpload, IconWand } from '@tabler/icons-react';
import { useSnackbar } from 'notistack';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import useMobileLayout from '@/hooks/useMobileLayout';
import usePharmacy from '@/hooks/usePharmacy';
import usePharmacyState from '@/hooks/usePharmacyState';
import { formatBoardDate } from '@/lib/dates';
import type { ClockFormat, Technician } from '@/lib/records';
import type { DayOptions } from '@/lib/rotation';
import { readWeeklySchedule, ScheduleError, type ScheduledTechnician, type WeeklySchedule } from '@/lib/schedule';
import { listScheduledOn, matchRoster, summarizeDay, type DaySummary } from '@/lib/scheduleImport';
import { findClosingMinutes, findOpeningMinutes, formatTimeRange } from '@/lib/times';
import { formatCount, formatList } from '@/lib/words';
import { findZone } from '@/lib/zones';
import type { ScheduleImport } from '@/state/pharmacy';

/**
 * How far the dialog is with a file: none chosen yet, one being read, a schedule read from one, or one that could not
 * be read, with why.
 */
type Reading =
    | { status: 'waiting' }
    | { status: 'reading' }
    | { status: 'read'; schedule: WeeklySchedule }
    | { status: 'failed'; message: string };

export interface ScheduleDialogProps {
    onClose: () => void;
}

export default function ScheduleDialog({ onClose }: ScheduleDialogProps) {
    const pharmacy = usePharmacy();
    const titleId = useId();
    const fileInput = useRef<HTMLInputElement>(null);
    const [reading, setReading] = useState<Reading>({ status: 'waiting' });

    const chooseFile = () => fileInput.current?.click();

    const readFile = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];

        // Clear the field, so picking the same file again still counts as a change.
        event.target.value = '';
        if (!file) {
            return;
        }

        setReading({ status: 'reading' });
        readSchedule(file, pharmacy.now()).then(
            (schedule) => setReading({ status: 'read', schedule }),
            (error: unknown) => setReading({ status: 'failed', message: describeFailure(error) })
        );
    };

    return (
        <Dialog open onClose={onClose} maxWidth='sm' fullWidth aria-labelledby={titleId}>
            <DialogTitle id={titleId}>Generate boards from an ESS schedule</DialogTitle>
            {reading.status === 'read' ? (
                <ScheduleChoice
                    // A schedule for another week starts with its own days chosen.
                    key={reading.schedule.days[0].date}
                    schedule={reading.schedule}
                    onChooseFile={chooseFile}
                    onClose={onClose}
                />
            ) : (
                <>
                    <DialogContent>
                        <Stack spacing={2}>
                            <DialogContentText>
                                Select an Employee Self Service weekly schedule ("Summary" PDF). Its shift times are
                                used to automatically fill in time slots, stations, and tasks.
                            </DialogContentText>
                            <DialogContentText>
                                You can adjust lunch closure, delivery, and task due times & assignments in{' '}
                                <strong>Settings&nbsp;&gt;&nbsp;Board generation</strong>.
                            </DialogContentText>
                            {reading.status === 'failed' && <Alert severity='error'>{reading.message}</Alert>}
                        </Stack>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={onClose}>Cancel</Button>
                        <Button
                            variant='contained'
                            startIcon={<IconFileUpload />}
                            loading={reading.status === 'reading'}
                            loadingPosition='start'
                            onClick={chooseFile}
                        >
                            {reading.status === 'reading' ? 'Reading schedule…' : 'Select PDF…'}
                        </Button>
                    </DialogActions>
                </>
            )}
            <input
                ref={fileInput}
                type='file'
                accept='.pdf,application/pdf'
                hidden
                aria-label='Schedule file (PDF)'
                onChange={readFile}
            />
        </Dialog>
    );
}

/**
 * Reads the week's schedule from a PDF file. What reads a PDF is large, so it is only loaded now.
 */
async function readSchedule(file: File, today: Date): Promise<WeeklySchedule> {
    const { readPdfPages } = await import('@/lib/schedulePdf');

    return readWeeklySchedule(await readPdfPages(await file.arrayBuffer()), today);
}

/**
 * Why a file could not be read, for the user.
 */
function describeFailure(error: unknown): string {
    return error instanceof ScheduleError
        ? error.message
        : 'That file could not be read. Select the schedule saved as a PDF, not as a picture or a web page.';
}

interface ScheduleChoiceProps {
    schedule: WeeklySchedule;
    onChooseFile: () => void;
    onClose: () => void;
}

/**
 * The schedule that was read: its days to choose from, what filling them in changes, and the button that does it.
 */
function ScheduleChoice({ schedule, onChooseFile, onClose }: ScheduleChoiceProps) {
    const pharmacy = usePharmacy();
    const { enqueueSnackbar } = useSnackbar();
    const mobileLayout = useMobileLayout();
    const isPortrait = mobileLayout === 'portrait';
    const technicians = usePharmacyState((state) => state.technicians);
    const savedBoardDates = usePharmacyState((state) => state.savedBoardDates);
    const boardDate = usePharmacyState((state) => state.boardDate);
    const settings = usePharmacyState((state) => state.settings);
    const listId = useId();
    const dayOptions: DayOptions = {
        autogeneration: settings.autogeneration,
        openingMinutes: findOpeningMinutes(settings),
        closingMinutes: findClosingMinutes(settings),
    };
    const days = schedule.days.map((day) => summarizeDay(day, dayOptions));

    // Start with the days that have no board yet, so nothing is replaced unless it is asked for.
    const [chosenDates, setChosenDates] = useState(() =>
        days.filter((day) => day.hours && !savedBoardDates.includes(day.date)).map((day) => day.date)
    );

    // Every day with someone in, those with a board too: the warning below says what generating them replaces.
    const selectableDates = days.filter((day) => day.hours).map((day) => day.date);
    const isAllSelected = selectableDates.length > 0 && chosenDates.length === selectableDates.length;

    const toggleDay = (date: string) => {
        setChosenDates((dates) =>
            dates.includes(date) ? dates.filter((chosen) => chosen !== date) : [...dates, date]
        );
    };

    const toggleAll = () => {
        setChosenDates(isAllSelected ? [] : selectableDates);
    };

    const scheduled = listScheduledOn(schedule, chosenDates);
    const matches = matchRoster(schedule.technicians, technicians);
    const newTechnicians = scheduled.filter((person) => !matches.some((match) => match.scheduled === person));
    const nicknames = matches.filter((match) => !match.isSameName && scheduled.includes(match.scheduled));
    const misread = scheduled.filter((person) => !person.hasMatchingHours);
    const replacedCount = chosenDates.filter((date) => savedBoardDates.includes(date)).length;
    const [firstDay] = days;
    const lastDay = days[days.length - 1];

    const generate = () => {
        const result = pharmacy.importSchedule(schedule, chosenDates);

        // Show the first of the new boards, unless the open day is one of them.
        if (!chosenDates.includes(boardDate)) {
            pharmacy.openBoard([...chosenDates].sort()[0]);
        }

        enqueueSnackbar(describeImport(chosenDates.length, result));
        if (result.unsavedDates.length > 0) {
            const unsavedDays = formatList(result.unsavedDates.map(formatBoardDate));
            enqueueSnackbar(
                `The browser could not save the board of ${unsavedDays}: its storage for this page is full. Save a backup in Settings, delete boards you no longer need, then generate again.`,
                { variant: 'error', persist: true }
            );
        }
        onClose();
    };

    return (
        <>
            <DialogContent dividers>
                <Stack spacing={2}>
                    <Stack
                        direction='row'
                        spacing={isPortrait ? 1 : 2}
                        useFlexGap
                        sx={{
                            flexWrap: isPortrait ? 'wrap' : 'nowrap',
                            alignItems: 'flex-end',
                            justifyContent: 'space-between',
                        }}
                    >
                        <DialogContentText>
                            The schedule runs from {formatBoardDate(firstDay.date)} to {formatBoardDate(lastDay.date)}.
                            Choose the days to generate a board for.
                        </DialogContentText>
                        {isPortrait && (
                            <Button
                                size='small'
                                startIcon={<IconFileUpload />}
                                onClick={onChooseFile}
                                sx={{ ml: -0.5 }}
                            >
                                Select another PDF…
                            </Button>
                        )}
                        <Button
                            size='small'
                            disabled={selectableDates.length === 0}
                            onClick={toggleAll}
                            sx={{ flexShrink: 0 }}
                        >
                            {isAllSelected ? 'Clear all' : 'Select all'}
                        </Button>
                    </Stack>
                    <Paper variant='outlined' sx={{ overflow: 'hidden' }}>
                        <List dense disablePadding aria-label='Days of the schedule'>
                            {days.map((day, index) => {
                                const labelId = `${listId}-${day.date}`;

                                return (
                                    <ListItem key={day.date} disablePadding divider={index < days.length - 1}>
                                        <ListItemButton dense disabled={!day.hours} onClick={() => toggleDay(day.date)}>
                                            <ListItemIcon sx={{ minWidth: 36 }}>
                                                <Checkbox
                                                    edge='start'
                                                    size='small'
                                                    checked={chosenDates.includes(day.date)}
                                                    disabled={!day.hours}
                                                    tabIndex={-1}
                                                    disableRipple
                                                    slotProps={{ input: { 'aria-labelledby': labelId } }}
                                                />
                                            </ListItemIcon>
                                            <ListItemText
                                                id={labelId}
                                                primary={
                                                    <Stack
                                                        component='span'
                                                        direction='row'
                                                        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                                                    >
                                                        {formatBoardDate(day.date)}
                                                        {savedBoardDates.includes(day.date) && (
                                                            <Chip
                                                                component='span'
                                                                size='small'
                                                                variant='outlined'
                                                                label='Has a board'
                                                            />
                                                        )}
                                                    </Stack>
                                                }
                                                secondary={describeDay(day, settings.clockFormat)}
                                            />
                                        </ListItemButton>
                                    </ListItem>
                                );
                            })}
                        </List>
                    </Paper>
                    {newTechnicians.length > 0 && (
                        <Alert severity='info'>Will be added to the roster: {formatNames(newTechnicians)}.</Alert>
                    )}
                    {nicknames.length > 0 && (
                        <Alert severity='info'>
                            Found on the roster by last name:{' '}
                            {formatList(
                                nicknames.map(
                                    (match) => `${formatName(match.scheduled)} as ${formatName(match.technician)}`
                                )
                            )}
                            .
                        </Alert>
                    )}
                    {schedule.isCutShort && (
                        <Alert severity='warning'>
                            This PDF ends partway through the technicians, so some may be missing. On an iPhone, print
                            the schedule again with the page upright.
                        </Alert>
                    )}
                    {misread.length > 0 && (
                        <Alert severity='warning'>
                            The shifts read for {formatNames(misread)} do not add up to the hours the schedule gives
                            them. Check them on the boards against the schedule.
                        </Alert>
                    )}
                    {replacedCount > 0 && (
                        <Alert severity='warning'>
                            {replacedCount === 1
                                ? 'One of these days already has a board: its'
                                : `${replacedCount} of these days already have a board: their`}{' '}
                            time slots, stations, and tasks are replaced, and the rest is kept. Only the open board can
                            be brought back, with {mobileLayout ? 'Undo' : 'Ctrl+Z'}.
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            {/* Room above the buttons for the line over them, on a phone too, where the theme sets its own. There two
                buttons share the width, neither narrower than its text. */}
            <DialogActions sx={{ pt: { xs: 2 }, '& .MuiButton-fullWidth': { minWidth: 'max-content' } }}>
                {!isPortrait && (
                    <Button
                        variant='outlined'
                        startIcon={<IconFileUpload />}
                        onClick={onChooseFile}
                        sx={{ mr: 'auto' }}
                    >
                        Select another PDF…
                    </Button>
                )}
                <Button variant={isPortrait ? 'outlined' : 'text'} fullWidth={isPortrait} onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    variant='contained'
                    fullWidth={isPortrait}
                    startIcon={<IconWand />}
                    disabled={chosenDates.length === 0}
                    onClick={generate}
                >
                    {chosenDates.length === 0
                        ? 'Generate boards'
                        : `Generate ${formatCount(chosenDates.length, 'board')}`}
                </Button>
            </DialogActions>
        </>
    );
}

/**
 * A day in a line: "9 AM - 9 PM, 6 technicians, 1 at another pharmacy, 1 on another job".
 */
function describeDay(day: DaySummary, clockFormat: ClockFormat): string {
    const parts = day.hours
        ? [
              formatTimeRange(day.hours.openTime, day.hours.closeTime, clockFormat, true),
              formatCount(day.technicianCount, 'technician'),
          ]
        : ['No technicians scheduled'];
    if (day.elsewhereCount > 0) {
        parts.push(`${day.elsewhereCount} at another pharmacy`);
    }
    if (day.otherJobCount > 0) {
        parts.push(`${day.otherJobCount} on another job`);
    }

    return parts.join(', ');
}

function formatName(person: Pick<Technician, 'firstName' | 'lastName'>): string {
    return `${person.firstName} ${person.lastName}`;
}

function formatNames(people: readonly ScheduledTechnician[]): string {
    return formatList(people.map(formatName));
}

/**
 * What was done, for the notification: "7 boards generated. 3 technicians added to the roster. Yellow Zone turned on."
 */
function describeImport(boardCount: number, { addedTechnicians, shownZones }: ScheduleImport): string {
    const sentences = [`${formatCount(boardCount, 'board')} generated.`];
    if (addedTechnicians.length > 0) {
        sentences.push(`${formatCount(addedTechnicians.length, 'technician')} added to the roster.`);
    }
    if (shownZones.length > 0) {
        sentences.push(`${formatList(shownZones.map((key) => findZone(key).label))} turned on.`);
    }

    return sentences.join(' ');
}
