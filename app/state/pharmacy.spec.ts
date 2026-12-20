import { describe, expect, it, vi } from 'vitest';
import { addTimeSlot, assignTechnician, createBlankBoard, setIc3Amount } from '@/lib/board';
import type { Technician } from '@/lib/records';
import { readWeeklySchedule } from '@/lib/schedule';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { createPharmacy } from '@/state/pharmacy';
import { getBoardKey, createMemoryStorage, ROSTER_KEY, SETTINGS_KEY } from '@/state/storage';
import { createSampleBoard } from '@/testing/sampleBoard';
import { layOutSchedule } from '@/testing/sampleSchedule';

const TODAY = '2026-11-12';
const SATURDAY = '2026-11-14';
const JANE = { firstName: 'Jane', lastName: 'Doe', abbreviation: 'JD' };
const SAM = { firstName: 'Sam', lastName: 'Adams', abbreviation: '' };

/** The sample week's schedule, which starts today. Jane Doe is on it, with five technicians the tests' roster lacks. */
const SCHEDULE = readWeeklySchedule(layOutSchedule(), new Date(2026, 10, 12));

/**
 * The pharmacy's data on its own storage, with a clock the test controls. Each change is one second after the last,
 * unless the test says otherwise.
 */
function createTestPharmacy(storage: Storage | null = createMemoryStorage()) {
    const clock = { time: new Date(2026, 10, 12, 9, 0, 0).getTime() };
    const pharmacy = createPharmacy({
        storage,
        now: () => {
            clock.time += 1000;
            return new Date(clock.time);
        },
    });

    return { pharmacy, storage, clock };
}

function describeTechnician({ id, firstName, lastName, abbreviation }: Technician): string {
    return `${id} ${firstName} ${lastName} (${abbreviation})`;
}

