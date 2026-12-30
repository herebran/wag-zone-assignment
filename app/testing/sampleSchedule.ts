/**
 * A week's schedule for the tests, laid out the way Employee Self Service prints it: the same columns, every cell
 * centred on its row, long names broken over several lines, and the table carried over several pages. The result is
 * the text and the ruled lines a PDF reader finds in such a report (lib/schedulePdf.ts). Everyone in it is made up.
 *
 * The week is 2026-11-12 to 2026-11-18, which starts on the day the tests' clock is set to.
 */
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import type { PageText, PdfPage } from '@/lib/schedule';

/**
 * A shift in a day's cell, as the report writes it.
 */
export interface SampleShift {
    /** "08:45a - 05:00p" */
    times: string;

    /** The job's letters, written after the times: "TK". */
    code: string;

    /** The meal's times, when the shift has one: "01:45p - 02:15p". */
    meal?: string;

    /** The lines the report adds under a shift worked at another pharmacy. */
    pharmacy?: readonly string[];
}

/** A day's cell: a shift, a day off, or nothing. */
export type SampleCell = SampleShift | 'Day Off' | null;

export interface SamplePerson {
    /** "DOE, JANE" */
    name: string;

    /** The week's seven cells. */
    cells: readonly SampleCell[];

    /** The hours printed at the end of the row. Left out, they are what the shifts add up to. */
    hours?: string;
}

export interface SampleGroup {
    heading: string;
    people: readonly SamplePerson[];
}

export const SAMPLE_WEEK: readonly string[] = [
    '2026-11-12',
    '2026-11-13',
    '2026-11-14',
    '2026-11-15',
    '2026-11-16',
    '2026-11-17',
    '2026-11-18',
];

const SAMPLE_DAY_LABELS: readonly string[] = [
    '12 Nov (Thu)',
    '13 Nov (Fri)',
    '14 Nov (Sat)',
    '15 Nov (Sun)',
    '16 Nov (Mon)',
    '17 Nov (Tue)',
    '18 Nov (Wed)',
];

function shift(times: string, meal?: string, code = 'TK'): SampleShift {
    return { times, code, meal };
}

const OFF = 'Day Off';
const ELSEWHERE: SampleShift = {
    times: '09:00a - 05:00p',
    code: 'TK',
    meal: '01:00p - 01:30p',
    pharmacy: ['04321S - 04321S-', 'NEC OF ELM &', 'MAIN'],
};

/**
 * The sample week. Thursday is a full day, staggered the way a pharmacy's weekdays are. Friday has someone away at
 * another pharmacy and odd times. On the weekend three open and close together. Monday has a day off, Tuesday nobody,
 * and Wednesday one technician alone for a morning.
 */
