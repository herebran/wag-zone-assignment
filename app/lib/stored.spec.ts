import { describe, expect, it } from 'vitest';
import { createBlankBoard } from '@/lib/board';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { readBoard, readRoster, readSavedBoard, readSavedBoards, readSettings } from '@/lib/stored';
import { createSampleBoard, SAMPLE_TECHNICIANS } from '@/testing/sampleBoard';

/** A value as it comes back out of storage. */
function passThroughJson(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value));
}

describe('stored', () => {
    it('reads a board back as it was saved', () => {
        const board = createSampleBoard();

        expect(readBoard(passThroughJson(board))).toEqual(board);
    });

    it('gives the blank board for anything that is no board', () => {
        const blank = createBlankBoard();

        expect(readBoard(undefined)).toEqual(blank);
        expect(readBoard('board')).toEqual(blank);
        expect(readBoard([1, 2])).toEqual(blank);
        expect(readBoard({ timeSlots: [], notes: 'none' })).toEqual(blank);
    });

    it('keeps what fits of a board and fills in the rest', () => {
        const board = readBoard({
            timeSlots: [
                { startTime: '08:00', endTime: 'late', assignments: { outWindow: [1, 1, '2', 2.5, 3], attic: [4] } },
                null,
            ],
            phlomometer: { F1: { under: 5, above: '15' } },
            ic3Calls: { FILL: { amount: '40', technicianIds: 'everyone' } },
            notes: [{ what: 'Inventory', isFixed: 'yes', technicianIds: [2] }],
        });

        expect(board.timeSlots).toHaveLength(2);
        expect(board.timeSlots[0]).toMatchObject({ startTime: '08:00', endTime: '' });
        expect(board.timeSlots[0].assignments.outWindow).toEqual([1, 3]);
        expect(board.timeSlots[0].assignments).not.toHaveProperty('attic');
        expect(board.timeSlots[1]).toEqual(createBlankBoard().timeSlots[0]);
        expect(board.phlomometer.F1).toEqual({ under: '', above: '15' });
        expect(board.phlomometer.REV).toEqual({ under: '', above: '' });
        expect(board.ic3Calls.FILL).toEqual({ amount: '40', technicianIds: [] });
        expect(board.notes).toEqual([
            { what: 'Inventory', isFixed: false, when: '', technicianIds: [2], isForEveryone: false },
        ]);

        // A note for everyone has no names of its own.
        const forEveryone = readBoard({
            notes: [{ what: 'PCP', isFixed: true, technicianIds: [2], isForEveryone: true }],
        });
        expect(forEveryone.notes[0]).toMatchObject({ technicianIds: [], isForEveryone: true });
    });

    it('reads a saved board with the moment of its last change, and none where there is none', () => {
        const savedBoard = { updatedAt: '2026-11-12T20:05:00.000Z', board: createSampleBoard() };

        expect(readSavedBoard(passThroughJson(savedBoard))).toEqual(savedBoard);
        expect(readSavedBoard(undefined)).toBeNull();
        expect(readSavedBoard({ updatedAt: '2026-11-12T20:05:00.000Z' })).toBeNull();
    });

    it('reads the boards of a backup by their day, leaving out what is not filed under a date', () => {
        const savedBoard = { updatedAt: '', board: createBlankBoard() };
        const boards = readSavedBoards({
            '2026-11-12': savedBoard,
            '2026-02-30': savedBoard,
            yesterday: savedBoard,
            '2026-11-13': 'a board',
        });

        expect(Object.keys(boards)).toEqual(['2026-11-12']);
    });

    it('reads the roster back as it was saved', () => {
        const roster = { nextTechnicianId: 12, technicians: [...SAMPLE_TECHNICIANS] };

        expect(readRoster(passThroughJson(roster))).toEqual(roster);
        expect(readRoster(undefined)).toEqual({ nextTechnicianId: 1, technicians: [] });
    });

    it('leaves out a technician without an id or a name, and never hands out an id in use', () => {
        const roster = readRoster({
            nextTechnicianId: 2,
            technicians: [
                { id: 5, firstName: ' Jane ', lastName: 'Doe', role: '' },
                { id: 5, firstName: 'Twin', lastName: 'Doe' },
                { id: 6, firstName: '', lastName: 'Nameless' },
                { firstName: 'No', lastName: 'Id' },
                'someone',
            ],
        });

        expect(roster.technicians).toEqual([
            { id: 5, firstName: 'Jane', lastName: 'Doe', abbreviation: '', role: 'Tech', createdAt: '' },
        ]);
        expect(roster.nextTechnicianId).toBe(6);
    });

    it('reads the settings back as they were saved, and the defaults where there are none', () => {
        const settings = {
            ...DEFAULT_SETTINGS,
            closeTime: '24:00',
            clockFormat: '24-hour',
            timeStepMinutes: 60,
            nameStyle: 'firstLast',
            hasNotes: false,
            hiddenZones: ['red', 'cpwLead'],
            exportStyle: 'pdf',
            hasShortPdfTimes: false,
        };

        expect(readSettings(passThroughJson(settings))).toEqual(settings);
        expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);

        // The export once had a grid style. A pharmacy that still has it saved gets the list.
        expect(readSettings({ exportStyle: 'grid' })).toEqual(DEFAULT_SETTINGS);
    });

    it('reads the autogeneration configuration back, and the defaults for what is missing or makes no sense', () => {
        const defaults = DEFAULT_SETTINGS.autogeneration;
        const autogeneration = {
            hasLunch: false,
            lunchStartTime: '12:00',
            lunchEndTime: '13:00',
            hasDelivery: false,
            deliveryStartTime: '10:00',
            deliveryEndTime: '13:00',
            canEarlierShiftsTakeDelivery: true,
            tasks: {
                ...defaults.tasks,
                MQ: { due: 'text', when: 'By 10 AM' },
                MSC: { due: 'closing', minutesBeforeClosing: 180 },
                PCP: { due: 'text', when: '' },
                TPR: { due: 'closing', minutesBeforeClosing: 0 },
                'OOS/PFL': { due: 'closing', minutesBeforeClosing: 30 },
                Deletes: { due: 'delivery' },
            },
            assignees: {
                ...defaults.assignees,
                PCP: 'shared',
                TPR: 'twoTechnicians',
                MSC: 'shared',
                Deletes: 'delivery',
            },
        };
        expect(readSettings(passThroughJson({ ...DEFAULT_SETTINGS, autogeneration })).autogeneration).toEqual(
            autogeneration
        );

        // Settings saved before there was one, and one saved before an earlier shift could have the delivery or a
        // task could go to anyone.
        expect(readSettings({ hasNotes: false }).autogeneration).toEqual(defaults);
        const { canEarlierShiftsTakeDelivery, assignees, ...savedBefore } = autogeneration;
        expect(canEarlierShiftsTakeDelivery).toBe(true);
        expect(assignees).not.toEqual(defaults.assignees);
        expect(readSettings({ autogeneration: savedBefore }).autogeneration).toEqual({
            ...autogeneration,
            canEarlierShiftsTakeDelivery: false,
            assignees: defaults.assignees,
        });

        // Before a task could go to anyone, a box gave PCP to everyone. Ticked or not, PCP goes to everyone, as it
        // does by default now.
        for (const isPcpForEveryone of [true, false]) {
            const saved = readSettings({ autogeneration: { ...savedBefore, isPcpForEveryone } }).autogeneration;
            expect(saved.assignees.PCP).toBe('everyone');
            expect(saved).not.toHaveProperty('isPcpForEveryone');
        }

        // A task was first saved as a text alone, then as a text that could be automatic. An empty or an automatic
        // one got the time the task was due, which is its default now. Any other is the pharmacy's own text.
        const before = readSettings({
            autogeneration: {
                tasks: {
                    'Exception counts': { when: '' },
                    'OOS/PFL': { isAutomatic: true, when: '' },
                    PCP: { when: '' },
                    TPR: { when: 'All day' },
                    Deletes: { isAutomatic: false, when: '' },
                    MQ: { when: '' },
                    MSC: { isAutomatic: false, when: 'First thing' },
                },
            },
        });
        expect(before.autogeneration.tasks).toEqual({
            ...defaults.tasks,
            TPR: { due: 'text', when: 'All day' },
            Deletes: { due: 'text', when: '' },
            MQ: { due: 'text', when: '' },
            MSC: { due: 'text', when: 'First thing' },
        });

        // A time that is none, a lunch that ends before it starts, tasks that are due by nothing that makes sense (no
        // text, a time before closing that is not offered) and that go to nobody there is.
        const read = readSettings({
            autogeneration: {
                hasLunch: 'yes',
                lunchStartTime: '14:00',
                lunchEndTime: '13:30',
                deliveryStartTime: 'noon',
                deliveryEndTime: '18:00',
                canEarlierShiftsTakeDelivery: 'yes',
                tasks: {
                    MQ: { when: 7 },
                    PCP: 'All day',
                    TPR: { due: 'closing', minutesBeforeClosing: 45 },
                    MSC: { due: 'text' },
                    'WCB/CMD': { due: 'never', when: 'Tuesday' },
                },
                assignees: { PCP: 'nobody', MQ: 3, TPR: null },
            },
        });
        expect(read.autogeneration).toEqual({
            ...defaults,
            deliveryEndTime: '18:00',
            tasks: {
                ...defaults.tasks,
                MSC: { due: 'text', when: '' },
                'WCB/CMD': { due: 'text', when: 'Tuesday' },
            },
        });
    });

    it('takes the default for a setting that is not one of its choices', () => {
        const settings = readSettings({
            openTime: '7 AM',
            timeStepMinutes: 20,
            nameStyle: 'nickname',
            hasPhlomometer: 'no',
            hiddenZones: ['yellow', 'attic', 'purple'],
        });

        expect(settings).toEqual({ ...DEFAULT_SETTINGS, hiddenZones: ['purple', 'yellow'] });
    });
});
