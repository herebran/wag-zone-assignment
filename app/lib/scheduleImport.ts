/**
 * What a week's schedule (lib/schedule.ts) means for the pharmacy's own data: who on the schedule is who on the
 * roster, who the roster lacks, and each day's shifts as the rotation takes them (lib/rotation.ts).
 */
import type { Technician } from '@/lib/records';
import { findDayHours, type DayHours, type DayOptions, type WorkShift } from '@/lib/rotation';
import type { ScheduleDay, ScheduledTechnician, Shift, WeeklySchedule } from '@/lib/schedule';

/**
 * A day of the schedule in short: its hours, and how many technicians are in.
 */
export interface DaySummary {
    /** 'YYYY-MM-DD'. */
    date: string;

    /** The hours the board runs. Null when nobody is in for as long as a time slot. */
    hours: DayHours | null;
    technicianCount: number;

    /** How many more are at another pharmacy that day. They are left off the board. */
    elsewhereCount: number;

    /** How many more work another job that day, a cashier's say. They are left off the board too. */
    otherJobCount: number;
}

/**
 * A technician on the schedule, and who they are on the roster.
 */
export interface RosterMatch {
    scheduled: ScheduledTechnician;
    technician: Technician;

    /**
     * False when only the last name and the first letter of the first name are the same: the roster's "Sam" for the
     * schedule's "Samuel".
     */
    isSameName: boolean;
}

export function summarizeDay(day: ScheduleDay, options: DayOptions): DaySummary {
    const shiftsHere = day.shifts.filter(isWorkedHere);
    const countPeople = (isCounted: (shift: Shift) => boolean) =>
        new Set(day.shifts.filter(isCounted).map((shift) => shift.technician)).size;

    return {
        date: day.date,
        hours: findDayHours(shiftsHere, options),
        technicianCount: countPeople(isWorkedHere),
        elsewhereCount: countPeople((shift) => shift.isElsewhere),
        otherJobCount: countPeople((shift) => shift.isOtherJob && !shift.isElsewhere),
    };
}

/**
 * Whether a shift is on the board: worked at this pharmacy, at its own work.
 */
function isWorkedHere(shift: Shift): boolean {
    return !shift.isElsewhere && !shift.isOtherJob;
}

/**
 * Finds the schedule's technicians on the roster. Someone is first looked for by their whole name, then by their last
 * name and the first letter of their first name, which finds a nickname. That second way only counts when it points
 * at one person. A technician the roster does not have gets no match.
 */
export function matchRoster(
    scheduled: readonly ScheduledTechnician[],
    technicians: readonly Technician[]
): RosterMatch[] {
    const matches: RosterMatch[] = [];
    const isFree = (technician: Technician) => !matches.some((match) => match.technician === technician);
    const isMatched = (person: ScheduledTechnician) => matches.some((match) => match.scheduled === person);

    for (const person of scheduled) {
        const technician = technicians.find(
            (candidate) => isFree(candidate) && hasSameName(candidate, person, readLetters)
        );
        if (technician) {
            matches.push({ scheduled: person, technician, isSameName: true });
        }
    }

    for (const person of scheduled.filter((candidate) => !isMatched(candidate))) {
        const alike = technicians.filter(
            (candidate) => isFree(candidate) && hasSameName(candidate, person, readInitial)
        );
        const others = scheduled.filter((other) => !isMatched(other) && hasSameName(other, person, readInitial));
        if (alike.length === 1 && others.length === 1) {
            matches.push({ scheduled: person, technician: alike[0], isSameName: false });
        }
    }

    return matches;
}

/**
 * The technicians who are in at the pharmacy on at least one of the given days, in the schedule's order.
 */
export function listScheduledOn(schedule: WeeklySchedule, boardDates: readonly string[]): ScheduledTechnician[] {
    const shifts = schedule.days.filter((day) => boardDates.includes(day.date)).flatMap((day) => day.shifts);

    return schedule.technicians.filter((technician) =>
        shifts.some((shift) => shift.technician === technician && isWorkedHere(shift))
    );
}

/**
 * A day's shifts at the pharmacy, each with its technician's id on the roster. A shift at another pharmacy or at
 * another job is left out, and so is one whose technician has no id.
 */
export function listWorkShifts(day: ScheduleDay, technicianIds: ReadonlyMap<ScheduledTechnician, number>): WorkShift[] {
    return day.shifts.flatMap((shift) => {
        const technicianId = technicianIds.get(shift.technician);
        const isOnBoard = technicianId !== undefined && isWorkedHere(shift);

        return isOnBoard ? [{ technicianId, startTime: shift.startTime, endTime: shift.endTime }] : [];
    });
}

type Names = Pick<Technician, 'firstName' | 'lastName'>;

/**
 * Whether two people have the same last name, and the same first name as far as it is read.
 *
 * @param readFirstName what of a first name is compared: all its letters, or its first one
 */
function hasSameName(person: Names, other: Names, readFirstName: (firstName: string) => string): boolean {
    const hasSameLastName = readLetters(person.lastName) === readLetters(other.lastName);

    return hasSameLastName && readFirstName(person.firstName) === readFirstName(other.firstName);
}

/**
 * A name's letters alone, without capitals, accents, spaces or hyphens. The schedule writes "DE LA CRUZ" where the
 * roster may have "de la Cruz", and it breaks a long name over several lines.
 */
function readLetters(name: string): string {
    return name
        .normalize('NFD')
        .replace(/[^\p{L}]/gu, '')
        .toLowerCase();
}

function readInitial(name: string): string {
    return readLetters(name).charAt(0);
}
