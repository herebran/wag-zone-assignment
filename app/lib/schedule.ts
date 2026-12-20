/**
 * The week's schedule, read from the report Employee Self Service prints: the weekly schedule's "Summary", saved as a
 * PDF. The report is one table: names down the left, a column for each of the week's seven days, and each row's hours
 * at the right. Its rows come in groups (Front End, Leadership, Technician, Pharmacist). Only the technicians are read.
 * Someone is in a group for one shift of its work, and their row there holds their whole week, cashier shifts too.
 *
 * A PDF holds no table, only pieces of text and where each one sits on its page (schedulePdf.ts reads those). So the
 * table is found by position: the seven dates at its top give the columns, and the hours at the right give the rows.
 */
import { addDays, differenceInCalendarDays, format, isValid, parse } from 'date-fns';
import { toIsoDate } from '@/lib/dates';
import { findTimeAt, MINUTES_PER_DAY, MINUTES_PER_HOUR } from '@/lib/times';

/**
 * A piece of text on a page of a PDF. Positions are in points (1/72 inch) from the page's top left corner.
 */
export interface PageText {
    /** The page, counting from 0. */
    pageIndex: number;
    text: string;
    left: number;

    /** How far down the page the line under the letters is. */
    baseline: number;
    width: number;
    fontSize: number;
}

export interface ScheduledTechnician {
    firstName: string;
    lastName: string;

    /**
     * Whether the shifts read for the week add up to the hours the report prints for the technician. When they do not,
     * a shift was probably misread.
     */
    hasMatchingHours: boolean;
}

export interface Shift {
    technician: ScheduledTechnician;

    /** 'HH:MM' on the 24-hour clock, to the quarter hour. A shift that runs past midnight ends at '24:00'. */
    startTime: string;
    endTime: string;

    /** True when the report names another pharmacy under the shift. The technician works there that day. */
    isElsewhere: boolean;

    /** True when the shift's code is not the pharmacy's (PHARMACY_CODES): a cashier shift (CA), say. */
    isOtherJob: boolean;
}

export interface ScheduleDay {
    /** 'YYYY-MM-DD'. */
    date: string;
    shifts: readonly Shift[];
}

export interface WeeklySchedule {
    /** The week's seven days, in the report's order. */
    days: readonly ScheduleDay[];

    /** Everyone in the report's Technician table, in its order. */
    technicians: readonly ScheduledTechnician[];
}

/**
 * A file that is not a schedule the app can read. The message is shown to the user.
 */
export class ScheduleError extends Error {}

const DAYS_PER_WEEK = 7;

/** A day at the top of the table: "19 Nov (Thu)". */
const DAY_LABEL = /(\d{1,2})\s+([A-Za-z]{3})\s+\(([A-Za-z]{3})\)/g;

/**
 * A shift, or the meal inside one: "08:45a - 05:00p (TK)", "01:45p - 02:15p (m)". The report breaks the line between
 * the parts wherever the column is too narrow.
 */
const TIME_RANGE = /(\d{1,2}):(\d{2})([ap])\s*-\s*(\d{1,2}):(\d{2})([ap])\s*\(([A-Za-z]+)\)/g;

/** The letter the report puts after a meal's times. */
const MEAL_CODE = 'm';

/**
 * The codes of a technician's work at the pharmacy: a technician's (TK) and the pharmacy cashier's (PC). Other codes in
 * the Technician table are other jobs: a cashier's (CA), or the ad tags (AD).
 */
const PHARMACY_CODES: readonly string[] = ['TK', 'PC'];

/** A row's hours, in the table's last column: "38:45". */
const HOURS = /^(\d{1,3}):(\d{2})$/;

/** How another pharmacy's line starts under a shift: with that pharmacy's number, "04321S - ...". */
const PHARMACY_NUMBER = /^\d{3,}/;

/** The group of rows that is read, as its heading reads without spaces or capitals. */
const TECHNICIAN_HEADING = 'technician';

/**
 * The sizes below are multiples of a text's font size, so they hold for a report printed larger or smaller.
 *
 * - Pieces of text stand on the same line when their baselines are this close.
 * - A gap wider than this between two pieces is a space.
 * - The lines of one name are less than this apart. Two rows' names are further apart.
 * - A name sits within this distance of the middle of its row.
 * - A line right under a shift (another pharmacy's name) is less than this below it.
 */
const SAME_LINE = 0.25;
const SPACE_WIDTH = 0.15;
const NAME_LINE_GAP = 1.75;
const NAME_REACH = 1.2;
const NEXT_LINE_GAP = 1.6;

