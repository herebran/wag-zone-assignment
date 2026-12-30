/**
 * The week's schedule, read from the report Employee Self Service prints: the weekly schedule's "Summary", saved as a
 * PDF. The report is one table: names down the left, a column for each of the week's seven days, and each row's hours
 * at the right. Its rows come in groups (Front End, Leadership, Technician, Pharmacist). Only the technicians are read.
 * Someone is in a group for one shift of its work, and their row there holds their whole week, cashier shifts too.
 *
 * A PDF holds no table, only pieces of text, ruled lines, and where each one sits on its page (schedulePdf.ts reads
 * those). So the table is found by position: the lines ruled between its rows and columns give its cells. Browsers break
 * a cell's text over lines in ways of their own, and Safari cuts a row in two where a page ends, but the lines are the
 * same in all of them.
 */
import { addDays, differenceInCalendarDays, format, isValid, parse } from 'date-fns';
import { toIsoDate } from '@/lib/dates';
import { findTimeAt, MINUTES_PER_DAY, MINUTES_PER_HOUR } from '@/lib/times';

/**
 * A piece of text on a page of a PDF. Positions are in points (1/72 inch) from the page's top left corner.
 */
export interface PageText {
    text: string;
    left: number;

    /** How far down the page the line under the letters is. */
    baseline: number;
    width: number;
    fontSize: number;
}

export interface PdfPage {
    texts: readonly PageText[];

    /** Where the part of the page that holds the report starts and ends. The browser's own header and footer are outside. */
    top: number;
    bottom: number;

    /** The lines ruled across the page, as distances down it. A line may be in here several times. */
    rowLines: readonly number[];

    /** The lines ruled down the page, as distances from its left edge. */
    columnLines: readonly number[];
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

    /** True when the PDF ends partway through the Technician table, so that someone may be missing. */
    isCutShort: boolean;
}

/**
 * A file that is not a schedule the app can read. The message is shown to the user.
 */
export class ScheduleError extends Error {}

const DAYS_PER_WEEK = 7;

/** A day at the top of the table: "19 Nov (Thu)". */
const DAY_LABEL = /^(\d{1,2})\s+([A-Za-z]{3})\s+\(([A-Za-z]{3})\)$/;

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
const PHARMACY_NUMBER = /^\d{3,}/m;

/** The group of rows that is read, as its heading reads without spaces or capitals. */
const TECHNICIAN_HEADING = 'technician';

/**
 * Pieces of text stand on the same line when their baselines are this close, and a gap wider than SPACE_WIDTH between
 * two of them is a space. Both are multiples of the font size, so they hold for a report printed larger or smaller.
 */
const SAME_LINE = 0.25;
const SPACE_WIDTH = 0.15;

/** Ruled lines this close together, in points, are one line: two cells side by side each draw their own. */
const SAME_RULED_LINE = 3;

/** How many years back the week is looked for. The report gives its days without a year. */
const YEARS_BACK = 10;

/**
 * A line of text within one cell: the pieces on one baseline, joined left to right.
 */
interface TextLine {
    text: string;

    /** Where the line ends, from the page's left edge. */
    right: number;
    fontSize: number;
}

/** A cell of the table: its lines, top to bottom. */
type Cell = readonly TextLine[];

interface DayLabel {
    dayOfMonth: string;
    month: string;
    weekday: string;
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
    /** The row's hours as the report prints them: "38:45". */
    hours: string;
    nameLines: Cell;

    /** The shifts in each of the seven days' cells. */
    shiftsByDay: readonly CellShift[][];
}

/**
 * Reads the schedule from the report's pages.
 *
 * @param today tells which year the week is in, which the report does not say
 * @throws ScheduleError when the pages are not that report, or have no technicians in them
 */
