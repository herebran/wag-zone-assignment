import { describe, expect, it } from 'vitest';
import type { Technician } from '@/lib/records';
import type { DayOptions } from '@/lib/rotation';
import { readWeeklySchedule, type ScheduledTechnician } from '@/lib/schedule';
import { listScheduledOn, listWorkShifts, matchRoster, summarizeDay } from '@/lib/scheduleImport';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { findClosingMinutes, findOpeningMinutes } from '@/lib/times';
import { SAMPLE_TECHNICIANS } from '@/testing/sampleBoard';
import { addTechnician, layOutSchedule, SAMPLE_CASHIER } from '@/testing/sampleSchedule';

const TODAY = new Date(2026, 10, 12);
const SCHEDULE = readWeeklySchedule(layOutSchedule(), TODAY);
const [thursday, friday, , , , tuesday] = SCHEDULE.days;

/** The pharmacy is open from 8:00 AM to 10:00 PM, longer than anyone is in. */
const DAY_OPTIONS: DayOptions = {
    autogeneration: DEFAULT_SETTINGS.autogeneration,
    openingMinutes: findOpeningMinutes(DEFAULT_SETTINGS),
    closingMinutes: findClosingMinutes(DEFAULT_SETTINGS),
};

function createScheduled(firstName: string, lastName: string): ScheduledTechnician {
    return { firstName, lastName, hasMatchingHours: true };
}

function createTechnician(id: number, firstName: string, lastName: string): Technician {
    return { ...SAMPLE_TECHNICIANS[0], id, firstName, lastName };
}

function listMatches(scheduled: readonly ScheduledTechnician[], technicians: readonly Technician[]): string[] {
    return matchRoster(scheduled, technicians).map(
        (match) => `${match.scheduled.firstName} is ${match.technician.id}${match.isSameName ? '' : ' by last name'}`
    );
}