describe('pharmacy', () => {
    it("opens on today's blank board, an empty roster and the default settings", () => {
        const { pharmacy } = createTestPharmacy();

        expect(pharmacy.getState()).toEqual({
            technicians: [],
            settings: DEFAULT_SETTINGS,
            boardDate: TODAY,
            board: createBlankBoard(),
            isBoardSaved: false,
            savedBoardDates: [],
            canUndo: false,
            canRedo: false,
            storageStatus: 'saved',
        });
    });

    it('tells its listeners of every change, until they stop listening', () => {
        const { pharmacy } = createTestPharmacy();
        const listener = vi.fn();
        const stopListening = pharmacy.subscribe(listener);
        const stateBefore = pharmacy.getState();

        pharmacy.addTechnician(JANE);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(pharmacy.getState()).not.toBe(stateBefore);
        expect(pharmacy.getState().board).toBe(stateBefore.board);

        stopListening();
        pharmacy.addTechnician(SAM);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('keeps the roster in the order the settings ask for, each technician with an id of their own', () => {
        const { pharmacy } = createTestPharmacy();
        const jane = pharmacy.addTechnician({ firstName: '  Jane ', lastName: ' Doe', abbreviation: ' JD ' });
        const sam = pharmacy.addTechnician(SAM);

        expect(jane).toMatchObject({ id: 1, firstName: 'Jane', lastName: 'Doe', abbreviation: 'JD', role: 'Tech' });
        expect(sam.id).toBe(2);
        expect(pharmacy.getState().technicians.map((technician) => technician.id)).toEqual([1, 2]);

        pharmacy.updateSettings({ rosterOrder: 'lastName' });
        expect(pharmacy.getState().technicians.map((technician) => technician.id)).toEqual([2, 1]);
    });

    it('changes a technician, and never gives the id of one deleted to anyone else', () => {
        const { pharmacy, storage } = createTestPharmacy();
        const jane = pharmacy.addTechnician(JANE);
        pharmacy.updateTechnician(jane.id, { firstName: 'Janet', lastName: 'Doe', abbreviation: '' });
        pharmacy.setTechnicianRole(jane.id, 'RPh');
        expect(pharmacy.getState().technicians[0]).toMatchObject({ firstName: 'Janet', abbreviation: '', role: 'RPh' });

        pharmacy.deleteTechnician(jane.id);
        expect(pharmacy.getState().technicians).toEqual([]);
        expect(pharmacy.addTechnician(SAM).id).toBe(2);
        expect(createTestPharmacy(storage).pharmacy.addTechnician(JANE).id).toBe(3);
    });

    it('saves a board with the first change to it, and finds everything again when the page is opened again', () => {
        const { pharmacy, storage } = createTestPharmacy();
        const jane = pharmacy.addTechnician(JANE);
        pharmacy.updateSettings({ clockFormat: '24-hour', hiddenZones: ['red'] });
        expect(pharmacy.getState().isBoardSaved).toBe(false);

        pharmacy.changeBoard((board) =>
            assignTechnician(board, { kind: 'zone', slotIndex: 0, zone: 'fill1' }, jane.id)
        );
        expect(pharmacy.getState().isBoardSaved).toBe(true);
        expect(pharmacy.getState().savedBoardDates).toEqual([TODAY]);

        const reopened = createTestPharmacy(storage).pharmacy.getState();
        expect(reopened.technicians).toEqual(pharmacy.getState().technicians);
        expect(reopened.settings).toEqual(pharmacy.getState().settings);
        expect(reopened.board).toEqual(pharmacy.getState().board);
        expect(reopened.isBoardSaved).toBe(true);
        expect(reopened.canUndo).toBe(false);
    });

    it('does not save a change that changes nothing', () => {
        const { pharmacy } = createTestPharmacy();
        const listener = vi.fn();
        pharmacy.subscribe(listener);

        pharmacy.changeBoard((board) => board);

        expect(listener).not.toHaveBeenCalled();
        expect(pharmacy.getState().isBoardSaved).toBe(false);
    });

    it('undoes and redoes the changes to the open board, and saves the board it steps to', () => {
        const { pharmacy, storage } = createTestPharmacy();
        pharmacy.changeBoard(addTimeSlot);
        pharmacy.changeBoard(addTimeSlot);
        expect(pharmacy.getState()).toMatchObject({ canUndo: true, canRedo: false });

        pharmacy.undo();
        expect(pharmacy.getState().board.timeSlots).toHaveLength(9);
        expect(pharmacy.getState()).toMatchObject({ canUndo: true, canRedo: true });
        expect(createTestPharmacy(storage).pharmacy.getState().board.timeSlots).toHaveLength(9);

        pharmacy.redo();
        expect(pharmacy.getState().board.timeSlots).toHaveLength(10);

        pharmacy.undo();
        pharmacy.undo();
        pharmacy.undo();
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
        expect(pharmacy.getState()).toMatchObject({ canUndo: false, isBoardSaved: true });
    });

    it('makes one step to undo of typing in a field', () => {
        const { pharmacy, clock } = createTestPharmacy();
        for (const amount of ['2', '20', '200']) {
            // Each key press comes a tenth of a second after the last.
            clock.time -= 900;
            pharmacy.changeBoard((board) => setIc3Amount(board, 'F1', amount), 'ic3Call:F1');
        }
        expect(pharmacy.getState().board.ic3Calls.F1.amount).toBe('200');

        pharmacy.undo();
        expect(pharmacy.getState().board.ic3Calls.F1.amount).toBe('');
    });

    it('opens the board of another day with a history of its own', () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.changeBoard(addTimeSlot);
        pharmacy.openBoard('2026-11-13');
        expect(pharmacy.getState()).toMatchObject({ boardDate: '2026-11-13', isBoardSaved: false, canUndo: false });
        expect(pharmacy.getState().board).toEqual(createBlankBoard());

        pharmacy.changeBoard((board) => setIc3Amount(board, 'FILL', '40'));
        expect(pharmacy.getState().savedBoardDates).toEqual(['2026-11-13', TODAY]);

        pharmacy.openBoard(TODAY);
        expect(pharmacy.getState().board.timeSlots).toHaveLength(9);
        expect(pharmacy.getState()).toMatchObject({ isBoardSaved: true, canUndo: false });
    });

    it('clears the board, which undo takes back, and deletes it, which nothing does', () => {
        const { pharmacy, storage } = createTestPharmacy();
        pharmacy.changeBoard(addTimeSlot);
        pharmacy.clearBoard();
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
        expect(pharmacy.getState().isBoardSaved).toBe(true);

        pharmacy.undo();
        expect(pharmacy.getState().board.timeSlots).toHaveLength(9);

        pharmacy.deleteBoard();
        expect(pharmacy.getState()).toMatchObject({ isBoardSaved: false, savedBoardDates: [], canUndo: false });
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
        expect(storage?.getItem(getBoardKey(TODAY))).toBeNull();
    });

    it("copies another day's board over the open one, which undo takes back", () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.changeBoard(() => createSampleBoard());
        pharmacy.openBoard('2026-11-13');
        pharmacy.changeBoard(addTimeSlot);

        expect(pharmacy.copyBoardFrom(TODAY)).toBe(true);
        expect(pharmacy.getState().board).toEqual(createSampleBoard());
        expect(pharmacy.getState().boardDate).toBe('2026-11-13');

        pharmacy.undo();
        expect(pharmacy.getState().board.timeSlots).toHaveLength(9);
        expect(pharmacy.copyBoardFrom('2026-01-01')).toBe(false);
    });

    it("fills the chosen days' boards in from a schedule, and adds the technicians the roster lacks", () => {
        const { pharmacy, storage } = createTestPharmacy();
        const jane = pharmacy.addTechnician(JANE);
        const listener = vi.fn();
        pharmacy.subscribe(listener);

        const result = pharmacy.importSchedule(SCHEDULE, [TODAY, SATURDAY]);

        // Everyone in on the two days who is not Jane, with the ids after hers and their initials as abbreviation.
        expect(result.addedTechnicians.map(describeTechnician)).toEqual([
            '2 Samuel Lee (SL)',
            '3 Maria Garcia-Lopez (MG)',
            '4 Alejandro Hernandez (AH)',
            '5 Ana De La Cruz (AD)',
            "6 Pat O'Neil (PO)",
        ]);
        expect(result).toMatchObject({ shownZones: [], unsavedDates: [] });
        expect(listener).toHaveBeenCalledTimes(1);

        const state = pharmacy.getState();
        expect(state.technicians).toHaveLength(6);
        expect(state.technicians.find((technician) => technician.id === 4)).toMatchObject({
            abbreviation: 'AH',
            role: 'Tech',
        });
        expect(state.savedBoardDates).toEqual([SATURDAY, TODAY]);
        expect(state.board.timeSlots.slice(0, 2)).toMatchObject([
            { startTime: '09:00', endTime: '10:00' },
            { startTime: '10:00', endTime: '12:00' },
        ]);

        // Jane opens today, so she is on the board from 9:00 with the id she already had.
        const opening = state.board.timeSlots[0].assignments;
        expect([...opening.outWindow, ...opening.fill1].sort((a, b) => a - b)).toEqual([jane.id, 2]);

        const reopened = createTestPharmacy(storage).pharmacy;
        reopened.openBoard(SATURDAY);
        expect(reopened.getState().board.timeSlots[0]).toMatchObject({ startTime: '09:00', endTime: '11:00' });
        expect(reopened.getState().technicians).toHaveLength(6);
        expect(reopened.addTechnician(SAM).id).toBe(7);
    });

    it('gives someone a schedule adds more letters where the roster has their initials or their abbreviation', () => {
        const { pharmacy } = createTestPharmacy();

        // Her initials are Samuel Lee's, and her abbreviation is what Alejandro Hernandez's would be.
        const sara = pharmacy.addTechnician({ firstName: 'Sara', lastName: 'Long', abbreviation: 'AH' });

        expect(pharmacy.importSchedule(SCHEDULE, [TODAY]).addedTechnicians.map(describeTechnician)).toEqual([
            '2 Jane Doe (JD)',
            '3 Samuel Lee (SLE)',
            '4 Maria Garcia-Lopez (MG)',
            '5 Alejandro Hernandez (AHE)',
            '6 Ana De La Cruz (AD)',
            "7 Pat O'Neil (PO)",
        ]);
        expect(pharmacy.getState().technicians.find((technician) => technician.id === sara.id)).toEqual(sara);
    });

    it("works a schedule's boards out by the settings' autogeneration configuration", () => {
        const { pharmacy } = createTestPharmacy();
        const findNote = (what: string) => pharmacy.getState().board.notes.find((note) => note.what === what);
        const listSlotTimes = () =>
            pharmacy
                .getState()
                .board.timeSlots.filter((slot) => slot.startTime !== '')
                .map((slot) => `${slot.startTime}-${slot.endTime}`);

        pharmacy.importSchedule(SCHEDULE, [TODAY, SATURDAY]);
        const usual = pharmacy.getState().board;
        expect(findNote('MQ')?.when).toBe('Opening');
        expect(findNote('OOS/PFL')).toMatchObject({ when: '4 PM', technicianIds: [5] });
        expect(findNote('PCP')?.when).toBe('8 PM');

        const defaults = DEFAULT_SETTINGS.autogeneration;
        pharmacy.updateSettings({
            closeTime: '20:00',
            autogeneration: {
                ...defaults,
                hasLunch: false,
                hasDelivery: false,
                tasks: {
                    ...defaults.tasks,
                    MQ: { due: 'text', when: 'By 10 AM' },
                    TPR: { due: 'closing', minutesBeforeClosing: 120 },
                },
            },
        });

        // A board that is already generated stays as it is until it is generated again.
        expect(pharmacy.getState().board).toBe(usual);

        pharmacy.importSchedule(SCHEDULE, [TODAY, SATURDAY]);
        expect(findNote('MQ')?.when).toBe('By 10 AM');
        expect(findNote('OOS/PFL')).toMatchObject({ when: '', technicianIds: [] });

        // PCP is due an hour before the pharmacy closes by its settings, at 8:00 now, and TPR two hours before.
        expect(findNote('PCP')?.when).toBe('7 PM');
        expect(findNote('TPR')?.when).toBe('6 PM');

        // The Saturday no longer has a slot that ends with lunch.
        pharmacy.openBoard(SATURDAY);
        expect(listSlotTimes()).toEqual(['09:00-11:00', '11:00-13:00', '13:00-15:00', '15:00-18:00']);
    });

    it("keeps the boards it generates within the pharmacy's opening hours", () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.updateSettings({ openTime: '10:00', closeTime: '20:00' });
        pharmacy.importSchedule(SCHEDULE, [TODAY]);
        const timeSlots = pharmacy.getState().board.timeSlots.filter((slot) => slot.startTime !== '');

        // The Thursday's technicians are in from 9:00 AM to 9:00 PM.
        expect(timeSlots[0].startTime).toBe('10:00');
        expect(timeSlots.at(-1)?.endTime).toBe('20:00');
    });

    it('fills a board in again without adding anyone twice, and undoes the open board only', () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.importSchedule(SCHEDULE, [TODAY, SATURDAY]);

        expect(pharmacy.importSchedule(SCHEDULE, [TODAY, SATURDAY]).addedTechnicians).toEqual([]);
        expect(pharmacy.getState().technicians).toHaveLength(6);
        expect(pharmacy.getState().canUndo).toBe(true);

        pharmacy.undo();
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
        expect(pharmacy.getState().technicians).toHaveLength(6);

        pharmacy.openBoard(SATURDAY);
        expect(pharmacy.getState().canUndo).toBe(false);
        expect(pharmacy.getState().board.timeSlots[0].startTime).toBe('09:00');
    });

    it('keeps what a board had beside its time slots and tasks, and adds no board for a day with nobody in', () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.openBoard(SATURDAY);
        pharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '20'));
        pharmacy.openBoard(TODAY);

        // Nobody is scheduled on the Tuesday.
        pharmacy.importSchedule(SCHEDULE, [SATURDAY, '2026-11-17']);

        expect(pharmacy.getState().savedBoardDates).toEqual([SATURDAY]);
        expect(pharmacy.getState()).toMatchObject({ isBoardSaved: false, canUndo: false });
        pharmacy.openBoard(SATURDAY);
        expect(pharmacy.getState().board.ic3Calls.F1.amount).toBe('20');
        expect(pharmacy.getState().board.timeSlots[3]).toMatchObject({ startTime: '16:00', endTime: '18:00' });
    });

    it('turns a zone on again when a schedule puts someone in it', () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.updateSettings({ hiddenZones: ['red', 'yellow'] });

        // Three are in on the Saturday, which needs no Yellow Zone. Today has four in the zones from 11:00.
        expect(pharmacy.importSchedule(SCHEDULE, [SATURDAY]).shownZones).toEqual([]);
        expect(pharmacy.importSchedule(SCHEDULE, [TODAY]).shownZones).toEqual(['yellow']);
        expect(pharmacy.getState().settings.hiddenZones).toEqual(['red']);
    });

    it('says which days of a schedule the browser refused to save', () => {
        const { pharmacy, storage } = createTestPharmacy();
        pharmacy.importSchedule(SCHEDULE, [TODAY]);
        const setItem = vi.spyOn(storage!, 'setItem').mockImplementation((key) => {
            if (key === getBoardKey(SATURDAY)) {
                throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            }
        });

        const result = pharmacy.importSchedule(SCHEDULE, [SATURDAY, '2026-11-15']);
        setItem.mockRestore();

        expect(result.unsavedDates).toEqual([SATURDAY]);
        expect(pharmacy.getState().storageStatus).toBe('saved');
    });

    it('puts everything into a backup, and restores a browser from one', () => {
        const { pharmacy } = createTestPharmacy();
        pharmacy.addTechnician(JANE);
        pharmacy.updateSettings({ nameStyle: 'firstLast' });
        pharmacy.changeBoard(() => createSampleBoard());
        pharmacy.openBoard('2026-11-13');
        pharmacy.changeBoard(addTimeSlot);
        const backup = pharmacy.createBackup();
        expect(Object.keys(backup.boards)).toEqual(['2026-11-13', TODAY]);

        // Another browser, with its own roster and boards. The backup replaces them.
        const other = createTestPharmacy();
        other.pharmacy.addTechnician(SAM);
        other.pharmacy.openBoard('2026-10-01');
        other.pharmacy.changeBoard(addTimeSlot);
        other.pharmacy.openBoard(TODAY);
        other.pharmacy.restoreBackup(backup);

        const restored = other.pharmacy.getState();
        expect(restored.technicians.map((technician) => technician.firstName)).toEqual(['Jane']);
        expect(restored.settings.nameStyle).toBe('firstLast');
        expect(restored.savedBoardDates).toEqual(['2026-11-13', TODAY]);
        expect(restored.board).toEqual(createSampleBoard());
        expect(restored).toMatchObject({ isBoardSaved: true, canUndo: false });
        expect(other.pharmacy.addTechnician(SAM).id).toBe(2);
        expect(createTestPharmacy(other.storage).pharmacy.getState().savedBoardDates).toEqual(['2026-11-13', TODAY]);
    });

    it('reads again what another tab of the browser saved', () => {
        const { pharmacy, storage } = createTestPharmacy();
        const otherTab = createTestPharmacy(storage).pharmacy;
        pharmacy.changeBoard(addTimeSlot);

        otherTab.addTechnician(JANE);
        pharmacy.readChangeFromStorage(ROSTER_KEY);
        expect(pharmacy.getState().technicians).toHaveLength(1);
        expect(pharmacy.getState().canUndo).toBe(true);

        otherTab.updateSettings({ timeStepMinutes: 30 });
        pharmacy.readChangeFromStorage(SETTINGS_KEY);
        expect(pharmacy.getState().settings.timeStepMinutes).toBe(30);

        otherTab.openBoard('2026-11-20');
        otherTab.changeBoard(addTimeSlot);
        pharmacy.readChangeFromStorage(getBoardKey('2026-11-20'));
        expect(pharmacy.getState().savedBoardDates).toEqual(['2026-11-20', TODAY]);
        expect(pharmacy.getState().canUndo).toBe(true);

        // The other tab changes the board that is open here, so its version is shown.
        otherTab.openBoard(TODAY);
        otherTab.changeBoard((board) => setIc3Amount(board, 'F1', '20'));
        pharmacy.readChangeFromStorage(getBoardKey(TODAY));
        expect(pharmacy.getState().board.ic3Calls.F1.amount).toBe('20');
        expect(pharmacy.getState().canUndo).toBe(false);

        storage?.clear();
        pharmacy.readChangeFromStorage(null);
        expect(pharmacy.getState()).toMatchObject({ technicians: [], savedBoardDates: [], isBoardSaved: false });
    });

    it('says so when the browser refuses a change, and when it takes one again', () => {
        const { pharmacy, storage } = createTestPharmacy();
        const setItem = vi.spyOn(storage!, 'setItem').mockImplementation(() => {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        });
        pharmacy.changeBoard(addTimeSlot);
        expect(pharmacy.getState()).toMatchObject({
            storageStatus: 'failed',
            isBoardSaved: false,
            savedBoardDates: [],
        });
        expect(pharmacy.getState().board.timeSlots).toHaveLength(9);

        // A later change that saves does not fix the one that failed. The board is still not saved.
        setItem.mockRestore();
        pharmacy.updateSettings({ nameStyle: 'firstLast' });
        expect(pharmacy.getState().storageStatus).toBe('failed');

        pharmacy.changeBoard(addTimeSlot);
        expect(pharmacy.getState()).toMatchObject({
            storageStatus: 'saved',
            isBoardSaved: true,
            savedBoardDates: [TODAY],
        });
        expect(createTestPharmacy(storage).pharmacy.getState().board.timeSlots).toHaveLength(10);
    });

    it('has nothing left to save of a board the browser refused, once another board takes its place', () => {
        const { pharmacy, storage } = createTestPharmacy();
        const setItem = vi.spyOn(storage!, 'setItem').mockImplementation(() => {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        });
        pharmacy.changeBoard(addTimeSlot);
        setItem.mockRestore();

        pharmacy.openBoard('2026-11-13');
        expect(pharmacy.getState()).toMatchObject({ storageStatus: 'saved', savedBoardDates: [] });

        pharmacy.openBoard(TODAY);
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
    });

    it("keeps to the browser's own storage when given none, and to the page's memory where the browser blocks it", () => {
        localStorage.clear();
        createPharmacy().addTechnician(JANE);
        expect(createPharmacy().getState()).toMatchObject({
            technicians: [{ firstName: 'Jane' }],
            storageStatus: 'saved',
        });
        localStorage.clear();

        const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new DOMException('The operation is insecure.', 'SecurityError');
        });
        expect(createPharmacy().getState().storageStatus).toBe('blocked');
        getItem.mockRestore();
    });

    it('works for as long as the page is open where the browser blocks its storage', () => {
        const { pharmacy } = createTestPharmacy(null);
        pharmacy.addTechnician(JANE);
        pharmacy.changeBoard(addTimeSlot);
        pharmacy.openBoard('2026-11-13');
        pharmacy.openBoard(TODAY);

        expect(pharmacy.getState().storageStatus).toBe('blocked');
        expect(pharmacy.getState().technicians).toHaveLength(1);
        expect(pharmacy.getState().board.timeSlots).toHaveLength(9);
    });

    it('opens on what it can read when what is saved is damaged', () => {
        const storage = createMemoryStorage();
        storage.setItem(ROSTER_KEY, '{"technicians": [');
        storage.setItem(SETTINGS_KEY, '"dark mode"');
        storage.setItem(getBoardKey(TODAY), '{"board": {"timeSlots": "eight"}}');
        const { pharmacy } = createTestPharmacy(storage);

        expect(pharmacy.getState()).toMatchObject({ technicians: [], settings: DEFAULT_SETTINGS, isBoardSaved: true });
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
    });
});