export function readWeeklySchedule(pages: readonly PdfPage[], today: Date): WeeklySchedule {
    const { cellRows, isPastLastPage } = readCells(pages);
    const header = findHeader(cellRows);
    if (!header) {
        throw new ScheduleError(
            'That PDF is not a weekly schedule from Employee Self Service: the seven days of its table were not found.'
        );
    }

    const rows = cellRows.flatMap((cells) => readRow(cells, header.firstDayColumn) ?? []);
    const dates = findWeekDates(header.labels, today);
    const { technicianRows, isLastGroup } = listTechnicianRows(rows);
    if (technicianRows.length === 0) {
        throw new ScheduleError('That schedule has no technicians in it: its Technician table was not found.');
    }

    const nameEdge = Math.max(...rows.flatMap((row) => row.nameLines.map((line) => line.right)));
    const technicians: ScheduledTechnician[] = [];
    const days = dates.map((date) => ({ date, shifts: [] as Shift[] }));
    for (const row of technicianRows) {
        const names = readNames(joinNameLines(row.nameLines, nameEdge));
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

    return { days, technicians, isCutShort: isPastLastPage && isLastGroup };
}

/**
 * Reads the cells between the ruled lines: a list of rows, top to bottom, each with its cells from left to right.
 *
 * The pages are laid end to end first. Safari cuts the report wherever a page ends, in the middle of a row too, and the
 * row's other half is at the top of the next page.
 */
function readCells(pages: readonly PdfPage[]): { cellRows: Cell[][]; isPastLastPage: boolean } {
    const texts: PageText[] = [];
    const rowLines: number[] = [];
    let pageTop = 0;
    for (const page of pages) {
        const distanceDown = pageTop - page.top;
        for (const text of page.texts) {
            if (text.baseline > page.top && text.baseline <= page.bottom) {
                texts.push({ ...text, baseline: text.baseline + distanceDown });
            }
        }
        rowLines.push(...page.rowLines.map((line) => line + distanceDown));
        pageTop += page.bottom - page.top;
    }

    const columns = pairLines(pages.flatMap((page) => page.columnLines));
    const cellRows = pairLines(rowLines).map(([top, bottom]) => {
        const rowTexts = texts.filter((text) => text.baseline > top && text.baseline <= bottom);

        return columns.map(([left, right]) =>
            listLines(rowTexts.filter((text) => text.left >= left && text.left < right))
        );
    });

    return { cellRows, isPastLastPage: Math.max(...rowLines) > pageTop };
}

/**
 * Each ruled line with the one after it: the two sides of every row, or of every column.
 */
function pairLines(ruledLines: readonly number[]): [number, number][] {
    const lines: number[] = [];
    for (const line of [...ruledLines].sort((a, b) => a - b)) {
        if (lines.length === 0 || line - lines[lines.length - 1] > SAME_RULED_LINE) {
            lines.push(line);
        }
    }

    return lines.slice(1).map((line, lineIndex) => [lines[lineIndex], line]);
}

/**
 * Finds the top of the table: the row that has the week's seven dates, and the column the first of them is in.
 */
function findHeader(cellRows: readonly Cell[][]): { labels: DayLabel[]; firstDayColumn: number } | undefined {
    for (const cells of cellRows) {
        const matches = cells.map((cell) => DAY_LABEL.exec(joinLines(cell, ' ')));
        const firstDayColumn = matches.findIndex((match) => match !== null);
        const labels = matches
            .slice(firstDayColumn, firstDayColumn + DAYS_PER_WEEK)
            .flatMap((match) => (match ? { dayOfMonth: match[1], month: match[2], weekday: match[3] } : []));

        if (labels.length === DAYS_PER_WEEK) {
            return { labels, firstDayColumn };
        }
    }

    return undefined;
}

/**
 * Reads a row: its name before the seven days, and its hours after them. Undefined for a row without hours: the table's
 * top, and the row of the pharmacy's opening hours.
 */
function readRow(cells: readonly Cell[], firstDayColumn: number): Row | undefined {
    const nameLines = cells[firstDayColumn - 1] ?? [];

    // The hours may be broken too, where the column is narrow: "220:1", "5".
    const hours = joinLines(cells[firstDayColumn + DAYS_PER_WEEK] ?? [], '');
    if (!HOURS.test(hours)) {
        return undefined;
    }

    return {
        hours,
        nameLines,
        shiftsByDay: cells.slice(firstDayColumn, firstDayColumn + DAYS_PER_WEEK).map(readShifts),
    };
}

function joinLines(lines: Cell, separator: string): string {
    return lines.map((line) => line.text).join(separator);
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
 * The lines of a cell, top to bottom.
 */
function listLines(cellTexts: readonly PageText[]): TextLine[] {
    return groupByLine(cellTexts).map((pieces) => {
        const lastPiece = pieces[pieces.length - 1];
        const text = pieces
            .map(
                (piece, pieceIndex) =>
                    (pieceIndex > 0 && isApart(pieces[pieceIndex - 1], piece) ? ' ' : '') + piece.text
            )
            .join('');

        return {
            text: text.replace(/\s+/g, ' ').trim(),
            right: lastPiece.left + lastPiece.width,
            fontSize: pieces[0].fontSize,
        };
    });
}

/**
 * Reads the shifts in one day's cell, top to bottom.
 */
function readShifts(cell: Cell): CellShift[] {
    // The whole cell as one text, so a shift is found however its line was broken.
    const cellText = joinLines(cell, '\n');
    const matches = [...cellText.matchAll(TIME_RANGE)];
    const shifts: CellShift[] = [];
    matches.forEach((match, matchIndex) => {
        const [, startHour, startMinute, startHalf, endHour, endMinute, endHalf, code] = match;
        const startMinutes = toMinutes(startHour, startMinute, startHalf);
        const endMinutes = toMinutes(endHour, endMinute, endHalf);

        // Times that end at or before their start run past midnight. The board has the shift until midnight.
        const isPastMidnight = endMinutes <= startMinutes;
        const lengthMinutes = endMinutes - startMinutes + (isPastMidnight ? MINUTES_PER_DAY : 0);
        if (code !== MEAL_CODE) {
            shifts.push({
                startTime: findTimeAt(startMinutes),
                endTime: findTimeAt(isPastMidnight ? MINUTES_PER_DAY : endMinutes),
                isElsewhere: false,
                code: code.toUpperCase(),
                paidMinutes: lengthMinutes,
            });
        }

        const shift = shifts[shifts.length - 1];
        if (shift) {
            shift.paidMinutes -= code === MEAL_CODE ? lengthMinutes : 0;

            // The lines before the next times say which pharmacy the shift is worked at, when it is another one.
            const linesUnder = cellText.slice(match.index + match[0].length, matches[matchIndex + 1]?.index);
            shift.isElsewhere ||= PHARMACY_NUMBER.test(linesUnder);
        }
    });

    return shifts;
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
 * The rows under the Technician heading, down to the next heading, and whether they are the last of the table. A
 * person's name has a comma ("DOE, JANE"), and a heading has none.
 */
function listTechnicianRows(rows: readonly Row[]): { technicianRows: Row[]; isLastGroup: boolean } {
    const technicianRows: Row[] = [];
    let isTechnicianGroup = false;
    for (const row of rows) {
        const name = joinLines(row.nameLines, '');
        const isPerson = name.includes(',');
        if (isPerson && isTechnicianGroup) {
            technicianRows.push(row);
        }
        if (!isPerson && name !== '') {
            isTechnicianGroup = name.replace(/\s/g, '').toLowerCase().includes(TECHNICIAN_HEADING);
        }
    }

    return { technicianRows, isLastGroup: isTechnicianGroup };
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
 * @param nameEdge where the column's furthest line ends, which is about how far a line can go
 */
function joinNameLines(nameLines: Cell, nameEdge: number): string {
    let name = '';
    nameLines.forEach((line, lineIndex) => {
        const lineAbove = nameLines[lineIndex - 1];
        if (lineAbove) {
            // No letter is wider than the font's size.
            const hadRoom = lineAbove.right + line.fontSize <= nameEdge;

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
