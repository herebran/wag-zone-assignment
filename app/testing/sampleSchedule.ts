/**
 * A week's schedule for the tests, laid out the way Employee Self Service prints it: the same columns, every cell
 * centred on its row, long names broken over several lines, and the table carried over several pages. The result is
 * the text a PDF reader finds in such a report (lib/schedulePdf.ts). Everyone in it is made up.
 *
 * The week is 2026-11-12 to 2026-11-18, which starts on the day the tests' clock is set to.
 */
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import type { PageText } from '@/lib/schedule';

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

/** The page, in points: a letter page on its side, with the table starting lower on the first page. */
const PAGE_BOTTOM = 594;
const FIRST_PAGE_TOP = 126;
const NEXT_PAGE_TOP = 18;

/** The table's columns. A cell's text starts a little left of the date above it. */
const NAME_LEFT = 23;
const FIRST_DAY_LEFT = 83.9;
const DAY_WIDTH = 91.4;
const CELL_INSET = 4.5;
const HOURS_LEFT = 719;

/** The widest a line of the names column can be. A name that is wider is broken. */
const NAME_ROOM = 49.9;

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
 * Lays a schedule out as the report does, and returns the text on its pages.
 */
export function layOutSchedule(
    groups: readonly SampleGroup[] = SAMPLE_GROUPS,
    dayLabels: readonly string[] = SAMPLE_DAY_LABELS
): PageText[] {
    const texts: PageText[] = [];
    let pageIndex = 0;
    let top = FIRST_PAGE_TOP;

    const write = (line: CellLine, left: number, baseline: number) => {
        for (const piece of line.pieces) {
            texts.push({
                pageIndex,
                text: piece.text,
                left: left + piece.right,
                baseline,
                width: line.font.widthOfTextAtSize(piece.text, line.fontSize),
                fontSize: line.fontSize,
            });
        }
    };

    /**
     * Writes a row: its name, its seven cells and its hours, each centred on the row. A row that does not fit the page
     * starts the next one.
     *
     * @param nameDrop how far below the middle of its cell the name's block ends: a person's name has an empty line
     *   under it
     */
    const writeRow = (nameLines: CellLine[], nameDrop: number, cells: CellLine[][], hours: CellLine[]) => {
        const nameHeight = (nameLines.length - 1) * LINE_HEIGHT + nameDrop;
        const height = Math.max(nameHeight, ...cells.map(measureHeight)) + ROW_PADDING;
        if (top + height > PAGE_BOTTOM) {
            pageIndex += 1;
            top = NEXT_PAGE_TOP;
        }

        const middle = top + height / 2;
        const writeCell = (lines: CellLine[], left: number, cellHeight = measureHeight(lines)) => {
            for (const line of lines) {
                write(line, left, middle - cellHeight / 2 + line.down);
            }
        };
        writeCell(nameLines, NAME_LEFT, nameHeight);
        cells.forEach((lines, dayIndex) => writeCell(lines, FIRST_DAY_LEFT + dayIndex * DAY_WIDTH));
        writeCell(hours, HOURS_LEFT);
        top += height;
    };

    // The top of the first page: the report's title, the week, and the table's heading with its seven dates.
    write(createLine('Employee Self Service', REGULAR, 12), 145.8, 43.3);
    write(createLine(`${dayLabels[0]} - ${dayLabels[6]}`, BOLD, SMALL_FONT_SIZE), 18.75, 73.4);
    dayLabels.forEach((label, dayIndex) =>
        write(createLine(label, BOLD), FIRST_DAY_LEFT + dayIndex * DAY_WIDTH, 107.75)
    );
    write(createLine('Total', BOLD), HOURS_LEFT, 100.25);
    write(createLine('Hours', BOLD), HOURS_LEFT, 115.25);

    // The two rows above the groups: everyone's hours for each day, then the hours the place is open.
    const everyone = groups.flatMap((group) => group.people);
    writeRow(
        stackLines(['Total', 'Scheduled'], REGULAR),
        0,
        dayLabels.map((_label, dayIndex) => [createLine(formatHours(sumDay(everyone, dayIndex)), REGULAR)]),
        [createLine(formatHours(sum(everyone.map(sumPerson))), REGULAR)]
    );
    writeRow(
        stackLines(['Opening', 'Hours'], REGULAR),
        0,
        dayLabels.map(() => [createLine('07:00a - 11:00p', REGULAR)]),
        []
    );

    for (const group of groups) {
        writeRow(
            stackLines(breakName(group.heading, BOLD), BOLD),
            0,
            dayLabels.map((_label, dayIndex) => [createLine(formatHours(sumDay(group.people, dayIndex)), REGULAR)]),
            [createLine(formatHours(sum(group.people.map(sumPerson))), REGULAR, 9)]
        );
        for (const person of group.people) {
            writeRow(stackLines(breakName(person.name, REGULAR), REGULAR), LINE_HEIGHT, person.cells.map(layOutCell), [
                createLine(person.hours ?? formatHours(sumPerson(person)), REGULAR),
            ]);
        }
    }

    return texts;
}

