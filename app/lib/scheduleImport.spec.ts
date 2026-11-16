import { describe, expect, it } from 'vitest';
import type { Technician } from '@/lib/records';
import { readWeeklySchedule, type ScheduledTechnician } from '@/lib/schedule';
import { listScheduledOn, listWorkShifts, matchRoster, summarizeDay } from '@/lib/scheduleImport';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { SAMPLE_TECHNICIANS } from '@/testing/sampleBoard';
import { layOutSchedule } from '@/testing/sampleSchedule';

const SCHEDULE = readWeeklySchedule(layOutSchedule(), new Date(2026, 10, 12));
const [thursday, friday, , , , tuesday] = SCHEDULE.days;
const AUTOGENERATION = DEFAULT_SETTINGS.autogeneration;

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
        expect(summarizeDay(thursday, AUTOGENERATION)).toEqual({
            date: '2026-11-12',
            hours: { openTime: '09:00', closeTime: '21:00' },
            technicianCount: 6,
            elsewhereCount: 0,
        });
        expect(summarizeDay(friday, AUTOGENERATION)).toMatchObject({ technicianCount: 4, elsewhereCount: 1 });

        // The hours are the day's whatever the pharmacy's lunch is.
        const noLunch = { ...AUTOGENERATION, hasLunch: false };
        expect(summarizeDay(thursday, noLunch).hours).toEqual({ openTime: '09:00', closeTime: '21:00' });
        expect(summarizeDay(tuesday, AUTOGENERATION)).toEqual({
            date: '2026-11-17',
            hours: null,
            technicianCount: 0,
            elsewhereCount: 0,
        });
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