// name: Thu, Fri, Sat, Sun, Mon, Tue, Wed
export const SAMPLE_GROUPS: readonly SampleGroup[] = [
    {
        heading: 'Front End',
        people: [
            {
                name: 'WINTERBOTTOM, CHARLOTTE',
                cells: [shift('07:00a - 03:30p', '11:00a - 11:30a', 'CA'), null, null, null, null, null, null],
            },
            // A shift that runs past midnight.
            { name: 'ROSS, AL', cells: [null, { times: '05:00p - 01:00a', code: 'CA' }, null, null, null, null, null] },
        ],
    },
    {
        heading: 'Leadership',
        people: [
            {
                name: 'FISHER, DANA',
                cells: [shift('08:00a - 05:00p', undefined, 'LD'), null, null, null, null, null, null],
            },
        ],
    },
    {
        heading: 'Technician',
        people: [
            {
                name: 'DOE, JANE',
                cells: [
                    shift('08:45a - 05:00p', '12:00p - 12:30p'),
                    shift('08:30a - 04:30p', '12:00p - 12:30p'),
                    shift('08:45a - 06:00p', '01:00p - 01:30p'),
                    null,
                    OFF,
                    null,
                    null,
                ],
            },
            {
                name: 'LEE, SAMUEL',
                cells: [
                    shift('08:45a - 05:00p', '01:45p - 02:15p'),
                    shift('08:45a - 05:00p', '01:00p - 01:30p'),
                    null,
                    shift('09:45a - 06:00p', '01:30p - 02:00p'),
                    shift('08:45a - 04:00p', '12:00p - 12:30p'),
                    null,
                    null,
                ],
            },
            {
                name: 'GARCIA-LOPEZ, MARIA',
                cells: [
                    shift('10:00a - 07:00p', '02:45p - 03:15p'),
                    ELSEWHERE,
                    shift('08:45a - 06:00p', '01:00p - 01:30p'),
                    shift('09:45a - 06:00p', '01:30p - 02:00p'),
                    shift('10:00a - 07:00p', '02:15p - 02:45p'),
                    null,
                    null,
                ],
            },
            {
                name: 'HERNANDEZ, ALEJANDRO',
                cells: [
                    shift('11:00a - 08:00p', '04:15p - 04:45p'),
                    shift('12:00p - 09:00p', '04:15p - 04:45p'),
                    shift('08:45a - 06:00p', '01:00p - 01:30p'),
                    null,
                    shift('12:00p - 09:00p', '04:15p - 04:45p'),
                    null,
                    null,
                ],
            },
            {
                name: 'DE LA CRUZ, ANA',
                cells: [
                    shift('12:00p - 09:00p', '04:15p - 04:45p'),
                    shift('02:00p - 09:00p', '05:15p - 05:45p'),
                    null,
                    shift('09:45a - 06:00p', '01:30p - 02:00p'),
                    shift('02:00p - 09:00p', '05:15p - 05:45p'),
                    null,
                    null,
                ],
            },
            {
                name: "O'NEIL, PAT",
                cells: [
                    shift('02:00p - 09:00p', '05:15p - 05:45p'),
                    null,
                    null,
                    null,
                    null,
                    null,
                    shift('09:00a - 01:00p'),
                ],
            },
        ],
    },
    {
        heading: 'Pharmacist',
        people: [
            {
                name: 'QUILL, ROBIN',
                cells: [
                    shift('09:00a - 09:00p', undefined, 'PH'),
                    { ...ELSEWHERE, code: 'PH' },
                    null,
                    null,
                    null,
                    shift('09:00a - 09:00p', undefined, 'PH'),
                    null,
                ],
            },
        ],
    },
];

/**
 * A technician who also works as a cashier, for the tests that add them to the Technician group. The report lists their
 * whole week there: a cashier on the Thursday (CA), on the ad tags on the Saturday (AD), and the pharmacy's cashier on
 * the Monday (PC).
 */
export const SAMPLE_CASHIER: SamplePerson = {
    name: 'PARK, RILEY',
    cells: [
        shift('07:30a - 03:30p', '11:15a - 11:45a', 'CA'),
        null,
        shift('08:00a - 04:00p', '11:45a - 12:15p', 'AD'),
        null,
        shift('09:00a - 05:00p', '12:45p - 01:15p', 'PC'),
        null,
        null,
    ],
};

/**
 * The sample week with someone more at the end of its Technician group.
 */
export function addTechnician(person: SamplePerson): SampleGroup[] {
    return SAMPLE_GROUPS.map((group) =>
        group.heading === 'Technician' ? { ...group, people: [...group.people, person] } : group
    );
}

/**
 * How a browser puts the report on paper, in points.
 */
export interface SamplePaper {
    /** Where the part of a page that holds the report starts and ends. */
    top: number;
    bottom: number;

    /** Where the table starts on the first page, from the top of that part. */
    tableTop: number;

    /** The lines on both sides of every column: the names, the seven days and the hours. */
    columnLines: readonly number[];

    /** Whether a row that does not fit the page is cut in two. Otherwise it starts the next page. */
    isCuttingRows: boolean;

    /** What the browser adds to every page, outside the report. */
    margins: readonly PageText[];
}

/** A letter page on its side, as Firefox prints it on a computer. */
const COMPUTER_PAPER: SamplePaper = {
    top: 15,
    bottom: 597,
    tableTop: 74.5,
    columnLines: listColumnLines(14.8, 60.9, 91.4),
    isCuttingRows: false,
    margins: [],
};

/** An upright page, as Safari prints it on an iPhone: narrow columns, and rows cut wherever the page ends. */
export const IPHONE_PAPER: SamplePaper = {
    top: 35.7,
    bottom: 620.8,
    tableTop: 74.5,
    columnLines: listColumnLines(37.8, 37.3, 56.4),
    isCuttingRows: true,
    margins: [
        { text: 'https://example.com/schedule', left: 35.7, baseline: 662.5, width: 90, fontSize: 6.25 },
        { text: '11/12/26, 5:03 PM', left: 453.6, baseline: 662.5, width: 54, fontSize: 6.25 },
        { text: 'Page 1 of 3', left: 474.1, baseline: 669.9, width: 33, fontSize: 6.25 },
    ],
};