function createLine(text: string, font: PDFFont, fontSize = FONT_SIZE, down = 0): CellLine {
    return { down, fontSize, font, pieces: [{ text, right: 0 }] };
}

function stackLines(lines: readonly string[], font: PDFFont): CellLine[] {
    return lines.map((text, lineIndex) => createLine(text, font, FONT_SIZE, lineIndex * LINE_HEIGHT));
}

function measureHeight(lines: readonly CellLine[]): number {
    return Math.max(0, ...lines.map((line) => line.down));
}

/**
 * A day's cell as the report lays it out: the shift's times with its letters under them, then the other pharmacy's
 * lines, smaller, then the meal's times over two lines. The cell's text is a little left of the date above it.
 */
function layOutCell(cell: SampleCell): CellLine[] {
    if (cell === null) {
        return [];
    }
    if (cell === 'Day Off') {
        return [{ down: 0, fontSize: SMALL_FONT_SIZE, font: REGULAR, pieces: [{ text: 'Day Off', right: 11.3 }] }];
    }

    const [start, end] = cell.times.split(' - ');
    const placePieces = (texts: readonly string[], rights: readonly number[]) =>
        texts.map((text, index) => ({ text, right: rights[index] - CELL_INSET }));
    const lines: CellLine[] = [
        { down: 0, fontSize: FONT_SIZE, font: BOLD, pieces: placePieces([start, '-', end], [0, 35.6, 42]) },
        { down: LINE_HEIGHT, fontSize: FONT_SIZE, font: BOLD, pieces: placePieces([`(${cell.code})`], [0]) },
    ];
    let down = LINE_HEIGHT;

    (cell.pharmacy ?? []).forEach((text, lineIndex) => {
        down += lineIndex === 0 ? PHARMACY_GAP : PHARMACY_LINE_HEIGHT;

        // The first line starts after a small picture of a house.
        const right = lineIndex === 0 ? 13.5 : 0;
        lines.push({ down, fontSize: SMALL_FONT_SIZE, font: BOLD, pieces: placePieces([text], [right]) });
    });

    if (cell.meal) {
        const [mealStart, mealEnd] = cell.meal.split(' - ');
        const mealDown = down + MEAL_GAP;
        down = mealDown + LINE_HEIGHT;
        lines.push(
            { down: mealDown, fontSize: FONT_SIZE, font: BOLD, pieces: placePieces([mealStart, '-'], [0, 42]) },
            { down, fontSize: FONT_SIZE, font: BOLD, pieces: placePieces([mealEnd, '(m)'], [0, 39.1]) }
        );
    }

    return lines;
}

/**
 * Breaks a name into the lines the narrow names column gives it, as a browser does: at a space or after a hyphen
 * where it can, and in the middle of a word that is too wide for a line by itself.
 */
function breakName(name: string, font: PDFFont): string[] {
    const fits = (text: string) => font.widthOfTextAtSize(text, FONT_SIZE) <= NAME_ROOM;
    const lines: string[] = [];
    let line = '';

    // Words, each keeping the hyphen it ends with. A space between two words is put back when they share a line.
    for (let word of name.split(/ |(?<=-)/)) {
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