/** How far left of its date a day's column starts, as a share of the distance between two dates. */
const COLUMN_MARGIN = 0.1;

/** How many years back the week is looked for. The report gives its days without a year. */
const YEARS_BACK = 10;

/**
 * A line of text within one column: the pieces on one baseline, joined left to right.
 */
interface TextLine {
    text: string;
    baseline: number;
    width: number;
    fontSize: number;
}

interface DayLabel {
    dayOfMonth: string;
    month: string;
    weekday: string;
}

/**
 * The top of the table on a page: its seven dates, where each starts, and how far down the page they are.
 */
interface Header {
    labels: readonly DayLabel[];
    dayLefts: readonly number[];
    baseline: number;
}

/**
 * A shift as the report writes it, before it is known whose it is.
 */
interface CellShift {
    startTime: string;
    endTime: string;
    isElsewhere: boolean;

    /** The job's letters after the times, in capitals: "TK". */
    code: string;

    /** The shift's length without its meal, which is what the report counts in a row's hours. */
    paidMinutes: number;
}

/**
 * A row of the table: a person, or the heading of a group.
 */
interface Row {
    /** The middle of the row, as a distance down the page. */
    middle: number;

    /** The row's hours as the report prints them: "38:45". */
    hours: string;
    nameLines: TextLine[];

    /** The shifts in each of the seven days' cells. */
    shiftsByDay: CellShift[][];
}

/**
 * Reads the schedule from the report's text.
 *
 * @param today tells which year the week is in, which the report does not say
 * @throws ScheduleError when the text is not that report, or has no technicians in it
 */
export function readWeeklySchedule(texts: readonly PageText[], today: Date): WeeklySchedule {
    const pageCount = Math.max(-1, ...texts.map((text) => text.pageIndex)) + 1;
    const rows: Row[] = [];
    let labels: readonly DayLabel[] = [];
    let dayLefts: readonly number[] | null = null;

    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
        const pageTexts = texts.filter((text) => text.pageIndex === pageIndex && text.text.trim() !== '');
        const header = findHeader(pageTexts);
        if (header && !dayLefts) {
            labels = header.labels;
        }

        // A page with no dates at its top carries on the table of the page before, with the same columns.
        dayLefts = header?.dayLefts ?? dayLefts;
        if (dayLefts) {
            const tableTop = header ? header.baseline : -Infinity;
            const tableTexts = pageTexts.filter((text) => text.baseline > tableTop + text.fontSize * SAME_LINE);
            rows.push(...readRows(tableTexts, dayLefts));
        }
    }

    if (!dayLefts) {
        throw new ScheduleError(
            'That PDF is not a weekly schedule from Employee Self Service: the seven days of its table were not found.'
        );
    }

    const dates = findWeekDates(labels, today);
    const technicianRows = listTechnicianRows(rows);
    if (technicianRows.length === 0) {
        throw new ScheduleError('That schedule has no technicians in it: its Technician table was not found.');
    }

    const nameRoom = Math.max(...rows.flatMap((row) => row.nameLines.map((line) => line.width)));
    const technicians: ScheduledTechnician[] = [];
    const days = dates.map((date) => ({ date, shifts: [] as Shift[] }));
    for (const row of technicianRows) {
        const names = readNames(joinNameLines(row.nameLines, nameRoom));
        if (names) {
            const technician = { ...names, hasMatchingHours: hasMatchingHours(row) };
            technicians.push(technician);

            // Someone with no shift of the pharmacy's codes is in the table for work they do not name, so the codes
            // tell nothing apart and every shift counts.
            const hasPharmacyCode = row.shiftsByDay.flat().some((shift) => PHARMACY_CODES.includes(shift.code));
            row.shiftsByDay.forEach((shifts, dayIndex) => {
                for (const { startTime, endTime, isElsewhere, code } of shifts) {
                    const isOtherJob = hasPharmacyCode && !PHARMACY_CODES.includes(code);
                    days[dayIndex].shifts.push({ technician, startTime, endTime, isElsewhere, isOtherJob });
                }
            });
        }
    }

    return { days, technicians };
}

/**
 * Finds the top of the table among a page's texts: the line that has the week's seven dates. Undefined when the page
 * has none.
 */