/** The names and the hours have columns of the same width, and so have the seven days. */
function listColumnLines(left: number, nameWidth: number, dayWidth: number): number[] {
    const firstDay = left + nameWidth;
    const days = Array.from({ length: 8 }, (_day, dayIndex) => firstDay + dayIndex * dayWidth);

    return [left, ...days, days[7] + nameWidth];
}

/** How far right of its column's line a text starts. A shift starts a little left of the date above it. */
const COLUMN_INSET = 8.2;
const HOURS_INSET = 3.5;
const CELL_INSET = 4.5;

/** What a column is wider than its widest line by. A text that is wider is broken. */
const COLUMN_PADDING = 11;

/** A day's column narrower than this has a shift's start and end on two lines. */
const NARROW_DAY = 80;

/** How far below the top of a page the next row starts, when the page before had no room for it. */
const NEXT_PAGE_INSET = 3;

/** The text sizes and the distances from one line to the next. */
const FONT_SIZE = 10.5;
const SMALL_FONT_SIZE = 8.25;
const LINE_HEIGHT = 15;
const MEAL_GAP = 26.8;
const PHARMACY_GAP = 12.7;
const PHARMACY_LINE_HEIGHT = 11.75;

/** What a row is taller than its tallest cell by. */
const ROW_PADDING = 21.5;

const pdf = await PDFDocument.create();
const REGULAR = pdf.embedStandardFont(StandardFonts.Helvetica);
const BOLD = pdf.embedStandardFont(StandardFonts.HelveticaBold);

/**
 * A line of a cell: how far below the cell's first line it is, and its pieces of text, each with how far right of the
 * cell's left edge it starts.
 */
interface CellLine {
    down: number;
    fontSize: number;
    font: PDFFont;
    pieces: readonly { text: string; right: number }[];
}

/**
 * Lays a schedule out as the report does, and returns its pages.
 */
