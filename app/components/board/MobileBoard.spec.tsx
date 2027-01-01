import { screen, waitForElementToBeRemoved, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assignTechnician, setIc3Amount } from '@/lib/board';
import type { Pharmacy } from '@/state/pharmacy';
import { createMemoryStorage } from '@/state/storage';
import { showOnMobile } from '@/testing/mobileScreen';
import { addSampleTechnicians, renderApp, TODAY } from '@/testing/renderApp';

const OUT_WINDOW_FIRST_SLOT = 'Assign a team member to Out Window, time slot 1';

/** Jane Doe at the Out Window and Sam Lee at Fill 1, both in the first time slot. */
function assignTwo(pharmacy: Pharmacy): void {
    addSampleTechnicians(pharmacy);
    pharmacy.changeBoard((board) => assignTechnician(board, { kind: 'zone', slotIndex: 0, zone: 'outWindow' }, 1));
    pharmacy.changeBoard((board) => assignTechnician(board, { kind: 'zone', slotIndex: 0, zone: 'fill1' }, 2));
}

function listColumns(): (string | null)[] {
    return screen.getAllByRole('columnheader').map((heading) => heading.textContent);
}

describe('MobileBoard', () => {
    afterEach(() => vi.restoreAllMocks());

    it('assigns several technicians to a station in one go, and takes one off, in a sheet', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp({ prepare: addSampleTechnicians });

        await user.click(screen.getByRole('button', { name: OUT_WINDOW_FIRST_SLOT }));
        const sheet = await screen.findByRole('dialog', { name: 'Assign to Out Window, time slot 1' });
        await user.click(within(sheet).getByRole('checkbox', { name: 'Jane Doe (JD)' }));
        await user.click(within(sheet).getByRole('checkbox', { name: 'Sam Lee' }));
        expect(pharmacy.getState().board.timeSlots[0].assignments.outWindow).toEqual([1, 2]);

        await user.click(within(sheet).getByRole('checkbox', { name: 'Jane Doe (JD)' }));
        await user.click(within(sheet).getByRole('button', { name: 'Done' }));
        await waitForElementToBeRemoved(sheet);

        expect(pharmacy.getState().board.timeSlots[0].assignments.outWindow).toEqual([2]);
        expect(screen.getByRole('button', { name: 'Out Window, time slot 1: Sam L.' })).toBeInTheDocument();
    });

    it('takes off someone who is no longer on the roster', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp({
            prepare: (preparedPharmacy) => {
                assignTwo(preparedPharmacy);
                preparedPharmacy.deleteTechnician(1);
            },
        });

        await user.click(screen.getByRole('button', { name: 'Out Window, time slot 1: (removed)' }));
        await user.click(await screen.findByRole('checkbox', { name: '(removed)' }));

        expect(pharmacy.getState().board.timeSlots[0].assignments.outWindow).toEqual([]);
        expect(screen.queryByRole('checkbox', { name: '(removed)' })).not.toBeInTheDocument();
    });

    it("sets a time slot's start and end in a sheet, the end an hour after the start until it is changed", async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();

        await user.click(screen.getByRole('button', { name: 'Set the time of time slot 2' }));
        const sheet = await screen.findByRole('dialog', { name: 'Time slot 2' });
        const starts = within(sheet).getByRole('listbox', { name: 'Start of time slot 2' });
        const ends = within(sheet).getByRole('listbox', { name: 'End of time slot 2' });
        await user.click(within(starts).getByRole('option', { name: '9:00 AM' }));
        expect(pharmacy.getState().board.timeSlots[1]).toMatchObject({ startTime: '09:00', endTime: '10:00' });

        expect(within(ends).getByRole('option', { selected: true })).toHaveTextContent('10:00 AM');
        expect(sheet).toHaveTextContent('9 AM - 10 AM');

        await user.click(within(ends).getByRole('option', { name: '11:30 AM' }));
        await user.click(within(sheet).getByRole('button', { name: 'Done' }));
        await waitForElementToBeRemoved(sheet);

        expect(screen.getByRole('button', { name: 'Time slot 2: 9 AM - 11:30 AM' })).toBeInTheDocument();
    });

    it("keeps a slot's end off when its start is tapped again", async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();
        pharmacy.changeBoard((board) => ({
            ...board,
            timeSlots: board.timeSlots.map((slot) => ({ ...slot, startTime: '09:00', endTime: '' })),
        }));

        await user.click(await screen.findByRole('button', { name: 'Time slot 1: 9 AM - ?' }));
        const starts = await screen.findByRole('listbox', { name: 'Start of time slot 1' });
        await user.click(within(starts).getByRole('option', { name: '9:00 AM' }));

        expect(pharmacy.getState().board.timeSlots[0]).toMatchObject({ startTime: '09:00', endTime: '' });
    });

    it('keeps a time the pharmacy no longer offers in the list, marked with a dot', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();
        pharmacy.changeBoard((board) => ({
            ...board,
            timeSlots: board.timeSlots.map((slot) => ({ ...slot, startTime: '09:10', endTime: '10:00' })),
        }));

        await user.click(await screen.findByRole('button', { name: /^Time slot 1:/ }));
        const starts = await screen.findByRole('listbox', { name: 'Start of time slot 1' });

        expect(within(starts).getByRole('option', { selected: true })).toHaveTextContent('09:10 •');
    });

    it('moves through the times with the arrow keys', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();

        await user.click(screen.getByRole('button', { name: 'Set the time of time slot 1' }));
        const starts = await screen.findByRole('listbox', { name: 'Start of time slot 1' });
        const [, firstTime, secondTime] = within(starts).getAllByRole('option');
        within(starts).getByRole('option', { selected: true }).focus();
        await user.keyboard('{ArrowDown}{ArrowDown}');
        expect(secondTime).toHaveFocus();

        await user.keyboard('{ArrowUp}{Enter}');
        expect(firstTime).toHaveAttribute('aria-selected', 'true');
        expect(pharmacy.getState().board.timeSlots[0].startTime).not.toBe('');
    });

    it('shows the zones picked, still picked after a look at another section', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();
        expect(listColumns()).toHaveLength(9);

        await user.click(screen.getByRole('button', { name: 'Blue' }));
        expect(listColumns()).toEqual(['Time', 'Fill 1', 'Fill 2']);

        await user.click(screen.getByRole('tab', { name: 'Notes' }));
        await user.click(screen.getByRole('tab', { name: 'Zones' }));
        expect(listColumns()).toEqual(['Time', 'Fill 1', 'Fill 2']);

        await user.click(screen.getByRole('button', { name: 'Other' }));
        expect(listColumns()).toEqual(['Time', 'Purple Zone', 'Red Zone', 'Yellow Zone', 'CPW Lead']);

        // With one other zone turned on, the button has its name, and stays picked.
        pharmacy.updateSettings({ hiddenZones: ['purple', 'red', 'cpwLead'] });
        expect(await screen.findByRole('button', { name: 'Yellow', pressed: true })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Other' })).not.toBeInTheDocument();
        expect(listColumns()).toEqual(['Time', 'Yellow Zone']);
        pharmacy.updateSettings({ hiddenZones: ['purple', 'red'] });
        expect(await screen.findByRole('button', { name: 'Other', pressed: true })).toBeInTheDocument();
        expect(listColumns()).toEqual(['Time', 'Yellow Zone', 'CPW Lead']);

        // Once every other zone is turned off, "Other" is gone and all the zones left show.
        pharmacy.updateSettings({ hiddenZones: ['purple', 'red', 'yellow', 'cpwLead'] });
        expect(await screen.findByRole('button', { name: 'All (4)', pressed: true })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Other/ })).not.toBeInTheDocument();
        expect(listColumns()).toEqual(['Time', 'Out Window', 'Drive Thru', 'Fill 1', 'Fill 2']);
    });

    it('shows every zone side by side on a phone on its side, with no buttons to pick some', () => {
        showOnMobile('landscape');
        renderApp({ prepare: assignTwo });

        expect(listColumns()).toEqual([
            'Time',
            'Out Window',
            'Drive Thru',
            'Fill 1',
            'Fill 2',
            'Purple Zone',
            'Red Zone',
            'Yellow Zone',
            'CPW Lead',
        ]);
        expect(screen.queryByRole('group', { name: 'Zones to show' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Fill 1, time slot 1: Sam L.' })).toBeInTheDocument();
    });

    it('has the metrics and the notes in tabs of their own, unless they are turned off', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp({ prepare: addSampleTechnicians });

        await user.click(screen.getByRole('tab', { name: 'Metrics' }));
        await user.type(screen.getByRole('textbox', { name: 'F1 under' }), '5');
        expect(pharmacy.getState().board.phlomometer.F1.under).toBe('5');

        await user.click(screen.getByRole('tab', { name: 'Notes' }));
        await user.click(screen.getByRole('button', { name: 'Assign a team member to PCP' }));
        await user.click(await screen.findByRole('checkbox', { name: 'All' }));
        expect(pharmacy.getState().board.notes[2]).toMatchObject({ what: 'PCP', isForEveryone: true });
        await user.click(screen.getByRole('checkbox', { name: 'Sam Lee' }));
        expect(pharmacy.getState().board.notes[2]).toMatchObject({ technicianIds: [2], isForEveryone: false });
        await user.click(screen.getByRole('button', { name: 'Done' }));

        // Turned off while it is open, the section makes way for the zones.
        pharmacy.updateSettings({ hasNotes: false, hasPhlomometer: false, hasIc3Calls: false });
        expect(await screen.findByRole('table', { name: 'Zone assignments by time slot' })).toBeInTheDocument();
        expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    });

    it('keeps a note on one line, Enter putting the keyboard away', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();

        await user.click(screen.getByRole('tab', { name: 'Notes' }));
        const what = screen.getByRole('textbox', { name: 'What, note 11' });
        await user.type(what, 'Order supplies{Enter}');
        expect(what).not.toHaveFocus();

        await user.click(what);
        await user.paste('\nfor the week');
        expect(pharmacy.getState().board.notes[10].what).toBe('Order supplies for the week');
    });

    it('has the rest of the toolbar in its menu: the saved boards and the zones among them', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp({
            prepare: (preparedPharmacy) => {
                preparedPharmacy.openBoard('2026-11-10');
                preparedPharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '20'));
                preparedPharmacy.openBoard(TODAY);
            },
        });
        const openMenu = () => user.click(screen.getByRole('button', { name: 'More board actions' }));

        await openMenu();
        await user.click(screen.getByRole('menuitem', { name: 'Zones 4/4…' }));
        await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Red Zone' }));
        expect(pharmacy.getState().settings.hiddenZones).toEqual(['red']);
        await user.keyboard('{Escape}');

        await openMenu();
        await user.click(screen.getByRole('menuitem', { name: 'Saved boards…' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Tue, Nov 10, 2026' }));
        expect(pharmacy.getState().boardDate).toBe('2026-11-10');
    });

    it.each(['portrait', 'landscape'] as const)(
        'says a copied board can be undone, without the keys a phone does not have (%s)',
        async (mobileLayout) => {
            showOnMobile(mobileLayout);
            const { user } = renderApp({
                prepare: (preparedPharmacy) => {
                    preparedPharmacy.openBoard('2026-11-10');
                    preparedPharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '20'));
                    preparedPharmacy.openBoard(TODAY);
                    preparedPharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '30'));
                },
            });

            await user.click(screen.getByRole('button', { name: 'More board actions' }));
            await user.click(screen.getByRole('menuitem', { name: 'Copy from…' }));
            const dialog = await screen.findByRole('dialog', { name: 'Copy from another board' });
            expect(within(dialog).getByRole('alert')).toHaveTextContent(/You can undo this\.$/);
        }
    );

    it('opens the day tapped on the calendar, which a tap anywhere on the date brings up', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp();

        // The label is not on the screen, but the field is still named by it.
        const field = screen.getByRole('group', { name: 'Board date' });
        expect(within(field.parentElement!).getByText('Board date', { selector: 'label' })).not.toBeVisible();
        await user.click(within(field).getByRole('spinbutton', { name: 'Day' }));
        const calendar = await screen.findByRole('dialog');
        await user.click(within(calendar).getByRole('gridcell', { name: '10' }));

        expect(pharmacy.getState().boardDate).toBe('2026-11-10');
        await waitForElementToBeRemoved(calendar);
    });

    it('goes between the tabs from the bar at the bottom', async () => {
        showOnMobile('portrait');
        const { user } = renderApp({ prepare: addSampleTechnicians });
        const tabs = within(screen.getByRole('navigation', { name: 'Zone Assignment' }));

        await user.click(tabs.getByRole('button', { name: 'Team Members' }));
        expect(screen.getByRole('table', { name: 'Pharmacy roster' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit Jane Doe' })).toBeInTheDocument();
    });

    it.each(['portrait', 'landscape'] as const)(
        'has Export on the board, Backup in the Settings and no Print (%s)',
        async (mobileLayout) => {
            showOnMobile(mobileLayout);
            const { user } = renderApp();
            const role = mobileLayout === 'portrait' ? 'button' : 'tab';
            const listActions = () =>
                ['Print', 'Export', 'Backup'].filter((name) => screen.queryByRole('button', { name }) !== null);
            expect(listActions()).toEqual(['Export']);

            await user.click(screen.getByRole(role, { name: 'Team Members' }));
            expect(listActions()).toEqual([]);

            await user.click(screen.getByRole(role, { name: 'Settings' }));
            expect(listActions()).toEqual(['Backup']);
        }
    );

    it.each(['portrait', 'landscape'] as const)('has the footer in the Settings alone (%s)', async (mobileLayout) => {
        showOnMobile(mobileLayout);
        const { user } = renderApp();
        const role = mobileLayout === 'portrait' ? 'button' : 'tab';
        expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();

        await user.click(screen.getByRole(role, { name: 'Team Members' }));
        expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();

        await user.click(screen.getByRole(role, { name: 'Settings' }));
        expect(screen.getByRole('contentinfo')).toHaveTextContent('All data is stored locally in this browser');
    });

    it('says when nothing is saved, and only then', () => {
        showOnMobile('portrait');
        renderApp({ storage: null });

        expect(screen.getByRole('status')).toHaveTextContent('Not saved: storage is blocked');
    });

    it('says where the Backup button is when the browser refuses a change', async () => {
        showOnMobile('portrait');
        const storage = createMemoryStorage();
        const { user } = renderApp({ storage });
        vi.spyOn(storage, 'setItem').mockImplementation(() => {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        });

        await user.click(screen.getByRole('button', { name: 'Add time slot' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Open Settings and save a backup now');
    });
});