function findHeader(pageTexts: readonly PageText[]): Header | undefined {
    for (const pieces of groupByLine(pageTexts)) {
        // The line as one text, with where each of its pieces starts in it.
        let lineText = '';
        const pieceStarts: number[] = [];
        pieces.forEach((piece, pieceIndex) => {
            lineText += pieceIndex > 0 && isApart(pieces[pieceIndex - 1], piece) ? ' ' : '';
            pieceStarts.push(lineText.length);
            lineText += piece.text;
        });

        const labels: DayLabel[] = [];
        const dayLefts: number[] = [];
        for (const match of lineText.matchAll(DAY_LABEL)) {
            const pieceIndex = pieceStarts.filter((pieceStart) => pieceStart <= match.index).length - 1;
            const piece = pieces[pieceIndex];

            // A date that starts partway into its piece of text starts that far along its width.
            const share = (match.index - pieceStarts[pieceIndex]) / piece.text.length;
            labels.push({ dayOfMonth: match[1], month: match[2], weekday: match[3] });
            dayLefts.push(piece.left + piece.width * share);
        }

        if (labels.length === DAYS_PER_WEEK) {
            return { labels, dayLefts, baseline: pieces[0].baseline };
        }
    }

    return undefined;
}

/**
 * Reads the table's rows on one page, top to bottom.
 *
 * @param dayLefts where each day's date starts at the top of the table
 */
function readRows(tableTexts: readonly PageText[], dayLefts: readonly number[]): Row[] {
    const columnWidth = (dayLefts[DAYS_PER_WEEK - 1] - dayLefts[0]) / (DAYS_PER_WEEK - 1);
    const margin = columnWidth * COLUMN_MARGIN;

    // A cell's text starts a little left of the date above it, so each column starts a margin before its date. The
    // last edge is where the hours' column starts.
    const dayEdges = [...dayLefts, dayLefts[DAYS_PER_WEEK - 1] + columnWidth].map((left) => left - margin);
    const listColumnLines = (left: number, right: number) =>
        listLines(tableTexts.filter((text) => text.left >= left && text.left < right));

    // Every row has its hours in the last column, in the middle of the row.
    const rows: Row[] = listColumnLines(dayEdges[DAYS_PER_WEEK], Infinity)
        .filter((line) => HOURS.test(line.text))
        .map((line) => ({
            middle: line.baseline,
            hours: line.text,
            nameLines: [],
            shiftsByDay: Array.from({ length: DAYS_PER_WEEK }, () => []),
        }));
    if (rows.length === 0) {
        return [];
    }

    for (const nameLines of groupNameLines(listColumnLines(-Infinity, dayEdges[0]))) {
        const middle = (nameLines[0].baseline + nameLines[nameLines.length - 1].baseline) / 2;
        const row = findNearestRow(rows, middle);
        if (Math.abs(row.middle - middle) <= nameLines[0].fontSize * NAME_REACH) {
            row.nameLines.push(...nameLines);
        }
    }

    for (let dayIndex = 0; dayIndex < DAYS_PER_WEEK; dayIndex++) {
        for (const cell of readCells(listColumnLines(dayEdges[dayIndex], dayEdges[dayIndex + 1]))) {
            findNearestRow(rows, cell.middle).shiftsByDay[dayIndex].push(cell.shift);
        }
    }

    return rows;
}

/**
 * Groups pieces of text by the line they stand on, top to bottom, each line's pieces left to right.
 */
function groupByLine(texts: readonly PageText[]): PageText[][] {
    const sorted = [...texts].sort((a, b) => a.baseline - b.baseline || a.left - b.left);
    const lines: PageText[][] = [];
    for (const text of sorted) {
        const line = lines[lines.length - 1];
        if (line && text.baseline - line[0].baseline <= text.fontSize * SAME_LINE) {
            line.push(text);
        } else {
            lines.push([text]);
        }
    }

    return lines.map((line) => line.sort((a, b) => a.left - b.left));
}

/**
 * Whether there is a gap between two pieces of a line, which stands for a space.
 */
function isApart(piece: PageText, nextPiece: PageText): boolean {
    return nextPiece.left - (piece.left + piece.width) > nextPiece.fontSize * SPACE_WIDTH;
}

/**
 * The lines of a column, top to bottom.
 */
function listLines(columnTexts: readonly PageText[]): TextLine[] {
    return groupByLine(columnTexts).map((pieces) => {
        const lastPiece = pieces[pieces.length - 1];
        const text = pieces
            .map(
                (piece, pieceIndex) =>
                    (pieceIndex > 0 && isApart(pieces[pieceIndex - 1], piece) ? ' ' : '') + piece.text
            )
            .join('');

        return {
            text: text.replace(/\s+/g, ' ').trim(),
            baseline: pieces[0].baseline,
            width: lastPiece.left + lastPiece.width - pieces[0].left,
            fontSize: pieces[0].fontSize,
        };
    });
}