export function layOutSchedule(
    groups: readonly SampleGroup[] = SAMPLE_GROUPS,
    dayLabels: readonly string[] = SAMPLE_DAY_LABELS,
    paper: SamplePaper = COMPUTER_PAPER
): PdfPage[] {
    const { columnLines } = paper;
    const pageHeight = paper.bottom - paper.top;
    const measureRoom = (column: number) => columnLines[column + 1] - columnLines[column] - COLUMN_PADDING;
    const nameRoom = measureRoom(0);
    const dayRoom = measureRoom(1);
    const hoursRoom = measureRoom(8);
    const isNarrow = columnLines[2] - columnLines[1] < NARROW_DAY;

    // Places are measured down from the top of the first page, as if the pages were one long one.
    const pages: { texts: PageText[]; rowLines: number[]; columnLines: number[] }[] = [];
    const openPage = (down: number) => {
        const pageIndex = Math.floor(down / pageHeight);
        while (pages.length <= pageIndex) {
            pages.push({ texts: [...paper.margins], rowLines: [], columnLines: [] });
        }

        return { page: pages[pageIndex], pageIndex, pageDown: paper.top - pageIndex * pageHeight };
    };

    const write = (line: CellLine, left: number, down: number) => {
        const { page, pageDown } = openPage(down);
        for (const piece of line.pieces) {
            page.texts.push({
                text: piece.text,
                left: left + piece.right,
                baseline: down + pageDown,
                width: line.font.widthOfTextAtSize(piece.text, line.fontSize),
                fontSize: line.fontSize,
            });
        }
    };

    let top = paper.tableTop;

    /**
     * Writes a row: its name, its seven cells and its hours, each centred on the row, and the lines around it.
     *
     * @param nameDrop how far below the middle of its cell the name's block ends: a person's name has an empty line
     *   under it
     */
    const writeRow = (nameLines: CellLine[], nameDrop: number, cells: CellLine[][], hours: CellLine[]) => {
        const nameHeight = Math.max(0, nameLines.length - 1) * LINE_HEIGHT + nameDrop;
        const height = Math.max(nameHeight, ...[...cells, hours].map(measureHeight)) + ROW_PADDING;
        const { pageIndex } = openPage(top);
        if (!paper.isCuttingRows && top + height > (pageIndex + 1) * pageHeight - NEXT_PAGE_INSET) {
            top = (pageIndex + 1) * pageHeight + NEXT_PAGE_INSET;
        }

        const middle = top + height / 2;
        const writeCell = (lines: CellLine[], left: number, cellHeight = measureHeight(lines)) => {
            for (const line of lines) {
                write(line, left, middle - cellHeight / 2 + line.down);
            }
        };
        writeCell(nameLines, columnLines[0] + COLUMN_INSET, nameHeight);
        cells.forEach((lines, dayIndex) => writeCell(lines, columnLines[dayIndex + 1] + COLUMN_INSET));
        writeCell(hours, columnLines[8] + HOURS_INSET);

        // A row that is cut has all its lines drawn on both pages, past the end of the first and above the second.
        const bottom = top + height;
        for (const down of new Set([top, bottom])) {
            const { page, pageDown } = openPage(down);
            page.rowLines.push(top + pageDown, bottom + pageDown);
            page.columnLines.push(...columnLines);
        }
        top = bottom;
    };

    // The top of the first page: the report's title, the week, and the table's heading with its seven dates.
    write(createLine('Employee Self Service', REGULAR, 12), 145.8, 28.3);
    write(createLine(`${dayLabels[0]} - ${dayLabels[6]}`, BOLD, SMALL_FONT_SIZE), columnLines[0] + 4, 58.4);
    writeRow(
        [],
        0,
        dayLabels.map((label) => stackLines(breakText(label, BOLD, dayRoom), BOLD)),
        stackLines(['Total', 'Hours'], BOLD)
    );

    const layOutHours = (minutes: number, fontSize = FONT_SIZE) =>
        stackLines(breakText(formatHours(minutes), REGULAR, hoursRoom, fontSize), REGULAR, fontSize);

    // The two rows above the groups: everyone's hours for each day, then the hours the place is open.
    const everyone = groups.flatMap((group) => group.people);
    writeRow(
        stackLines(breakText('Total Scheduled', REGULAR, nameRoom), REGULAR),
        0,
        dayLabels.map((_label, dayIndex) => [createLine(formatHours(sumDay(everyone, dayIndex)), REGULAR)]),
        layOutHours(sum(everyone.map(sumPerson)))
    );
    writeRow(
        stackLines(breakText('Opening Hours', REGULAR, nameRoom), REGULAR),
        0,
        dayLabels.map(() => stackLines(isNarrow ? ['07:00a -', '11:00p'] : ['07:00a - 11:00p'], REGULAR)),
        []
    );

    for (const group of groups) {
        writeRow(
            stackLines(breakText(group.heading, BOLD, nameRoom), BOLD),
            0,
            dayLabels.map((_label, dayIndex) => [createLine(formatHours(sumDay(group.people, dayIndex)), REGULAR)]),
            layOutHours(sum(group.people.map(sumPerson)), 9)
        );
        for (const person of group.people) {
            writeRow(
                stackLines(breakText(person.name, REGULAR, nameRoom), REGULAR),
                LINE_HEIGHT,
                person.cells.map((cell) => layOutCell(cell, isNarrow ? dayRoom : null)),
                person.hours ? [createLine(person.hours, REGULAR)] : layOutHours(sumPerson(person))
            );
        }
    }

    return pages.map((page) => ({ ...page, top: paper.top, bottom: paper.bottom }));
}

function createLine(text: string, font: PDFFont, fontSize = FONT_SIZE, down = 0): CellLine {
    return { down, fontSize, font, pieces: [{ text, right: 0 }] };
}

function stackLines(lines: readonly string[], font: PDFFont, fontSize = FONT_SIZE): CellLine[] {
    return lines.map((text, lineIndex) => createLine(text, font, fontSize, lineIndex * LINE_HEIGHT));
}

function measureHeight(lines: readonly CellLine[]): number {
    return Math.max(0, ...lines.map((line) => line.down));
}

/**
 * A day's cell as the report lays it out: the shift's times with its letters under them, then the other pharmacy's
 * lines, smaller, then the meal's times. The cell's text is a little left of the date above it.
 *
 * @param narrowRoom how wide a line can be, in a column too narrow for a shift's times. Null in a wider one.
 */
