import { describe, expect, it } from 'vitest';
import { createBlankBoard, createNote } from '@/lib/board';
import type {
    AutogenerationSettings,
    Board,
    TaskAssignee,
    TaskName,
    TaskSettings,
    TimeSlot,
    ZoneKey,
} from '@/lib/records';
import {
    fillBoardFromShifts,
    findDayHours,
    planRotation,
    type Rotation,
    type RotationOptions,
    type WorkShift,
} from '@/lib/rotation';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { findClosingMinutes, findOpeningMinutes } from '@/lib/times';
import { ZONES } from '@/lib/zones';

const AUTOGENERATION = DEFAULT_SETTINGS.autogeneration;

/**
 * The pharmacy is open from 8:00 AM to 10:00 PM by its settings: from before the weekday's first technician is in to an
 * hour after the last one leaves.
 */
const OPTIONS: RotationOptions = {
    boardDate: '2026-11-12',
    clockFormat: '12-hour',
    autogeneration: AUTOGENERATION,
    openingMinutes: findOpeningMinutes(DEFAULT_SETTINGS),
    closingMinutes: findClosingMinutes(DEFAULT_SETTINGS),
};

/** A 24-hour pharmacy. */
const ALL_DAY_SETTINGS = { ...DEFAULT_SETTINGS, isOpenAllDay: true };
const ALL_DAY_OPTIONS: RotationOptions = {
    ...OPTIONS,
    openingMinutes: findOpeningMinutes(ALL_DAY_SETTINGS),
    closingMinutes: findClosingMinutes(ALL_DAY_SETTINGS),
};

function createShift(technicianId: number, startTime: string, endTime: string): WorkShift {
    return { technicianId, startTime, endTime };
}

/**
 * A weekday at the owner's pharmacy: 1 and 2 open at 9:00 (in from 8:45), one more comes in at 10:00, at 11:00, at
 * noon (who has the delivery) and at 2:00, and they leave from 5:00 on, until 5 and 6 close at 9:00.
 */
const WEEKDAY: readonly WorkShift[] = [
    createShift(1, '08:45', '17:00'),
    createShift(2, '08:45', '17:00'),
    createShift(3, '10:00', '19:00'),
    createShift(4, '11:00', '20:00'),
    createShift(5, '12:00', '21:00'),
    createShift(6, '14:00', '21:00'),
];

/** A weekend day: three technicians, in together from opening to closing. */
const WEEKEND: readonly WorkShift[] = [
    createShift(1, '08:45', '18:00'),
    createShift(2, '08:45', '18:00'),
    createShift(3, '08:45', '18:00'),
];

/**
 * The options of a pharmacy that has changed some of its autogeneration configuration.
 */
function configure(changes: Partial<AutogenerationSettings>): RotationOptions {
    return { ...OPTIONS, autogeneration: { ...AUTOGENERATION, ...changes } };
}

/**
 * The options of a pharmacy that gives some tasks to others than by default.
 */
function assign(changes: Partial<Record<TaskName, TaskAssignee>>): RotationOptions {
    return configure({ assignees: { ...AUTOGENERATION.assignees, ...changes } });
}

/** PCP split across the technicians with TPR and Deletes, as it was by default before it went to everyone. */
const SPLIT_PCP: Partial<Record<TaskName, TaskAssignee>> = { PCP: 'shared' };

/**
 * A task that has the pharmacy's own text under "When".
 */
function word(when: string): TaskSettings {
    return { due: 'text', when };
}

function beforeClosing(minutesBeforeClosing: number): TaskSettings {
    return { due: 'closing', minutesBeforeClosing };
}

function plan(shifts: readonly WorkShift[], options: RotationOptions = OPTIONS): Rotation {
    const rotation = planRotation(shifts, options);
    if (!rotation) {
        throw new Error('The shifts make no day.');
    }

    return rotation;
}

function listSlotTimes(rotation: Rotation): string[] {
    return rotation.timeSlots.map((slot) => `${slot.startTime}-${slot.endTime}`);
}

/**
 * The stations a technician is at in a time slot.
 */
function findStations(slot: TimeSlot, technicianId: number): ZoneKey[] {
    return ZONES.map((zone) => zone.key).filter((key) => slot.assignments[key].includes(technicianId));
}

function listPeople(slot: TimeSlot): number[] {
    return [...new Set(ZONES.flatMap((zone) => slot.assignments[zone.key]))].sort((a, b) => a - b);
}

function findTask(rotation: Rotation, what: string) {
    return rotation.tasks.find((task) => task.what === what);
}

/**
 * The times a technician is at a station they also had in the slot before, each as "technician station start".
 */
function listRepeats(rotation: Rotation): string[] {
    const repeats: string[] = [];
    const everyone = new Set(rotation.timeSlots.flatMap(listPeople));
    for (const technicianId of everyone) {
        const ownSlots = rotation.timeSlots.filter((slot) => findStations(slot, technicianId).length > 0);
        ownSlots.slice(1).forEach((slot, index) => {
            const stationsBefore = findStations(ownSlots[index], technicianId);
            for (const station of findStations(slot, technicianId).filter((key) => stationsBefore.includes(key))) {
                repeats.push(`${technicianId} ${station} ${slot.startTime}`);
            }
        });
    }

    return repeats;
}

