import { describe, expect, it } from 'vitest';
import { createBlankBoard, createNote } from '@/lib/board';
import type { TimeSlot, ZoneKey } from '@/lib/records';
import {
    fillBoardFromShifts,
    findDayHours,
    planRotation,
    type Rotation,
    type RotationOptions,
    type WorkShift,
} from '@/lib/rotation';
import { ZONES } from '@/lib/zones';

const OPTIONS: RotationOptions = { boardDate: '2026-11-12', clockFormat: '12-hour' };

function createShift(technicianId: number, startTime: string, endTime: string): WorkShift {
    return { technicianId, startTime, endTime };
}

/**
 * A weekday at the owner's pharmacy: 1 and 2 open at 9:00 (in from 8:45), one more comes in at 10:00, at 11:00, at
 * noon (who has the order) and at 2:00, and they leave from 5:00 on, until 5 and 6 close at 9:00.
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
        expect(findDayHours(WEEKDAY)).toEqual({ openTime: '09:00', closeTime: '21:00' });
        expect(findDayHours([createShift(1, '09:45', '18:00')])).toEqual({ openTime: '10:00', closeTime: '18:00' });
        expect(findDayHours([createShift(1, '08:30', '17:15')])).toEqual({ openTime: '09:00', closeTime: '17:00' });
        expect(findDayHours([createShift(1, '09:00', '13:00')])).toEqual({ openTime: '09:00', closeTime: '13:00' });
    });

    it('makes no day of no shifts, nor of less than an hour', () => {
        expect(findDayHours([])).toBeNull();
        expect(planRotation([], OPTIONS)).toBeNull();
        expect(planRotation([createShift(1, '09:15', '09:45')], OPTIONS)).toBeNull();
    });

    it('ends a time slot where someone comes in or leaves', () => {
        // Whoever has the order comes in at noon but joins the zones at 4:00, so no slot starts at noon.
        expect(listSlotTimes(plan(WEEKDAY))).toEqual([
            '09:00-10:00',
            '10:00-11:00',
            '11:00-14:00',
            '14:00-16:00',
            '16:00-17:00',
            '17:00-19:00',
            '19:00-20:00',
            '20:00-21:00',
        ]);
    });

    it('ends a time slot at the meal break, and writes it up to the end of the break', () => {
        const shifts = [
            createShift(1, '09:00', '13:30'),
            createShift(2, '09:00', '17:00'),
            createShift(3, '13:00', '17:00'),
        ];
        const rotation = plan(shifts);

        // Nobody comes or goes between 11:00 and 5:00 but for the break: the slot before it reads 2:00, not 1:30.
        expect(listSlotTimes(rotation)).toEqual(['09:00-11:00', '11:00-14:00', '14:00-17:00']);

        // 1 goes home at the break. 3 comes in half an hour before it, and counts from after it.
        expect(rotation.timeSlots.map(listPeople)).toEqual([
            [1, 2],
            [1, 2],
            [2, 3],
        ]);

        // A day that closes before the break has no 2:00 in it.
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
            createShift(1, '08:45', '16:30'),
            createShift(2, '09:00', '18:00'),
            createShift(3, '10:15', '18:00'),
            createShift(4, '14:30', '18:00'),
        ];
        const rotation = plan(shifts);

        // 1 leaves at 4:30, 3 comes at 10:15, 4 at 2:30: counted until 4:00, from 10:00 and from 3:00.
        expect(listSlotTimes(rotation)).toEqual([
            '09:00-10:00',
            '10:00-12:00',
            '12:00-14:00',
            '14:00-15:00',
            '15:00-16:00',
            '16:00-18:00',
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
            '1 1 1 0 0',
            '1 1 1 0 1',
            '1 1 1 1 1',
            '2 1 1 1 1',
            '1 1 1 0 1',
            '1 1 1 0 0',
            '1 1 1 0 0',
        ]);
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

        // 5 has the order from noon and is out of the zones until 4:00.
        expect(rotation.timeSlots.map(listPeople)).toEqual([
            [1, 2],
            [1, 2, 3],
            [1, 2, 3, 4],
            [1, 2, 3, 4, 6],
            [1, 2, 3, 4, 5, 6],
            [3, 4, 5, 6],
            [4, 5, 6],
            [5, 6],
        ]);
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

    it('keeps the day to the eight rows of the sheet, joining two slots that few people come or go between', () => {
        // Someone comes in or leaves every hour: nine slots, were none joined.
        const shifts = [
            createShift(1, '08:00', '18:00'),
            createShift(2, '08:00', '15:00'),
            createShift(3, '09:00', '16:00'),
            createShift(4, '10:00', '17:00'),
            createShift(5, '11:00', '18:00'),
            createShift(6, '08:00', '12:00'),
            createShift(7, '14:00', '18:00'),
        ];
        const rotation = plan(shifts);

        // 9:00 to 10:00 and 10:00 to 11:00 are joined: only 4 comes in between. The opening slot is left alone.
        expect(listSlotTimes(rotation)).toEqual([
            '08:00-09:00',
            '09:00-11:00',
            '11:00-12:00',
            '12:00-14:00',
            '14:00-15:00',
            '15:00-16:00',
            '16:00-17:00',
            '17:00-18:00',
        ]);

        // 4 is in for the second half of the joined slot only, and so has the last station to be filled: with five
        // in, Fill 2.
        expect(listPeople(rotation.timeSlots[1])).toEqual([1, 2, 3, 4, 6]);
        expect(rotation.timeSlots[1].assignments.fill2).toEqual([4]);
        expect(listRepeats(rotation)).toEqual([]);
    });

    it('gives the order to one of those who start at noon, out of the zones until 3 or 4 PM', () => {
        const rotation = plan(WEEKDAY);

        expect(findTask(rotation, 'Exception counts')).toEqual({
            what: 'Exception counts',
            when: '12 PM - 4 PM',
            technicianIds: [5],
        });
        expect(findTask(rotation, 'OOS/PFL')).toMatchObject({ when: '12 PM - 4 PM', technicianIds: [5] });

        // A slot that starts at 3:00 ends the order there.
        const earlier = plan([...WEEKDAY, createShift(7, '15:00', '21:00')]);
        expect(findTask(earlier, 'OOS/PFL')).toMatchObject({ when: '12 PM - 3 PM', technicianIds: [5] });
        expect(findTask(plan(WEEKDAY, { ...OPTIONS, clockFormat: '24-hour' }), 'OOS/PFL')?.when).toBe('12:00 - 16:00');
    });

    it('has no order on a day nobody starts at noon', () => {
        const rotation = plan(WEEKEND);

        expect(findTask(rotation, 'Exception counts')).toEqual({
            what: 'Exception counts',
            when: '',
            technicianIds: [],
        });
        expect(findTask(rotation, 'OOS/PFL')).toMatchObject({ when: '', technicianIds: [] });
    });

    it('gives the openers MQ and one of them MSC, and a morning person who is not on PCP has WCB/CMD', () => {
        const rotation = plan(WEEKDAY);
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

    it('shares PCP, TPR and Deletes between everyone, the earliest in starting on PCP', () => {
        const rotation = plan(WEEKDAY);
        const teams = ['PCP', 'TPR', 'Deletes'].map((what) => findTask(rotation, what)!);

        expect(teams.map((task) => task.technicianIds.length)).toEqual([2, 2, 2]);
        expect(teams.flatMap((task) => task.technicianIds).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
        expect(teams.every((task) => task.when === 'All day')).toBe(true);
        expect([1, 2]).toContain(teams[0].technicianIds[0]);

        // One technician has all three, and nobody is left for WCB/CMD.
        const alone = plan([createShift(1, '09:00', '13:00')]);
        expect(['PCP', 'TPR', 'Deletes'].map((what) => findTask(alone, what)?.technicianIds)).toEqual([[1], [1], [1]]);
        expect(findTask(alone, 'WCB/CMD')).toMatchObject({ when: '', technicianIds: [] });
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
        // Open all day and night: two-hour slots, and no two of them can be joined within three hours.
        const shifts = [createShift(1, '00:00', '24:00'), createShift(2, '00:00', '24:00')];
        const filled = fillBoardFromShifts(createBlankBoard(), shifts, OPTIONS);

        expect(filled.timeSlots).toHaveLength(12);
        expect(filled.timeSlots[0]).toMatchObject({ startTime: '00:00', endTime: '02:00' });
        expect(filled.timeSlots[11]).toMatchObject({ startTime: '22:00', endTime: '24:00' });
    });
});