/**
 * Splits the names column into names: a name's lines follow each other closely, and the next row's name is further
 * down.
 */
function groupNameLines(lines: readonly TextLine[]): TextLine[][] {
    const names: TextLine[][] = [];
    for (const line of lines) {
        const name = names[names.length - 1];
        const lineAbove = name?.[name.length - 1];
        if (lineAbove && line.baseline - lineAbove.baseline <= line.fontSize * NAME_LINE_GAP) {
            name.push(line);
        } else {
            names.push([line]);
        }
    }

    return names;
}

function findNearestRow(rows: readonly Row[], middle: number): Row {
    return rows.reduce((nearest, row) =>
        Math.abs(row.middle - middle) < Math.abs(nearest.middle - middle) ? row : nearest
    );
}

/**
 * Reads the shifts in one day's column, top to bottom. Each comes with the middle of its cell, which is the middle of
 * its row: the report centres every cell from top to bottom.
 */
function readCells(lines: readonly TextLine[]): { shift: CellShift; middle: number }[] {
    // The whole column as one text, so a shift is found however its line was broken.
    const columnText = lines.map((line) => line.text).join('\n');
    const lineEnds: number[] = [];
    for (const line of lines) {
        lineEnds.push((lineEnds[lineEnds.length - 1] ?? 0) + line.text.length + 1);
    }
    const findLineIndex = (position: number) => lineEnds.findIndex((lineEnd) => position < lineEnd);

    const cells: { shift: CellShift; firstLine: number; lastLine: number }[] = [];
    const timeLines = new Set<number>();
    for (const match of columnText.matchAll(TIME_RANGE)) {
        const firstLine = findLineIndex(match.index);
        const lastLine = findLineIndex(match.index + match[0].length - 1);
        for (let lineIndex = firstLine; lineIndex <= lastLine; lineIndex++) {
            timeLines.add(lineIndex);
        }

        const [, startHour, startMinute, startHalf, endHour, endMinute, endHalf, code] = match;
        const startMinutes = toMinutes(startHour, startMinute, startHalf);
        const endMinutes = toMinutes(endHour, endMinute, endHalf);

        // Times that end at or before their start run past midnight. The board has the shift until midnight.
        const isPastMidnight = endMinutes <= startMinutes;
        const lengthMinutes = endMinutes - startMinutes + (isPastMidnight ? MINUTES_PER_DAY : 0);
        const cell = cells[cells.length - 1];
        if (code !== MEAL_CODE) {
            const shift = {
                startTime: findTimeAt(startMinutes),
                endTime: findTimeAt(isPastMidnight ? MINUTES_PER_DAY : endMinutes),
                isElsewhere: false,
                code: code.toUpperCase(),
                paidMinutes: lengthMinutes,
            };
            cells.push({ shift, firstLine, lastLine });
        } else if (cell) {
            cell.shift.paidMinutes -= lengthMinutes;
            cell.lastLine = lastLine;
        }
    }

    // A line that is not a time, among a shift's lines or right under them, says which pharmacy the shift is worked at.
    cells.forEach((cell, cellIndex) => {
        const nextCellLine = cells[cellIndex + 1]?.firstLine ?? lines.length;
        for (let lineIndex = cell.firstLine + 1; lineIndex < nextCellLine; lineIndex++) {
            const lineAbove = lines[lineIndex - 1];
            const isFarBelow = lines[lineIndex].baseline - lineAbove.baseline > lineAbove.fontSize * NEXT_LINE_GAP;
            if (lineIndex > cell.lastLine && isFarBelow) {
                break;
            }
            if (!timeLines.has(lineIndex)) {
                cell.shift.isElsewhere ||= PHARMACY_NUMBER.test(lines[lineIndex].text);
                cell.lastLine = Math.max(cell.lastLine, lineIndex);
            }
        }
    });

    return cells.map((cell) => ({
        shift: cell.shift,
        middle: (lines[cell.firstLine].baseline + lines[cell.lastLine].baseline) / 2,
    }));
}

/**
 * Minutes since midnight of a time the report writes on the 12-hour clock: "08:45a", "12:00p".
 *
 * @param half 'a' before noon, 'p' from noon on
 */
function toMinutes(hour: string, minute: string, half: string): number {
    const hourOfHalf = Number(hour) % 12;

    return (hourOfHalf + (half === 'p' ? 12 : 0)) * MINUTES_PER_HOUR + Number(minute);
}