describe('rotation', () => {
    it('opens the day at the hour after the first technician comes in, and closes it when the last one leaves', () => {
        expect(findDayHours(WEEKDAY, OPTIONS)).toEqual({ openTime: '09:00', closeTime: '21:00' });
        expect(findDayHours([createShift(1, '09:45', '18:00')], OPTIONS)).toEqual({
            openTime: '10:00',
            closeTime: '18:00',
        });
        expect(findDayHours([createShift(1, '08:30', '17:15')], OPTIONS)).toEqual({
            openTime: '09:00',
            closeTime: '17:00',
        });
        expect(findDayHours([createShift(1, '09:00', '13:00')], OPTIONS)).toEqual({
            openTime: '09:00',
            closeTime: '13:00',
        });
    });

    it('makes no day of no shifts, nor of less than an hour', () => {
        expect(findDayHours([], OPTIONS)).toBeNull();
        expect(planRotation([], OPTIONS)).toBeNull();
        expect(planRotation([createShift(1, '09:15', '09:45')], OPTIONS)).toBeNull();
    });

    it("keeps the day within the pharmacy's opening hours, whoever is in sooner or later", () => {
        const nineToNine: RotationOptions = { ...OPTIONS, openingMinutes: 9 * 60, closingMinutes: 21 * 60 };
        const longer = [createShift(7, '07:30', '15:30'), ...WEEKDAY, createShift(8, '15:00', '23:00')];
        const rotation = plan(longer, nineToNine);
        const slotTimes = listSlotTimes(rotation);

        // 7 is in from 7:30 and 8 until 11:00 PM, and the board still runs from 9:00 to 9:00. 7 opens with 1 and 2.
        expect(findDayHours(longer, nineToNine)).toEqual({ openTime: '09:00', closeTime: '21:00' });
        expect(slotTimes[0]).toMatch(/^09:00-/);
        expect(slotTimes.at(-1)).toMatch(/-21:00$/);
        expect(listPeople(rotation.timeSlots[0])).toContain(7);
        expect(findTask(rotation, 'MQ')?.technicianIds.toSorted((a, b) => a - b)).toEqual([1, 2, 7]);

        // A day whose first technician comes in after the pharmacy opens starts with them.
        expect(findDayHours([createShift(1, '09:45', '18:00')], nineToNine)).toEqual({
            openTime: '10:00',
            closeTime: '18:00',
        });

        // Nobody in while the pharmacy is open: no day.
        expect(
            planRotation([createShift(1, '06:00', '08:30'), createShift(2, '21:00', '23:00')], nineToNine)
        ).toBeNull();
    });

    it('ends a time slot where someone comes in or leaves, though not for everyone who does', () => {
        // 3 comes in at 10:00 and the delivery at noon, 1 and 2 leave at 5:00, 3 at 7:00 and 4 at 8:00. No slot starts
        // when 4 comes in at 11:00, nor when whoever has the delivery joins the zones at 4:00.
        expect(listSlotTimes(plan(WEEKDAY))).toEqual([
            '09:00-10:00',
            '10:00-12:00',
            '12:00-14:00',
            '14:00-17:00',
            '17:00-19:00',
            '19:00-20:00',
            '20:00-21:00',
        ]);
    });

    it('ends a time slot at lunch, and writes it up to the end of lunch', () => {
        const shifts = [
            createShift(1, '09:00', '13:30'),
            createShift(2, '09:00', '17:00'),
            createShift(3, '13:00', '17:00'),
        ];
        const rotation = plan(shifts);

        // Nobody comes or goes between 11:00 and 5:00 but for lunch: the slot before it reads 2:00, not 1:30.
        expect(listSlotTimes(rotation)).toEqual(['09:00-11:00', '11:00-14:00', '14:00-17:00']);

        // 1 goes home at lunch. 3 comes in half an hour before it, and counts from after it.
        expect(rotation.timeSlots.map(listPeople)).toEqual([
            [1, 2],
            [1, 2],
            [2, 3],
        ]);

        // A day that closes before lunch has no 2:00 in it.
        expect(listSlotTimes(plan([createShift(1, '09:00', '13:00')]))).toEqual(['09:00-11:00', '11:00-13:00']);
    });

    it('cuts a long stretch where nobody comes or goes every two hours, so the stations change hands', () => {
        expect(listSlotTimes(plan(WEEKEND))).toEqual(['09:00-11:00', '11:00-14:00', '14:00-16:00', '16:00-18:00']);

        // Three hours are left whole.
        const morning = [createShift(1, '09:00', '12:00'), createShift(2, '09:00', '12:00')];
        expect(listSlotTimes(plan(morning))).toEqual(['09:00-12:00']);
    });

    it('counts someone from the nearest hour, and not at all for half an hour or less', () => {
        const shifts = [
            createShift(1, '08:45', '17:30'),
            createShift(2, '09:00', '18:00'),
            createShift(3, '10:15', '18:00'),
            createShift(4, '14:30', '18:00'),
        ];
        const rotation = plan(shifts);

        // 1 leaves at 5:30, 3 comes at 10:15, 4 at 2:30: counted until 5:00, from 10:00 and from 3:00.
        expect(listSlotTimes(rotation)).toEqual([
            '09:00-10:00',
            '10:00-12:00',
            '12:00-14:00',
            '14:00-15:00',
            '15:00-17:00',
            '17:00-18:00',
        ]);
        expect(rotation.timeSlots.map(listPeople)).toEqual([
            [1, 2],
            [1, 2, 3],
            [1, 2, 3],
            [1, 2, 3],
            [1, 2, 3, 4],
            [2, 3, 4],
        ]);
    });

    it('has someone who comes in or leaves during a time slot on it as an extra, to spare the others an hour-long slot', () => {
        const afternoon = [
            createShift(1, '09:00', '16:00'),
            createShift(2, '09:00', '16:00'),
            createShift(3, '09:00', '18:00'),
            createShift(4, '09:00', '18:00'),
        ];

        // 5 comes in at 3:00, an hour before 1 and 2 leave: on the slot from 2:00, at the last station to be filled.
        const coming = plan([...afternoon, createShift(5, '15:00', '18:00')]);
        expect(listSlotTimes(coming)).toEqual(['09:00-11:00', '11:00-14:00', '14:00-16:00', '16:00-18:00']);
        expect(listPeople(coming.timeSlots[2])).toEqual([1, 2, 3, 4, 5]);
        expect(coming.timeSlots[2].assignments.fill2).toEqual([5]);

        // 6 leaves at 5:00, an hour after 1 and 2: on the slot from 4:00 to closing in the same way.
        const leaving = plan([...afternoon, createShift(5, '09:00', '18:00'), createShift(6, '09:00', '17:00')]);
        expect(listSlotTimes(leaving).slice(2)).toEqual(['14:00-16:00', '16:00-18:00']);
        expect(listPeople(leaving.timeSlots[3])).toEqual([3, 4, 5, 6]);
        expect(leaving.timeSlots[3].assignments.yellow).toEqual([6]);

        // Two who come in together are both extras: the second is at the Out Window beside the one already there.
        const together = plan([...afternoon, createShift(5, '15:00', '18:00'), createShift(6, '15:00', '18:00')]);
        expect(listSlotTimes(together).slice(2)).toEqual(['14:00-16:00', '16:00-18:00']);
        expect(together.timeSlots[2].assignments.outWindow).toHaveLength(2);
    });

    it('joins an hour to the two hours after it when everyone of those two hours is in for it already', () => {
        // 1 leaves at 4:00 and 2 at 5:00: 2 is on the slot from 4:00 to 7:00, for its first hour.
        const shifts = [
            createShift(1, '09:00', '16:00'),
            createShift(2, '09:00', '17:00'),
            createShift(3, '09:00', '19:00'),
            createShift(4, '09:00', '19:00'),
            createShift(5, '09:00', '19:00'),
            createShift(6, '09:00', '19:00'),
        ];
        const rotation = plan(shifts);

        expect(listSlotTimes(rotation)).toEqual(['09:00-11:00', '11:00-14:00', '14:00-16:00', '16:00-19:00']);
        expect(listPeople(rotation.timeSlots[3])).toEqual([2, 3, 4, 5, 6]);
        expect(rotation.timeSlots[3].assignments.fill2).toEqual([2]);

        // An hour with fewer people in than the two hours before it stays a slot of its own: joined to them, more
        // would be three hours at a station than are spared an hour-long slot.
        expect(listSlotTimes(plan(WEEKDAY)).slice(4)).toEqual(['17:00-19:00', '19:00-20:00', '20:00-21:00']);
    });

    it('starts a time slot with someone the stations are not manned without', () => {
        // Two open and two close, and 3 is in from 10:00 to 5:00. On the row of the hour before or of the hour after,
        // 3 would have Fill 1 there, and nobody would fill for that hour.
        const shifts = [
            createShift(1, '09:00', '18:00'),
            createShift(2, '09:00', '18:00'),
            createShift(3, '10:00', '17:00'),
        ];

        expect(listSlotTimes(plan(shifts))).toEqual([
            '09:00-10:00',
            '10:00-12:00',
            '12:00-14:00',
            '14:00-17:00',
            '17:00-18:00',
        ]);
    });

    it('ends a time slot at noon, when the delivery starts, where that cuts the morning evenly', () => {
        // Nobody starts at noon. 4 comes in at 11:00, and is on the slot from 10:00 to noon.
        const morning = [
            createShift(1, '08:45', '17:00'),
            createShift(2, '08:45', '17:00'),
            createShift(3, '10:00', '19:00'),
            createShift(4, '11:00', '19:00'),
        ];
        expect(listSlotTimes(plan(morning)).slice(0, 3)).toEqual(['09:00-10:00', '10:00-12:00', '12:00-14:00']);

        // Three open, and 4 has the delivery from noon until 4:00: the morning is more even cut at 11:00.
        const shifts = [
            createShift(1, '09:00', '18:00'),
            createShift(2, '09:00', '18:00'),
            createShift(3, '09:00', '18:00'),
            createShift(4, '12:00', '18:00'),
        ];
        const rotation = plan(shifts);

        expect(listSlotTimes(rotation)).toEqual(['09:00-11:00', '11:00-14:00', '14:00-16:00', '16:00-18:00']);
        expect(rotation.timeSlots.map(listPeople)).toEqual([
            [1, 2, 3],
            [1, 2, 3],
            [1, 2, 3],
            [1, 2, 3, 4],
        ]);
    });

    it('gives two technicians the Green Zone and Fill 1 between them, at opening and at closing', () => {
        const { timeSlots } = plan(WEEKDAY);
        const opening = timeSlots[0];
        const closing = timeSlots[timeSlots.length - 1];

        for (const [slot, people] of [
            [opening, [1, 2]],
            [closing, [5, 6]],
        ] as const) {
            expect(listPeople(slot)).toEqual(people);
            expect(slot.assignments.outWindow).toHaveLength(1);
            expect(slot.assignments.driveThru).toEqual(slot.assignments.outWindow);
            expect(slot.assignments.fill1).toHaveLength(1);
            expect(slot.assignments.fill1).not.toEqual(slot.assignments.outWindow);
            expect(slot.assignments.fill2).toEqual([]);
            expect(slot.assignments.yellow).toEqual([]);
        }
    });

    it('fills the stations in the order of their priority, the Yellow Zone before a second filler', () => {
        const { timeSlots } = plan(WEEKDAY);
        const countAt = (slot: TimeSlot) =>
            `${slot.assignments.outWindow.length} ${slot.assignments.driveThru.length} ${slot.assignments.fill1.length} ${slot.assignments.fill2.length} ${slot.assignments.yellow.length}`;

        // How many are at the Out Window, Drive Thru, Fill 1, Fill 2 and in the Yellow Zone. The fourth supports from
        // the Yellow Zone, the fifth has Fill 2, and the sixth is second at the Out Window.
        expect(timeSlots.map(countAt)).toEqual([
            '1 1 1 0 0',
            '1 1 1 0 1',
            '1 1 1 0 1',
            '2 1 1 1 1',
            '1 1 1 0 1',
            '1 1 1 0 0',
            '1 1 1 0 0',
        ]);
        expect(countAt(plan(WEEKDAY.filter((shift) => shift.technicianId !== 5)).timeSlots[3])).toBe('1 1 1 1 1');
        for (const slot of timeSlots) {
            expect([...slot.assignments.purple, ...slot.assignments.red, ...slot.assignments.cpwLead]).toEqual([]);
        }
    });

    it('sends a seventh technician to the Yellow Zone, and has one technician alone on the Green Zone', () => {
        const crowd = [1, 2, 3, 4, 5, 6, 7].map((technicianId) => createShift(technicianId, '09:00', '11:00'));
        const [crowded] = plan(crowd).timeSlots;
        const [alone] = plan([createShift(1, '09:00', '11:00')]).timeSlots;

        expect(crowded.assignments.outWindow).toHaveLength(2);
        expect(crowded.assignments.yellow).toHaveLength(2);
        expect(alone.assignments).toMatchObject({ outWindow: [1], driveThru: [1], fill1: [] });
    });

    it('has everyone who is in at a station, and nobody at the same station two slots running', () => {
        const rotation = plan(WEEKDAY);

        // 4 comes in at 11:00, an hour into a slot, and supports from the Yellow Zone until noon. 5 has the delivery
        // from noon and joins the zones at 4:00, two hours into a slot, at the Out Window beside the one there.
        expect(rotation.timeSlots.map(listPeople)).toEqual([
            [1, 2],
            [1, 2, 3, 4],
            [1, 2, 3, 4],
            [1, 2, 3, 4, 5, 6],
            [3, 4, 5, 6],
            [4, 5, 6],
            [5, 6],
        ]);
        expect(rotation.timeSlots[1].assignments.yellow).toEqual([4]);
        expect(rotation.timeSlots[3].assignments.outWindow[1]).toBe(5);
        expect(listRepeats(rotation)).toEqual([]);
        expect(listRepeats(plan(WEEKEND))).toEqual([]);
    });

    it('moves everyone through the stations over a day, and starts someone else off the next day', () => {
        const rotation = plan(WEEKEND);
        const listDay = (technicianId: number, { timeSlots }: Rotation) =>
            timeSlots.map((slot) => findStations(slot, technicianId).join('+'));

        for (const technicianId of [1, 2, 3]) {
            expect(new Set(listDay(technicianId, rotation))).toEqual(new Set(['outWindow', 'driveThru', 'fill1']));
        }

        const nextDay = plan(WEEKEND, { ...OPTIONS, boardDate: '2026-11-13' });
        expect(listDay(1, nextDay)).not.toEqual(listDay(1, rotation));
        expect(planRotation(WEEKEND, OPTIONS)).toEqual(rotation);
    });

    it('keeps the day to the eight rows of the sheet where three-hour slots can', () => {
        // Open for 22 hours: eleven slots of two hours, were the sheet that long.
        const shifts = [createShift(1, '00:00', '22:00'), createShift(2, '00:00', '22:00')];
        const { timeSlots } = plan(shifts, ALL_DAY_OPTIONS);

        expect(timeSlots).toHaveLength(8);
        expect(timeSlots[0]).toMatchObject({ startTime: '00:00', endTime: '02:00' });
        expect(timeSlots[1]).toMatchObject({ startTime: '02:00', endTime: '05:00' });
        expect(timeSlots[7]).toMatchObject({ startTime: '19:00', endTime: '22:00' });
    });

    it('gives the delivery to one of those who start at noon, out of the zones until 3 or 4 PM', () => {
        const rotation = plan(WEEKDAY);

        // Its tasks say when it is due, and not when it starts.
        expect(findTask(rotation, 'Exception counts')).toEqual({
            what: 'Exception counts',
            when: '4 PM',
            technicianIds: [5],
            isForEveryone: false,
        });
        expect(findTask(rotation, 'OOS/PFL')).toMatchObject({ when: '4 PM', technicianIds: [5] });

        // A slot that starts at 3:00 has them back in the zones then, so that is when their tasks are due.
        const earlier = plan([...WEEKDAY, createShift(7, '15:00', '21:00')]);
        expect(findTask(earlier, 'OOS/PFL')).toMatchObject({ when: '3 PM', technicianIds: [5] });
        expect(findTask(plan(WEEKDAY, { ...OPTIONS, clockFormat: '24-hour' }), 'OOS/PFL')?.when).toBe('16:00');
    });

    it('has nobody on the delivery on a day nobody starts at noon', () => {
        const rotation = plan(WEEKEND);

        expect(findTask(rotation, 'Exception counts')).toEqual({
            what: 'Exception counts',
            when: '',
            technicianIds: [],
            isForEveryone: false,
        });
        expect(findTask(rotation, 'OOS/PFL')).toMatchObject({ when: '', technicianIds: [] });
    });

    it("closes for lunch when the pharmacy's settings say, or not at all", () => {
        // The usual lunch, from 1:30 to 2:00.
        expect(listSlotTimes(plan(WEEKEND))).toEqual(['09:00-11:00', '11:00-14:00', '14:00-16:00', '16:00-18:00']);

        // A quarter of an hour sooner: the slots on either side of it move with it.
        const sooner = configure({ lunchStartTime: '13:15', lunchEndTime: '13:45' });
        expect(listSlotTimes(plan(WEEKEND, sooner))).toEqual([
            '09:00-11:00',
            '11:00-13:45',
            '13:45-16:00',
            '16:00-18:00',
        ]);

        // From noon to 1:00, the morning is three hours, which make one slot.
        const atNoon = configure({ lunchStartTime: '12:00', lunchEndTime: '13:00' });
        expect(listSlotTimes(plan(WEEKEND, atNoon))).toEqual(['09:00-13:00', '13:00-15:00', '15:00-18:00']);

        // With no lunch, nothing ends a slot at 1:30 and nothing starts one at 2:00.
        const open = configure({ hasLunch: false });
        expect(listSlotTimes(plan(WEEKEND, open))).toEqual([
            '09:00-11:00',
            '11:00-13:00',
            '13:00-15:00',
            '15:00-18:00',
        ]);

        // An hour that lunch leaves too little of is a day only where there is no lunch.
        const overLunch = [createShift(1, '13:00', '14:00')];
        expect(findDayHours(overLunch, OPTIONS)).toBeNull();
        expect(findDayHours(overLunch, open)).toEqual({ openTime: '13:00', closeTime: '14:00' });
    });

    it("gives the delivery to one of those on the shift the pharmacy's settings put in charge of it", () => {
        // 4 starts at 11:00. With nobody else coming or going at 1:00, they have it until 2:00.
        const atEleven = plan(WEEKDAY, configure({ deliveryStartTime: '11:00', deliveryEndTime: '14:00' }));
        expect(findTask(atEleven, 'Exception counts')).toMatchObject({ when: '2 PM', technicianIds: [4] });
        expect(findTask(atEleven, 'OOS/PFL')).toMatchObject({ when: '2 PM', technicianIds: [4] });
        expect(atEleven.timeSlots.slice(0, 4).map(listPeople)).toEqual([
            [1, 2],
            [1, 2, 3],
            [1, 2, 3, 5],
            [1, 2, 3, 4, 5, 6],
        ]);

        // 3 starts at 10:00, and is back an hour before noon, when 4 comes in and a slot starts.
        const atTen = plan(WEEKDAY, configure({ deliveryStartTime: '10:00', deliveryEndTime: '12:00' }));
        expect(findTask(atTen, 'OOS/PFL')).toMatchObject({ when: '11 AM', technicianIds: [3] });
        expect(listSlotTimes(atTen).slice(0, 2)).toEqual(['09:00-11:00', '11:00-14:00']);

        // A delivery of an hour has no hour to be back sooner by.
        const anHour = plan(WEEKDAY, configure({ deliveryStartTime: '12:00', deliveryEndTime: '13:00' }));
        expect(findTask(anHour, 'OOS/PFL')).toMatchObject({ when: '1 PM', technicianIds: [5] });

        // 7 comes in at 1:00, half an hour before lunch, so both they and the delivery count from lunch.
        const beforeLunch = plan(
            [...WEEKDAY, createShift(7, '13:00', '21:00')],
            configure({ deliveryStartTime: '13:00', deliveryEndTime: '16:00' })
        );
        expect(findTask(beforeLunch, 'OOS/PFL')).toMatchObject({ when: '4 PM', technicianIds: [7] });
        expect(beforeLunch.timeSlots.filter((slot) => slot.endTime <= '16:00').flatMap(listPeople)).not.toContain(7);
    });

    it('has nobody on a delivery that is turned off, or that is given to a shift nobody works', () => {
        const nobody = { when: '', technicianIds: [] };
        const off = plan(WEEKDAY, configure({ hasDelivery: false }));
        const beforeOpening = plan(WEEKDAY, configure({ deliveryStartTime: '06:00', deliveryEndTime: '08:00' }));

        // 5, who starts at noon, is in the zones from then on.
        for (const rotation of [off, beforeOpening]) {
            expect(findTask(rotation, 'Exception counts')).toMatchObject(nobody);
            expect(findTask(rotation, 'OOS/PFL')).toMatchObject(nobody);
            expect(listPeople(rotation.timeSlots[2])).toEqual([1, 2, 3, 4, 5]);
        }

        // Times the wrong way round make no delivery, and no lunch.
        const backwards = configure({
            deliveryStartTime: '16:00',
            deliveryEndTime: '12:00',
            lunchStartTime: '14:00',
            lunchEndTime: '13:30',
        });
        expect(findTask(plan(WEEKDAY, backwards), 'OOS/PFL')).toMatchObject(nobody);
        expect(listSlotTimes(plan(WEEKEND, backwards))).toEqual(
            listSlotTimes(plan(WEEKEND, configure({ hasLunch: false })))
        );
    });

    it('gives the delivery in turn to anyone in by its shift start and until it is due, where the settings say so', () => {
        const earlier = configure({ canEarlierShiftsTakeDelivery: true });
        const findDelivery = (shifts: readonly WorkShift[], options: RotationOptions, boardDate: string) =>
            findTask(plan(shifts, { ...options, boardDate }), 'OOS/PFL')?.technicianIds;
        const days = ['2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16'];

        // 1 to 5 are in by noon and until 4:00, and each has it one day. 6 comes in at 2:00, 7 at 12:30, and 8
        // leaves at 1:00, before it is due: none of those has it. Without the setting, 5 has it every day.
        const longer = [...WEEKDAY, createShift(7, '12:30', '21:00'), createShift(8, '09:00', '13:00')];
        expect(days.map((day) => findDelivery(longer, earlier, day))).toEqual([[3], [4], [5], [1], [2]]);
        expect(days.map((day) => findDelivery(WEEKDAY, OPTIONS, day))).toEqual([[5], [5], [5], [5], [5]]);

        // An opener who has it is in the zones until noon, and back when it is due.
        const opener = plan(WEEKDAY, { ...earlier, boardDate: '2026-11-15' });
        expect(findTask(opener, 'OOS/PFL')).toMatchObject({ when: '4 PM', technicianIds: [1] });
        expect(listSlotTimes(opener).slice(1, 4)).toEqual(['10:00-12:00', '12:00-14:00', '14:00-17:00']);
        expect(opener.timeSlots.slice(1, 4).map((slot) => listPeople(slot).includes(1))).toEqual([true, false, true]);

        // The other opener has MSC, as the one with the delivery has its tasks already.
        expect(findTask(opener, 'MSC')?.technicianIds).toEqual([2]);
    });

    it('gives the delivery to someone in before its shift starts on a day nobody starts then, where the settings say so', () => {
        const earlier = configure({ canEarlierShiftsTakeDelivery: true });
        const weekend = plan(WEEKEND, earlier);
        expect(findTask(weekend, 'OOS/PFL')).toMatchObject({ when: '4 PM', technicianIds: [3] });
        expect(listSlotTimes(weekend)).toEqual(['09:00-12:00', '12:00-14:00', '14:00-16:00', '16:00-18:00']);
        expect(weekend.timeSlots.map(listPeople)).toEqual([
            [1, 2, 3],
            [1, 2],
            [1, 2],
            [1, 2, 3],
        ]);

        // Where nobody in by noon is still in when it is due, whoever starts at noon has it, as without the setting.
        const short = [
            createShift(1, '08:45', '15:00'),
            createShift(2, '08:45', '15:00'),
            createShift(3, '12:00', '15:00'),
        ];
        expect(findTask(plan(short, earlier), 'OOS/PFL')).toMatchObject({ when: '3 PM', technicianIds: [3] });
        expect(plan(short, earlier)).toEqual(plan(short));
    });

    it("writes a task's when as the pharmacy's own text, where its settings have one", () => {
        const tasks = {
            ...AUTOGENERATION.tasks,
            MQ: word(' By 10 AM '),
            MSC: word(''),
            PCP: word('All day'),
            TPR: word(''),
            'OOS/PFL': word('After lunch'),
        };
        const rotation = plan(WEEKDAY, configure({ tasks }));

        expect(findTask(rotation, 'MQ')).toMatchObject({ when: 'By 10 AM', technicianIds: [1, 2] });
        expect(findTask(rotation, 'WCB/CMD')?.when).toBe('Morning');
        expect(findTask(rotation, 'PCP')).toMatchObject({ when: 'All day', isForEveryone: true });
        expect(findTask(rotation, 'OOS/PFL')).toMatchObject({ when: 'After lunch', technicianIds: [5] });

        // An empty text writes nothing, and the task is still given out.
        expect(findTask(rotation, 'MSC')?.when).toBe('');
        expect(findTask(rotation, 'MSC')?.technicianIds).toHaveLength(1);
        expect(findTask(rotation, 'TPR')?.when).toBe('');
        expect(findTask(rotation, 'TPR')?.technicianIds).toHaveLength(3);

        // The tasks left as they were keep the time they are due.
        expect(findTask(rotation, 'Exception counts')).toMatchObject({ when: '4 PM', technicianIds: [5] });
        expect(findTask(rotation, 'Deletes')?.when).toBe('8 PM');

        // Who has what, and when the slots are, does not change with when a task is due.
        expect(rotation.timeSlots).toEqual(plan(WEEKDAY).timeSlots);
        expect(rotation.tasks.map((task) => task.technicianIds)).toEqual(
            plan(WEEKDAY).tasks.map((task) => task.technicianIds)
        );

        // Nobody is on the delivery at the weekend, so its tasks have no when, whatever the wording.
        expect(findTask(plan(WEEKEND, configure({ tasks })), 'OOS/PFL')).toMatchObject({ when: '', technicianIds: [] });
    });

    it('gives the openers MQ and one of them MSC, and a morning person who is not on PCP has WCB/CMD', () => {
        const rotation = plan(WEEKDAY, assign(SPLIT_PCP));
        const pcp = findTask(rotation, 'PCP')!.technicianIds;
        const [msc] = findTask(rotation, 'MSC')!.technicianIds;
        const [wcb] = findTask(rotation, 'WCB/CMD')!.technicianIds;

        expect([...findTask(rotation, 'MQ')!.technicianIds].sort((a, b) => a - b)).toEqual([1, 2]);
        expect(findTask(rotation, 'MQ')?.when).toBe('Opening');
        expect([1, 2]).toContain(msc);
        expect(pcp).not.toContain(msc);

        // 3 and 4 come in before noon and do not open.
        expect([3, 4]).toContain(wcb);
        expect(pcp).not.toContain(wcb);
        expect(findTask(rotation, 'WCB/CMD')?.when).toBe('Morning');
    });

    it('splits PCP, TPR and Deletes across everyone where PCP is split too, the earliest in starting on PCP', () => {
        const rotation = plan(WEEKDAY, assign(SPLIT_PCP));
        const teams = ['PCP', 'TPR', 'Deletes'].map((what) => findTask(rotation, what)!);

        expect(teams.map((task) => task.technicianIds.length)).toEqual([2, 2, 2]);
        expect(teams.flatMap((task) => task.technicianIds).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
        expect([1, 2]).toContain(teams[0].technicianIds[0]);

        // One technician has all three, and nobody is left for WCB/CMD.
        const alone = plan([createShift(1, '09:00', '13:00')], assign(SPLIT_PCP));
        expect(['PCP', 'TPR', 'Deletes'].map((what) => findTask(alone, what)?.technicianIds)).toEqual([[1], [1], [1]]);
        expect(findTask(alone, 'WCB/CMD')).toMatchObject({ when: '', technicianIds: [] });
    });

    it('gives PCP to everyone by default, written "All", and splits TPR and Deletes across everyone', () => {
        const rotation = plan(WEEKDAY);

        expect(findTask(rotation, 'PCP')).toEqual({
            what: 'PCP',
            when: '8 PM',
            technicianIds: [],
            isForEveryone: true,
        });
        const teams = ['TPR', 'Deletes'].map((what) => findTask(rotation, what)!.technicianIds);
        expect(teams.map((team) => team.length)).toEqual([3, 3]);
        expect(teams.flat().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);

        // Nobody is off PCP, so MSC goes to an opener and WCB/CMD to a morning person who does not open.
        expect([1, 2]).toContain(findTask(rotation, 'MSC')!.technicianIds[0]);
        expect([3, 4]).toContain(findTask(rotation, 'WCB/CMD')!.technicianIds[0]);

        // The board's PCP row says "All", and has names again once generated with PCP split.
        const findPcp = (board: Board) => board.notes.find((note) => note.what === 'PCP');
        const filled = fillBoardFromShifts(createBlankBoard(), WEEKDAY, OPTIONS);
        expect(findPcp(filled)).toMatchObject({ technicianIds: [], isForEveryone: true });
        expect(findPcp(fillBoardFromShifts(filled, WEEKDAY, assign(SPLIT_PCP)))).toMatchObject({
            technicianIds: findTask(plan(WEEKDAY, assign(SPLIT_PCP)), 'PCP')?.technicianIds,
            isForEveryone: false,
        });
    });

    it('gives a task to a number of technicians, one from each part of the day, the least busy of it', () => {
        const byCount = plan(
            WEEKDAY,
            assign({ ...SPLIT_PCP, MSC: 'oneTechnician', TPR: 'twoTechnicians', MQ: 'threeTechnicians' })
        );
        const [msc, tpr, mq] = ['MSC', 'TPR', 'MQ'].map((what) => findTask(byCount, what)!.technicianIds);

        expect(msc).toHaveLength(1);
        expect(mq).toHaveLength(3);
        expect(tpr).toHaveLength(2);

        // In order of their start: 1 and 2 at 8:45, then 3 to 6. The first of two from each half of the day, the
        // first of three from each third.
        expect([1, 2, 3]).toContain(tpr[0]);
        expect([4, 5, 6]).toContain(tpr[1]);
        expect([1, 2]).toContain(mq[0]);
        expect([3, 4]).toContain(mq[1]);
        expect([5, 6]).toContain(mq[2]);

        // TPR left the share, so PCP and Deletes share everyone between them.
        const shared = ['PCP', 'Deletes'].map((what) => findTask(byCount, what)!.technicianIds);
        expect(shared.flat().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);

        // With PCP the only one shared, everyone has it, and WCB/CMD still goes to a morning person.
        const pcpAlone = plan(WEEKDAY, assign({ ...SPLIT_PCP, TPR: 'twoTechnicians', Deletes: 'twoTechnicians' }));
        expect(findTask(pcpAlone, 'PCP')?.technicianIds).toHaveLength(6);
        expect([3, 4]).toContain(findTask(pcpAlone, 'WCB/CMD')!.technicianIds[0]);

        // More than are in: everyone there.
        const alone = plan([createShift(1, '09:00', '13:00')], assign({ TPR: 'threeTechnicians' }));
        expect(findTask(alone, 'TPR')?.technicianIds).toEqual([1]);
    });

    it('shares a task in turn with every other set so, and gives any task to any of the groups', () => {
        // MSC joins the share. It is given out before PCP, so the earliest in starts on it.
        const moreShared = plan(WEEKDAY, assign({ ...SPLIT_PCP, MSC: 'shared' }));
        const teams = ['MSC', 'PCP', 'TPR', 'Deletes'].map((what) => findTask(moreShared, what)!.technicianIds);
        expect(teams.map((team) => team.length)).toEqual([2, 2, 1, 1]);
        expect(teams.flat().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
        expect([1, 2]).toContain(teams[0][0]);

        // Nothing shared at all, and the delivery's tasks to the openers and a morning person.
        const unshared = plan(
            WEEKDAY,
            assign({
                PCP: 'oneTechnician',
                TPR: 'oneTechnician',
                Deletes: 'oneTechnician',
                'Exception counts': 'openers',
                'OOS/PFL': 'morning',
            })
        );
        expect(['PCP', 'TPR', 'Deletes'].map((what) => findTask(unshared, what)!.technicianIds.length)).toEqual([
            1, 1, 1,
        ]);
        expect([...findTask(unshared, 'Exception counts')!.technicianIds].sort((a, b) => a - b)).toEqual([1, 2]);
        expect([3, 4]).toContain(findTask(unshared, 'OOS/PFL')!.technicianIds[0]);

        // Still due with the delivery, by whoever has it. A day with no delivery has no such time.
        expect(findTask(unshared, 'Exception counts')?.when).toBe('4 PM');
        const weekend = plan(WEEKEND, assign({ 'Exception counts': 'openers' }));
        expect(findTask(weekend, 'Exception counts')?.when).toBe('');
        expect(findTask(weekend, 'Exception counts')?.technicianIds).toHaveLength(3);
    });

    it('has a task due before the pharmacy closes, or before the day ends if that is sooner', () => {
        const listWhens = (rotation: Rotation) =>
            ['PCP', 'TPR', 'Deletes'].map((what) => findTask(rotation, what)?.when);
        const closeAt = (hour: number): RotationOptions => ({ ...OPTIONS, closingMinutes: hour * 60 });

        // PCP, TPR and Deletes are due an hour before, until the pharmacy says otherwise. It closes at 9:00, when the
        // weekday's last technician leaves.
        expect(listWhens(plan(WEEKDAY, closeAt(21)))).toEqual(['8 PM', '8 PM', '8 PM']);
        expect(listWhens(plan(WEEKDAY, { ...closeAt(21), clockFormat: '24-hour' }))).toEqual([
            '20:00',
            '20:00',
            '20:00',
        ]);

        // It closes at 8:00, an hour before they leave.
        expect(listWhens(plan(WEEKDAY, closeAt(20)))).toEqual(['7 PM', '7 PM', '7 PM']);

        // The day ends first: the weekend day at 6:00, and the weekday of a pharmacy that closes at 10:00, past
        // midnight, or never.
        expect(listWhens(plan(WEEKEND, closeAt(21)))).toEqual(['5 PM', '5 PM', '5 PM']);
        expect(listWhens(plan(WEEKDAY))).toEqual(['8 PM', '8 PM', '8 PM']);
        expect(listWhens(plan(WEEKDAY, closeAt(26)))).toEqual(['8 PM', '8 PM', '8 PM']);
    });

    it("has a task due as long before closing as the pharmacy's settings say, whatever the task", () => {
        const findWhens = (rotation: Rotation) =>
            Object.fromEntries(rotation.tasks.map((task) => [task.what, task.when]));
        const tasks = {
            ...AUTOGENERATION.tasks,
            PCP: beforeClosing(0),
            TPR: beforeClosing(30),
            Deletes: beforeClosing(120),
            MQ: beforeClosing(180),
            'OOS/PFL': beforeClosing(60),
        };
        const options: RotationOptions = { ...configure({ tasks }), closingMinutes: 21 * 60 };

        // The weekday closes at 9:00. Whoever has the delivery still has its task, due with the others now.
        expect(findWhens(plan(WEEKDAY, options))).toMatchObject({
            PCP: '9 PM',
            TPR: '8:30 PM',
            Deletes: '7 PM',
            MQ: '6 PM',
            'OOS/PFL': '8 PM',
            'Exception counts': '4 PM',
        });
        expect(findTask(plan(WEEKDAY, options), 'OOS/PFL')?.technicianIds).toEqual([5]);

        // The weekend day ends at 6:00, and nobody has the delivery.
        expect(findWhens(plan(WEEKEND, options))).toMatchObject({
            PCP: '6 PM',
            TPR: '5:30 PM',
            Deletes: '4 PM',
            MQ: '3 PM',
            'OOS/PFL': '',
        });

        // No task is due before the day starts: on a day of two hours, three hours before closing is its opening.
        expect(findWhens(plan([createShift(1, '09:00', '11:00')], options))).toMatchObject({
            PCP: '11 AM',
            TPR: '10:30 AM',
            Deletes: '9 AM',
            MQ: '9 AM',
        });
    });

    it("writes the rotation on a board, and keeps what is not the rotation's", () => {
        const blank = createBlankBoard();
        const board = {
            ...blank,
            phlomometer: { ...blank.phlomometer, F1: { under: '5', above: '15' } },
            ic3Calls: { ...blank.ic3Calls, FILL: { amount: '40', technicianIds: [2] } },
            notes: [
                ...blank.notes.map((note) =>
                    note.what === 'DUR' ? { ...note, when: 'by noon', technicianIds: [9] } : note
                ),
                { ...createNote(), what: 'Inventory', technicianIds: [1] },
            ],
        };
        const filled = fillBoardFromShifts(board, WEEKEND, OPTIONS);
        const rotation = plan(WEEKEND);

        // The sheet keeps its eight rows: the day's four slots, then four empty ones.
        expect(filled.timeSlots).toHaveLength(8);
        expect(filled.timeSlots.slice(0, 4)).toEqual(rotation.timeSlots);
        expect(filled.timeSlots.slice(4)).toEqual(blank.timeSlots.slice(4));
        expect(filled.notes.find((note) => note.what === 'MQ')).toMatchObject({ isFixed: true, when: 'Opening' });
        expect(filled.notes.find((note) => note.what === 'PCP')?.technicianIds).toEqual(
            findTask(rotation, 'PCP')?.technicianIds
        );

        expect(filled.phlomometer).toBe(board.phlomometer);
        expect(filled.ic3Calls).toBe(board.ic3Calls);
        expect(filled.notes.find((note) => note.what === 'DUR')).toMatchObject({ when: 'by noon', technicianIds: [9] });
        expect(filled.notes.find((note) => note.what === 'Immunizer')).toMatchObject({ when: '', technicianIds: [] });
        expect(filled.notes[filled.notes.length - 1]).toMatchObject({ what: 'Inventory', technicianIds: [1] });
    });

    it('takes off a board what an earlier rotation put on it and this one does not', () => {
        const weekday = fillBoardFromShifts(createBlankBoard(), WEEKDAY, OPTIONS);
        const weekend = fillBoardFromShifts(weekday, WEEKEND, OPTIONS);

        expect(weekday.notes.find((note) => note.what === 'OOS/PFL')?.technicianIds).toEqual([5]);
        expect(weekend.notes.find((note) => note.what === 'OOS/PFL')).toMatchObject({ when: '', technicianIds: [] });
        expect(weekend.timeSlots.slice(4).every((slot) => slot.startTime === '' && listPeople(slot).length === 0)).toBe(
            true
        );
    });

    it('leaves a board as it was when there are no shifts to fill it in from, or when it says the same already', () => {
        const board = createBlankBoard();
        const filled = fillBoardFromShifts(board, WEEKEND, OPTIONS);

        expect(fillBoardFromShifts(board, [], OPTIONS)).toBe(board);
        expect(fillBoardFromShifts(filled, WEEKEND, OPTIONS)).toBe(filled);
    });

    it('goes past eight rows for a day too long for them', () => {
        // Open all day and night: nine slots at the least, none of them longer than three hours.
        const shifts = [createShift(1, '00:00', '24:00'), createShift(2, '00:00', '24:00')];
        const filled = fillBoardFromShifts(createBlankBoard(), shifts, ALL_DAY_OPTIONS);

        expect(filled.timeSlots).toHaveLength(9);
        expect(filled.timeSlots[0]).toMatchObject({ startTime: '00:00', endTime: '02:00' });
        expect(filled.timeSlots[8]).toMatchObject({ startTime: '21:00', endTime: '24:00' });
    });
});
