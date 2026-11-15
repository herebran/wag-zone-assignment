import { addDays, format } from 'date-fns';

/**
 * A made-up weekly schedule as a web page, laid out like the report Employee Self Service prints: one table, with a
 * narrow column of names, a column for each of the week's seven days, and each row's hours at the right. A test
 * prints it to a PDF, the way a pharmacy saves the real one, and gives that to the app.
 *
 * The week starts on the day it is given. On that day six technicians are in, staggered the way a weekday is. One is
 * at another pharmacy the day after, and one has that day off.
 */

/** A day's cell: a shift (its times, then its meal's times), a shift at another pharmacy, a day off, or nothing. */
type Cell = readonly [times: string, meal?: string] | 'elsewhere' | 'off' | null;

interface Person {
    name: string;

    /** The job's letters, written after each shift's times. */
    code: string;

    /** The cells of the week's first three days. Nobody is in on the other four. */
    cells: readonly Cell[];

    /** The row's hours: its shifts, less their meals. */
    hours: string;
}

interface Group {
    heading: string;

    /** The group's hours on each of the first three days. */
    dayHours: readonly string[];

    /** The group's hours for the week. */
    hours: string;
    people: readonly Person[];
}

const DAYS_PER_WEEK = 7;

// name, job, the first three days' cells, hours
const GROUPS: readonly Group[] = [
    {
        heading: 'Front End',
        dayHours: ['08:00', '00:00', '00:00'],
        hours: '08:00',
        people: [
            {
                name: 'WINTERBOTTOM, CHARLOTTE',
                code: 'CA',
                cells: [['07:00a - 03:30p', '11:00a - 11:30a']],
                hours: '08:00',
            },
        ],
    },
    {
        heading: 'Technician',
        dayHours: ['47:30', '23:15', '17:30'],
        hours: '88:15',
        people: [
            {
                name: 'DOE, JANE',
                code: 'TK',
                cells: [
                    ['08:45a - 05:00p', '12:00p - 12:30p'],
                    ['08:45a - 05:00p', '12:00p - 12:30p'],
                ],
                hours: '15:30',
            },
            {
                name: 'LEE, SAMUEL',
                code: 'TK',
                cells: [['08:45a - 05:00p', '01:45p - 02:15p'], null, ['08:45a - 06:00p', '01:00p - 01:30p']],
                hours: '16:30',
            },
            {
                name: 'GARCIA-LOPEZ, MARIA',
                code: 'TK',
                cells: [['10:00a - 07:00p', '02:45p - 03:15p'], 'elsewhere'],
                hours: '16:30',
            },
            {
                name: 'HERNANDEZ, ALEJANDRO',
                code: 'TK',
                cells: [['11:00a - 08:00p', '04:15p - 04:45p'], 'off', ['08:45a - 06:00p', '01:00p - 01:30p']],
                hours: '17:15',
            },
            { name: 'DE LA CRUZ, ANA', code: 'TK', cells: [['12:00p - 09:00p', '04:15p - 04:45p']], hours: '08:30' },
            {
                name: "O'NEIL, PAT",
                code: 'TK',
                cells: [
                    ['02:00p - 09:00p', '05:15p - 05:45p'],
                    ['10:00a - 06:00p', '01:30p - 02:00p'],
                ],
                hours: '14:00',
            },
        ],
    },
    {
        heading: 'Pharmacist',
        dayHours: ['12:00', '00:00', '00:00'],
        hours: '12:00',
        people: [{ name: 'QUILL, ROBIN', code: 'PH', cells: [['09:00a - 09:00p']], hours: '12:00' }],
    },
];

/** The report's look: small text, a narrow names column that breaks a long name anywhere, and every cell centred. */
const STYLES = `
    body { margin: 0; font: 14px/20px Arial, Helvetica, sans-serif; }
    header { display: flex; justify-content: space-between; padding: 12px 0; font-size: 16px; }
    .week { font-size: 11px; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 1px solid #ccc; padding: 9px 6px; vertical-align: middle; text-align: left; overflow-wrap: anywhere; }
    col.name { width: 77px; }
    col.hours { width: 66px; }
    tr { break-inside: avoid; }
    .shift, .meal { font-weight: bold; }
    .meal { margin-top: 16px; word-spacing: 5px; }
    .elsewhere { font-style: italic; }
    .pharmacy { font-size: 11px; line-height: 16px; }
    .off { font-size: 11px; padding-left: 15px; }
`;

/**
 * The schedule's page, for the week that starts on the given day.
 */
export function createSchedulePage(firstDay: Date): string {
    const days = Array.from({ length: DAYS_PER_WEEK }, (_day, dayIndex) => addDays(firstDay, dayIndex));
    const labels = days.map((day) => format(day, "d MMM '('EEE')'"));
    const columns = `<col class="name">${'<col>'.repeat(DAYS_PER_WEEK)}<col class="hours">`;
    const heading = `<tr><th></th>${labels.map((label) => `<th>${label}</th>`).join('')}<th>Total Hours</th></tr>`;
    const rows = GROUPS.map((group) => createGroupRow(group) + group.people.map(createPersonRow).join(''));

    return `<!doctype html>
        <html lang="en">
            <head><meta charset="utf-8"><title>Weekly Schedule - Summary</title><style>${STYLES}</style></head>
            <body>
                <header><span>Employee Self Service</span><span>Weekly Schedule - Summary</span></header>
                <div class="week">${labels[0]} - ${labels[DAYS_PER_WEEK - 1]}</div>
                <table>${columns}${heading}${rows.join('')}</table>
            </body>
        </html>`;
}

function createGroupRow({ heading, dayHours, hours }: Group): string {
    const days = Array.from({ length: DAYS_PER_WEEK }, (_day, dayIndex) => `<td>${dayHours[dayIndex] ?? '00:00'}</td>`);

    return `<tr><td><b>${heading}</b></td>${days.join('')}<td>${hours}</td></tr>`;
}

function createPersonRow({ name, code, cells, hours }: Person): string {
    const days = Array.from({ length: DAYS_PER_WEEK }, (_day, dayIndex) => createCell(cells[dayIndex] ?? null, code));

    // The report leaves an empty line under each name.
    return `<tr><td>${name}<br>&nbsp;</td>${days.join('')}<td>${hours}</td></tr>`;
}

function createCell(cell: Cell, code: string): string {
    if (cell === null) {
        return '<td></td>';
    }
    if (cell === 'off') {
        return '<td><div class="off">Day Off</div></td>';
    }
    if (cell === 'elsewhere') {
        return `<td class="elsewhere">
            <div class="shift"><span>09:00a</span> - <span>05:00p</span> <span>(${code})</span></div>
            <div class="pharmacy">04321S - 04321S-NEC OF ELM &amp; MAIN</div>
        </td>`;
    }

    const [times, meal] = cell;
    const [start, end] = times.split(' - ');
    const shift = `<div class="shift"><span>${start}</span> - <span>${end}</span> <span>(${code})</span></div>`;

    return `<td>${shift}${meal ? `<div class="meal">${meal} (m)</div>` : ''}</td>`;
}