/**
 * The rows under the Technician heading, down to the next heading. A person's name has a comma ("DOE, JANE"), and a
 * heading has none.
 */
function listTechnicianRows(rows: readonly Row[]): Row[] {
    const technicianRows: Row[] = [];
    let isTechnicianGroup = false;
    for (const row of rows) {
        const name = row.nameLines.map((line) => line.text).join('');
        const isPerson = name.includes(',');
        if (isPerson && isTechnicianGroup) {
            technicianRows.push(row);
        }
        if (!isPerson && name !== '') {
            isTechnicianGroup = name.replace(/\s/g, '').toLowerCase().includes(TECHNICIAN_HEADING);
        }
    }

    return technicianRows;
}

/**
 * Whether the shifts read in a row add up to the hours the report prints at its end.
 */
function hasMatchingHours(row: Row): boolean {
    const [, hours, minutes] = HOURS.exec(row.hours) ?? [];
    const paidMinutes = row.shiftsByDay.flat().reduce((sum, shift) => sum + shift.paidMinutes, 0);

    return paidMinutes === Number(hours) * MINUTES_PER_HOUR + Number(minutes);
}

/**
 * Puts a name's lines back together. The names column is narrow, so a long name is broken wherever it stops fitting,
 * in the middle of a word too ("HERNAN", "DEZ,"). A line that still had room for a letter, however wide, was not
 * broken for want of room: it was broken at a space ("DE LA", "CRUZ,").
 *
 * @param nameRoom the width of the column's widest line, which is about what fits
 */
function joinNameLines(nameLines: readonly TextLine[], nameRoom: number): string {
    let name = '';
    nameLines.forEach((line, lineIndex) => {
        const lineAbove = nameLines[lineIndex - 1];
        if (lineAbove) {
            // No letter is wider than the font's size.
            const hadRoom = lineAbove.width + line.fontSize <= nameRoom;

            // A name is also broken after its hyphen, where there is no space.
            name += hadRoom && !lineAbove.text.endsWith('-') ? ' ' : '';
        }
        name += line.text;
    });

    return name;
}

/**
 * A technician's names from the report's "LAST, FIRST", written as names are: "Doe", "Jane". Undefined when either is
 * missing.
 */
function readNames(name: string): Pick<ScheduledTechnician, 'firstName' | 'lastName'> | undefined {
    const comma = name.indexOf(',');
    const lastName = capitalizeName(name.slice(0, comma));
    const firstName = capitalizeName(name.slice(comma + 1));

    return lastName && firstName ? { firstName, lastName } : undefined;
}

/**
 * A name in capitals as it is usually written: "GARCIA-LOPEZ" becomes "Garcia-Lopez", "O'NEIL" "O'Neil".
 */
function capitalizeName(name: string): string {
    return name
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
        .replace(/(^|[\s'-])\p{L}/gu, (start) => start.toUpperCase());
}

/**
 * The week's seven days as dates. The report gives each day without its year ("19 Nov (Thu)"), so the week is the
 * nearest one to today whose first day falls on the weekday the report says.
 */
function findWeekDates(labels: readonly DayLabel[], today: Date): string[] {
    const [firstLabel] = labels;
    const thisYear = today.getFullYear();
    let firstDate: Date | null = null;
    for (let year = thisYear + 1; year >= thisYear - YEARS_BACK; year--) {
        const date = parse(`${firstLabel.dayOfMonth} ${firstLabel.month} ${year}`, 'd MMM yyyy', today);
        const isRightWeekday = isValid(date) && isSameText(format(date, 'EEE'), firstLabel.weekday);
        const isNearer = !firstDate || countDaysApart(date, today) < countDaysApart(firstDate, today);
        if (isRightWeekday && isNearer) {
            firstDate = date;
        }
    }

    const dates = labels.map((_label, dayIndex) => (firstDate ? addDays(firstDate, dayIndex) : null));
    const isWeek = dates.every((date, dayIndex) => {
        const label = labels[dayIndex];

        return date && isSameText(format(date, 'd MMM'), `${Number(label.dayOfMonth)} ${label.month}`);
    });
    if (!isWeek) {
        throw new ScheduleError("That schedule's dates could not be read: its seven days do not make a week.");
    }

    return dates.map((date) => toIsoDate(date!));
}

function countDaysApart(date: Date, other: Date): number {
    return Math.abs(differenceInCalendarDays(date, other));
}

function isSameText(text: string, other: string): boolean {
    return text.toLowerCase() === other.toLowerCase();
}