describe('scheduleImport', () => {
    it("sums a day up: the pharmacy's hours, who is in, and who is at another pharmacy", () => {
        expect(summarizeDay(thursday, DAY_OPTIONS)).toEqual({
            date: '2026-11-12',
            hours: { openTime: '09:00', closeTime: '21:00' },
            technicianCount: 6,
            elsewhereCount: 0,
            otherJobCount: 0,
        });
        expect(summarizeDay(friday, DAY_OPTIONS)).toMatchObject({ technicianCount: 4, elsewhereCount: 1 });

        // The hours are the day's whatever the pharmacy's lunch is.
        const noLunch = { ...DAY_OPTIONS, autogeneration: { ...DAY_OPTIONS.autogeneration, hasLunch: false } };
        expect(summarizeDay(thursday, noLunch).hours).toEqual({ openTime: '09:00', closeTime: '21:00' });
        expect(summarizeDay(tuesday, DAY_OPTIONS)).toEqual({
            date: '2026-11-17',
            hours: null,
            technicianCount: 0,
            elsewhereCount: 0,
            otherJobCount: 0,
        });
    });

    it("keeps a day's hours within the pharmacy's, whoever is in sooner or later", () => {
        const tenToEight = { ...DAY_OPTIONS, openingMinutes: 10 * 60, closingMinutes: 20 * 60 };

        expect(summarizeDay(thursday, tenToEight)).toMatchObject({
            hours: { openTime: '10:00', closeTime: '20:00' },
            technicianCount: 6,
        });
    });

    it('leaves the shifts of another job off the board, and counts who works one', () => {
        const schedule = readWeeklySchedule(layOutSchedule(addTechnician(SAMPLE_CASHIER)), TODAY);
        const [cashierThursday, , , , cashierMonday] = schedule.days;
        const riley = schedule.technicians.find((technician) => technician.firstName === 'Riley');
        const listFirstNames = (boardDates: string[]) =>
            listScheduledOn(schedule, boardDates).map((technician) => technician.firstName);

        // A cashier from 7:30 AM on the Thursday: the day still starts at 9:00, with the technicians.
        expect(summarizeDay(cashierThursday, DAY_OPTIONS)).toEqual({
            date: '2026-11-12',
            hours: { openTime: '09:00', closeTime: '21:00' },
            technicianCount: 6,
            elsewhereCount: 0,
            otherJobCount: 1,
        });
        expect(summarizeDay(cashierMonday, DAY_OPTIONS)).toMatchObject({ technicianCount: 5, otherJobCount: 0 });
        expect(listFirstNames(['2026-11-12', '2026-11-14'])).not.toContain('Riley');
        expect(listFirstNames(['2026-11-16'])).toContain('Riley');

        const technicianIds = new Map(riley ? [[riley, 7]] : []);
        expect(listWorkShifts(cashierThursday, technicianIds)).toEqual([]);
        expect(listWorkShifts(cashierMonday, technicianIds)).toEqual([
            { technicianId: 7, startTime: '09:00', endTime: '17:00' },
        ]);
    });

    it('finds a technician on the roster by name, whatever the capitals, accents, spaces and hyphens', () => {
        const scheduled = [
            createScheduled('Maria', 'Garcia-Lopez'),
            createScheduled('Ana', 'De La Cruz'),
            createScheduled('Jose', 'Nunez'),
        ];
        const technicians = [
            createTechnician(1, 'ana', 'de la Cruz'),
            createTechnician(2, 'José', 'Núñez'),
            createTechnician(3, 'Maria', 'Garcia Lopez'),
        ];

        expect(listMatches(scheduled, technicians)).toEqual(['Maria is 3', 'Ana is 1', 'Jose is 2']);
    });

    it('finds a nickname by the last name and the first letter, when that points at one person', () => {
        const samuel = createScheduled('Samuel', 'Lee');
        const sam = createTechnician(2, 'Sam', 'Lee');

        expect(listMatches([samuel], [sam])).toEqual(['Samuel is 2 by last name']);
        expect(listMatches([samuel], [createTechnician(2, 'Dana', 'Lee')])).toEqual([]);

        // Two Lees on the roster, or two on the schedule: nobody is guessed at.
        expect(listMatches([samuel], [sam, createTechnician(5, 'Sandy', 'Lee')])).toEqual([]);
        expect(listMatches([samuel, createScheduled('Sara', 'Lee')], [sam])).toEqual([]);
    });

    it('gives each person on the roster to one technician of the schedule, the same name first', () => {
        const scheduled = [
            createScheduled('Samuel', 'Lee'),
            createScheduled('Sam', 'Lee'),
            createScheduled('Sam', 'Lee'),
        ];
        const technicians = [createTechnician(2, 'Sam', 'Lee'), createTechnician(7, 'Sam', 'Lee')];

        expect(listMatches(scheduled, technicians)).toEqual(['Sam is 2', 'Sam is 7']);
    });

    it('lists who is in at the pharmacy on the chosen days, in the order of the schedule', () => {
        const listFirstNames = (boardDates: string[]) =>
            listScheduledOn(SCHEDULE, boardDates).map((technician) => technician.firstName);

        expect(listFirstNames(['2026-11-12'])).toEqual(['Jane', 'Samuel', 'Maria', 'Alejandro', 'Ana', 'Pat']);

        // Maria is at another pharmacy on the Friday.
        expect(listFirstNames(['2026-11-13'])).toEqual(['Jane', 'Samuel', 'Alejandro', 'Ana']);
        expect(listFirstNames(['2026-11-17', '2026-11-18'])).toEqual(['Pat']);
        expect(listFirstNames([])).toEqual([]);
    });

    it("lists a day's shifts for the rotation, without those worked elsewhere or by someone with no id", () => {
        const [jane, samuel, maria] = SCHEDULE.technicians;
        const technicianIds = new Map([
            [jane, 1],
            [samuel, 2],
            [maria, 3],
        ]);

        expect(listWorkShifts(friday, technicianIds)).toEqual([
            { technicianId: 1, startTime: '08:30', endTime: '16:30' },
            { technicianId: 2, startTime: '08:45', endTime: '17:00' },
        ]);
    });
});
