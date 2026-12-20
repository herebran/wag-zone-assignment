import { describe, expect, it } from 'vitest';
import { readWeeklySchedule, ScheduleError, type PageText, type WeeklySchedule } from '@/lib/schedule';
import {
    addTechnician,
    layOutSchedule,
    SAMPLE_CASHIER,
    SAMPLE_GROUPS,
    SAMPLE_WEEK,
    type SampleGroup,
    type SampleShift,
} from '@/testing/sampleSchedule';

const TODAY = new Date(2026, 10, 12);

/**
 * A day's shifts, one a line: "Jane Doe 08:45-17:00", with "elsewhere" after a shift at another pharmacy and "other
 * job" after one of another job.
 */
function listShifts(schedule: WeeklySchedule, date: string): string[] {
    const day = schedule.days.find((candidate) => candidate.date === date);

    return (day?.shifts ?? []).map(({ technician, startTime, endTime, isElsewhere, isOtherJob }) => {
        const shift = `${technician.firstName} ${technician.lastName} ${startTime}-${endTime}`;
        if (isElsewhere) {
            return `${shift} elsewhere`;
        }

        return isOtherJob ? `${shift} other job` : shift;
    });
}

/**
 * The sample schedule with one group's people replaced.
 */
function replaceGroup(heading: string, people: SampleGroup['people']): SampleGroup[] {
    return SAMPLE_GROUPS.map((group) => (group.heading === heading ? { heading, people } : group));
}