function layOutCell(cell: SampleCell, narrowRoom: number | null): CellLine[] {
    if (cell === null) {
        return [];
    }
    if (cell === 'Day Off') {
        return [{ down: 0, fontSize: SMALL_FONT_SIZE, font: REGULAR, pieces: [{ text: 'Day Off', right: 11.3 }] }];
    }

    const lines: CellLine[] = [];
    const addLine = (down: number, fontSize: number, pieces: readonly (readonly [text: string, right: number])[]) =>
        lines.push({
            down: measureHeight(lines) + down,
            fontSize,
            font: BOLD,
            pieces: pieces.map(([text, right]) => ({ text, right: right - CELL_INSET })),
        });

    const [start, end] = cell.times.split(' - ');
    if (narrowRoom === null) {
        addLine(0, FONT_SIZE, [
            [start, 0],
            ['-', 35.6],
            [end, 42],
        ]);
    } else {
        addLine(0, FONT_SIZE, [[`${start} -`, 0]]);
        addLine(LINE_HEIGHT, FONT_SIZE, [[end, 0]]);
    }
    addLine(LINE_HEIGHT, FONT_SIZE, [[`(${cell.code})`, 0]]);

    const pharmacy = cell.pharmacy ?? [];
    const pharmacyLines =
        narrowRoom === null || pharmacy.length === 0
            ? pharmacy
            : breakText(pharmacy.join(' '), BOLD, narrowRoom, SMALL_FONT_SIZE);
    pharmacyLines.forEach((text, lineIndex) => {
        // The first line starts after a small picture of a house.
        const isFirst = lineIndex === 0;
        addLine(isFirst ? PHARMACY_GAP : PHARMACY_LINE_HEIGHT, SMALL_FONT_SIZE, [[text, isFirst ? 13.5 : 0]]);
    });

    if (cell.meal) {
        const [mealStart, mealEnd] = cell.meal.split(' - ');
        addLine(MEAL_GAP, FONT_SIZE, [
            [mealStart, 0],
            ['-', 42],
        ]);
        if (narrowRoom === null) {
            addLine(LINE_HEIGHT, FONT_SIZE, [
                [mealEnd, 0],
                ['(m)', 39.1],
            ]);
        } else {
            addLine(LINE_HEIGHT, FONT_SIZE, [[mealEnd, 0]]);
            addLine(LINE_HEIGHT, FONT_SIZE, [['(m)', 0]]);
        }
    }

    return lines;
}

/**
 * Breaks a text into the lines a narrow column gives it, as a browser does: at a space or after a hyphen where it can,
 * and in the middle of a word that is too wide for a line by itself.
 *
 * @param room the widest a line can be
 */
function breakText(text: string, font: PDFFont, room: number, fontSize = FONT_SIZE): string[] {
    const fits = (part: string) => font.widthOfTextAtSize(part, fontSize) <= room;
    const lines: string[] = [];
    let line = '';

    // Words, each keeping the hyphen it ends with. A space between two words is put back when they share a line.
    for (let word of text.split(/ |(?<=-)/)) {
        const isAfterHyphen = line.endsWith('-');
        const joined = line === '' || isAfterHyphen ? line + word : `${line} ${word}`;
        if (fits(joined)) {
            line = joined;
            continue;
        }

        if (line !== '') {
            lines.push(line);
        }
        while (!fits(word)) {
            let length = word.length - 1;
            while (!fits(word.slice(0, length))) {
                length -= 1;
            }
            lines.push(word.slice(0, length));
            word = word.slice(length);
        }
        line = word;
    }

    return [...lines, line];
}

/**
 * Minutes since midnight of a time as the report writes it: "08:45a".
 */
function readMinutes(time: string): number {
    const [, hour, minute, half] = /^(\d+):(\d+)([ap])$/.exec(time)!;

    return ((Number(hour) % 12) + (half === 'p' ? 12 : 0)) * 60 + Number(minute);
}

/**
 * How long "08:45a - 05:00p" lasts, in minutes. Times that end at or before their start run past midnight.
 */
function measureTimes(times: string): number {
    const [start, end] = times.split(' - ').map(readMinutes);

    return end > start ? end - start : end - start + 24 * 60;
}

/**
 * The minutes the report counts for a cell: the shift without its meal.
 */
function sumCell(cell: SampleCell): number {
    if (cell === null || cell === 'Day Off') {
        return 0;
    }

    return measureTimes(cell.times) - (cell.meal ? measureTimes(cell.meal) : 0);
}

function sumPerson(person: SamplePerson): number {
    return sum(person.cells.map(sumCell));
}

function sumDay(people: readonly SamplePerson[], dayIndex: number): number {
    return sum(people.map((person) => sumCell(person.cells[dayIndex])));
}

function sum(numbers: readonly number[]): number {
    return numbers.reduce((total, number) => total + number, 0);
}

function formatHours(minutes: number): string {
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