describe('schedule', () => {
    it("reads the technicians' names, put back together from the lines the report breaks them over", () => {
        const schedule = readWeeklySchedule(layOutSchedule(), TODAY);

        // Broken at the comma, after a hyphen, in the middle of a word, and at a space.
        expect(schedule.technicians.map((technician) => `${technician.lastName}, ${technician.firstName}`)).toEqual([
            'Doe, Jane',
            'Lee, Samuel',
            'Garcia-Lopez, Maria',
            'Hernandez, Alejandro',
            'De La Cruz, Ana',
            "O'Neil, Pat",
        ]);
        expect(schedule.technicians.every((technician) => technician.hasMatchingHours)).toBe(true);
    });

    it("gives the week its dates, in the year nearest to today whose weekdays fit the report's", () => {
        expect(readWeeklySchedule(layOutSchedule(), TODAY).days.map((day) => day.date)).toEqual(SAMPLE_WEEK);

        // The report gives no year. Read years later, the week is still the last one that started on a Thursday.
        const readLater = readWeeklySchedule(layOutSchedule(), new Date(2029, 5, 1));
        expect(readLater.days[0].date).toBe('2026-11-12');

        const newYearLabels = ['28 Dec (Mon)', '29 Dec (Tue)', '30 Dec (Wed)', '31 Dec (Thu)', '1 Jan (Fri)'];
        const newYear = layOutSchedule(SAMPLE_GROUPS, [...newYearLabels, '2 Jan (Sat)', '3 Jan (Sun)']);
        expect(readWeeklySchedule(newYear, new Date(2027, 0, 2)).days.map((day) => day.date)).toEqual([
            '2026-12-28',
            '2026-12-29',
            '2026-12-30',
            '2026-12-31',
            '2027-01-01',
            '2027-01-02',
            '2027-01-03',
        ]);
    });

    it("reads each day's shifts on the 24-hour clock, without the meals and the days off", () => {
        const schedule = readWeeklySchedule(layOutSchedule(), TODAY);

        expect(listShifts(schedule, '2026-11-12')).toEqual([
            'Jane Doe 08:45-17:00',
            'Samuel Lee 08:45-17:00',
            'Maria Garcia-Lopez 10:00-19:00',
            'Alejandro Hernandez 11:00-20:00',
            'Ana De La Cruz 12:00-21:00',
            "Pat O'Neil 14:00-21:00",
        ]);
        expect(listShifts(schedule, '2026-11-16')).toEqual([
            'Samuel Lee 08:45-16:00',
            'Maria Garcia-Lopez 10:00-19:00',
            'Alejandro Hernandez 12:00-21:00',
            'Ana De La Cruz 14:00-21:00',
        ]);
        expect(listShifts(schedule, '2026-11-17')).toEqual([]);
        expect(listShifts(schedule, '2026-11-18')).toEqual(["Pat O'Neil 09:00-13:00"]);
    });

    it('marks a shift that has another pharmacy written under it', () => {
        const schedule = readWeeklySchedule(layOutSchedule(), TODAY);

        expect(listShifts(schedule, '2026-11-13')).toEqual([
            'Jane Doe 08:30-16:30',
            'Samuel Lee 08:45-17:00',
            'Maria Garcia-Lopez 09:00-17:00 elsewhere',
            'Alejandro Hernandez 12:00-21:00',
            'Ana De La Cruz 14:00-21:00',
        ]);
    });

    it("marks a shift whose code is not the pharmacy's: a technician's (TK) or the pharmacy cashier's (PC)", () => {
        const schedule = readWeeklySchedule(layOutSchedule(addTechnician(SAMPLE_CASHIER)), TODAY);
        const listRiley = (date: string) => listShifts(schedule, date).filter((shift) => shift.startsWith('Riley'));

        expect(['2026-11-12', '2026-11-14', '2026-11-16'].flatMap(listRiley)).toEqual([
            'Riley Park 07:30-15:30 other job',
            'Riley Park 08:00-16:00 other job',
            'Riley Park 09:00-17:00',
        ]);
        expect(listShifts(schedule, '2026-11-12')).toContain('Jane Doe 08:45-17:00');

        // The hours the report prints for a row count every one of its shifts.
        expect(schedule.technicians.every((technician) => technician.hasMatchingHours)).toBe(true);
    });

    it("reads every shift of someone none of whose shifts has the pharmacy's codes", () => {
        // A pharmacy that codes its technicians otherwise: the codes tell nothing apart.
        const nineToFive = (code: string): SampleShift => ({ times: '09:00a - 05:00p', code });
        const otherCode = {
            name: 'BAKER, NOOR',
            cells: [nineToFive('RX'), null, nineToFive('CA'), null, null, null, null],
        };
        const schedule = readWeeklySchedule(layOutSchedule(addTechnician(otherCode)), TODAY);

        expect(listShifts(schedule, '2026-11-12')).toContain('Noor Baker 09:00-17:00');
        expect(listShifts(schedule, '2026-11-14')).toContain('Noor Baker 09:00-17:00');
    });

    it('reads the other groups the same way, when one of them is the technicians', () => {
        const groups = SAMPLE_GROUPS.map((group) => ({
            ...group,
            heading: group.heading === 'Front End' ? 'Technician' : group.heading.replace('Technician', 'Other'),
        }));
        const schedule = readWeeklySchedule(layOutSchedule(groups), TODAY);

        // A name on one line, and a shift past midnight, which the board has until midnight. Nobody there has a
        // technician's code, so every shift is read.
        expect(listShifts(schedule, '2026-11-12')).toEqual(['Charlotte Winterbottom 07:00-15:30']);
        expect(listShifts(schedule, '2026-11-13')).toEqual(['Al Ross 17:00-24:00']);
        expect(schedule.technicians.every((technician) => technician.hasMatchingHours)).toBe(true);
    });

    it('says whose shifts do not add up to the hours the report prints for them', () => {
        const [jane, ...others] = SAMPLE_GROUPS[2].people;
        const texts = layOutSchedule(replaceGroup('Technician', [{ ...jane, hours: '40:00' }, ...others]));
        const schedule = readWeeklySchedule(texts, TODAY);

        expect(schedule.technicians.filter((technician) => !technician.hasMatchingHours)).toEqual([
            { firstName: 'Jane', lastName: 'Doe', hasMatchingHours: false },
        ]);
    });

    it('reads a time off the quarter hour to the nearest one', () => {
        const pat = { name: 'YOUNG, PAT', cells: [{ times: '08:50a - 05:10p', code: 'TK' }, null, null, null] };
        const texts = layOutSchedule(replaceGroup('Technician', [{ ...pat, cells: [...pat.cells, null, null, null] }]));

        expect(listShifts(readWeeklySchedule(texts, TODAY), '2026-11-12')).toEqual(['Pat Young 08:45-17:15']);
    });

    it('reads a report printed at another size, with margins that hold the date and the page number', () => {
        const scale = 0.8;
        const margin = 30;
        const resized: PageText[] = layOutSchedule().map((text) => ({
            ...text,
            left: text.left * scale + margin,
            baseline: text.baseline * scale + margin,
            width: text.width * scale,
            fontSize: text.fontSize * scale,
        }));
        const pageIndexes = [...new Set(resized.map((text) => text.pageIndex))];
        const inMargins: PageText[] = pageIndexes.flatMap((pageIndex) => [
            { pageIndex, text: '11/12/26, 5:03 PM', left: 30, baseline: 14, width: 70, fontSize: 7 },
            { pageIndex, text: 'Weekly Schedule - Summary', left: 300, baseline: 14, width: 110, fontSize: 7 },
            { pageIndex, text: 'https://example.com/schedule', left: 30, baseline: 520, width: 120, fontSize: 7 },
            {
                pageIndex,
                text: `${pageIndex + 1}/${pageIndexes.length}`,
                left: 640,
                baseline: 520,
                width: 12,
                fontSize: 7,
            },
        ]);

        expect(readWeeklySchedule([...resized, ...inMargins], TODAY)).toEqual(
            readWeeklySchedule(layOutSchedule(), TODAY)
        );
    });

    it('reads a line the same whether it comes as one piece of text or as several', () => {
        // Each line of a day's cell joined into one piece, as a reader of PDFs may give it. The pieces of a line are
        // less than 10 points apart, and the names end left of 75 points.
        const pieces = layOutSchedule();
        const joined: PageText[] = [];
        for (const piece of pieces) {
            const last = joined[joined.length - 1];
            const isSameLine = last?.pageIndex === piece.pageIndex && last.baseline === piece.baseline;
            const gap = last ? piece.left - (last.left + last.width) : 0;
            if (last && isSameLine && last.left > 75 && gap > 0 && gap < 10) {
                joined[joined.length - 1] = {
                    ...last,
                    text: `${last.text} ${piece.text}`,
                    width: piece.left + piece.width - last.left,
                };
            } else {
                joined.push(piece);
            }
        }

        expect(joined.length).toBeLessThan(pieces.length);
        expect(readWeeklySchedule(joined, TODAY)).toEqual(readWeeklySchedule(pieces, TODAY));
    });

    it('refuses a PDF that is no weekly schedule, and one with no technicians', () => {
        const letter: PageText[] = [
            { pageIndex: 0, text: 'Dear team,', left: 72, baseline: 90, width: 60, fontSize: 12 },
            { pageIndex: 0, text: '12 Nov (Thu) - 18 Nov (Wed)', left: 72, baseline: 120, width: 150, fontSize: 12 },
        ];
        const otherGroups = SAMPLE_GROUPS.filter((group) => group.heading !== 'Technician');

        expect(() => readWeeklySchedule(letter, TODAY)).toThrow(ScheduleError);
        expect(() => readWeeklySchedule(letter, TODAY)).toThrow(/not a weekly schedule/);
        expect(() => readWeeklySchedule([], TODAY)).toThrow(/not a weekly schedule/);
        expect(() => readWeeklySchedule(layOutSchedule(otherGroups), TODAY)).toThrow(/no technicians/);
    });

    it('refuses a schedule whose seven days do not follow each other', () => {
        const labels = ['12 Nov (Thu)', '13 Nov (Fri)', '14 Nov (Sat)', '15 Nov (Sun)', '16 Nov (Mon)'];
        const texts = layOutSchedule(SAMPLE_GROUPS, [...labels, '18 Nov (Wed)', '19 Nov (Thu)']);

        expect(() => readWeeklySchedule(texts, TODAY)).toThrow(/dates could not be read/);
    });
});
