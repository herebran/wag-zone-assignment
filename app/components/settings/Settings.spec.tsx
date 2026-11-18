import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { assignTechnician, setSlotTime } from '@/lib/board';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import { listOfferedTimes } from '@/lib/times';
import { addSampleTechnicians, renderApp, type RenderedApp } from '@/testing/renderApp';

async function openSettings(options?: Parameters<typeof renderApp>[0]): Promise<RenderedApp> {
    const app = renderApp(options);
    await app.user.click(screen.getByRole('tab', { name: 'Settings' }));

    return app;
}

describe('Settings', () => {
    it("writes the names in the board's cells in the style chosen", async () => {
        const { pharmacy, user } = await openSettings({
            prepare: (preparedPharmacy) => {
                addSampleTechnicians(preparedPharmacy);
                preparedPharmacy.changeBoard((board) =>
                    assignTechnician(board, { kind: 'zone', slotIndex: 0, zone: 'outWindow' }, 3)
                );
            },
        });
        const names = screen.getByRole('group', { name: 'Names on the board' });
        expect(within(names).getByRole('button', { name: 'Abbreviations' })).toHaveAttribute('aria-pressed', 'true');

        await user.click(within(names).getByRole('button', { name: 'Last, First' }));
        expect(screen.getByText('Cells show "Last, First".')).toBeInTheDocument();
        expect(pharmacy.getState().settings.nameStyle).toBe('lastFirst');

        // Clicking the style that is already on leaves it on.
        await user.click(within(names).getByRole('button', { name: 'Last, First' }));
        expect(pharmacy.getState().settings.nameStyle).toBe('lastFirst');

        await user.click(screen.getByRole('tab', { name: 'Zone Board' }));
        expect(screen.getByRole('button', { name: 'Garcia-Lopez, Maria' })).toBeInTheDocument();
    });

    it('sorts the roster and the list to assign from by the name chosen', async () => {
        const { user } = await openSettings({ prepare: addSampleTechnicians });

        await user.click(
            within(screen.getByRole('group', { name: 'Roster order' })).getByRole('button', { name: 'Last name' })
        );
        await user.click(screen.getByRole('tab', { name: 'Zone Board' }));
        await user.click(screen.getByRole('button', { name: 'Assign a technician to Fill 1, time slot 1' }));

        const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
        expect(names).toEqual(['Doe, Jane (JD)', 'Garcia-Lopez, Maria (MGL)', 'Lee, Sam']);
    });

    it("offers the board the times of the pharmacy's hours, on its clock and its step", async () => {
        const { pharmacy, user } = await openSettings();
        expect(screen.getByText('57 time options (8:00 AM to 10:00 PM).')).toBeInTheDocument();

        await user.click(screen.getByRole('combobox', { name: 'Pharmacy opens' }));
        await user.click(await screen.findByRole('option', { name: '9:00 AM' }));
        await user.click(screen.getByRole('combobox', { name: 'Pharmacy closes' }));
        await user.click(await screen.findByRole('option', { name: '12:00 AM (midnight)' }));
        await user.click(screen.getByRole('button', { name: '24-hour (military)' }));
        await user.click(screen.getByRole('button', { name: '1 hour' }));

        expect(pharmacy.getState().settings).toMatchObject({
            openTime: '09:00',
            closeTime: '24:00',
            clockFormat: '24-hour',
            timeStepMinutes: 60,
        });
        expect(screen.getByText('16 time options (09:00 to 24:00).')).toBeInTheDocument();

        await user.click(screen.getByRole('tab', { name: 'Zone Board' }));
        await user.click(screen.getByRole('combobox', { name: 'Start of time slot 1' }));
        const times = (await screen.findAllByRole('option')).map((option) => option.textContent);
        expect(times.slice(0, 3)).toEqual(['No time', '09:00', '10:00']);
        expect(times.at(-1)).toBe('24:00');
    });

    it('offers a 24-hour pharmacy every time of the day, and greys its hours', async () => {
        const { pharmacy, user } = await openSettings();

        await user.click(screen.getByRole('checkbox', { name: '24-hour pharmacy: every 15 minutes, all day' }));

        expect(pharmacy.getState().settings.isOpenAllDay).toBe(true);
        expect(await screen.findByText('24-hour mode on')).toBeInTheDocument();
        expect(screen.getByText('All day, in 15-minute steps (97 times).')).toBeInTheDocument();
        expect(screen.getByRole('combobox', { name: 'Pharmacy opens' })).toHaveAttribute('aria-disabled', 'true');
    });

    it('takes the sections turned off out of the board, and keeps what a board has in them', async () => {
        const { pharmacy, user } = await openSettings({
            prepare: (preparedPharmacy) => {
                const timeChoices = { times: listOfferedTimes(DEFAULT_SETTINGS), timeStepMinutes: 15 };
                preparedPharmacy.changeBoard((board) => setSlotTime(board, 0, 'startTime', '08:00', timeChoices));
            },
        });

        await user.click(screen.getByRole('switch', { name: /^Phlomometer/ }));
        await user.click(screen.getByRole('switch', { name: /^Other notes and priorities/ }));
        expect(pharmacy.getState().settings).toMatchObject({
            hasPhlomometer: false,
            hasIc3Calls: true,
            hasNotes: false,
        });

        await user.click(screen.getByRole('tab', { name: 'Zone Board' }));
        expect(screen.queryByRole('table', { name: 'Phlomometer thresholds' })).not.toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Other notes and priorities' })).not.toBeInTheDocument();
        expect(screen.getByRole('table', { name: 'Call for IC3' })).toBeInTheDocument();
        expect(pharmacy.getState().board.notes).toHaveLength(11);
    });

    it("takes the pharmacy's lunch and its delivery for the boards a schedule generates", async () => {
        const { pharmacy, user } = await openSettings();
        const findValue = (name: string) => screen.getByRole('combobox', { name }).textContent;
        const choose = async (name: string, time: string) => {
            await user.click(screen.getByRole('combobox', { name }));
            await user.click(await screen.findByRole('option', { name: time }));
        };

        expect(['Closed for lunch', 'Reopens', 'Shift in charge starts at', 'Due time'].map(findValue)).toEqual([
            '1:30 PM',
            '2:00 PM',
            '12:00 PM',
            '4:00 PM',
        ]);

        // A new start keeps lunch as long as it was, and the end is picked from the times after it.
        await choose('Closed for lunch', '12:00 PM');
        expect(findValue('Reopens')).toBe('12:30 PM');
        await user.click(screen.getByRole('combobox', { name: 'Reopens' }));
        const lunchEnds = (await screen.findAllByRole('option')).map((option) => option.textContent);
        expect(lunchEnds.slice(0, 2)).toEqual(['12:15 PM', '12:30 PM']);
        expect(lunchEnds.at(-1)).toBe('12:00 AM (midnight)');
        await user.click(screen.getByRole('option', { name: '1:00 PM' }));

        // The delivery's times are whole hours. Another shift in charge leaves its due time where it was, unless
        // that shift starts after it.
        await user.click(screen.getByRole('combobox', { name: 'Shift in charge starts at' }));
        expect(await screen.findAllByRole('option')).toHaveLength(24);
        await user.click(screen.getByRole('option', { name: '5:00 PM' }));
        expect(findValue('Due time')).toBe('9:00 PM');
        await choose('Shift in charge starts at', '10:00 AM');
        expect(findValue('Due time')).toBe('9:00 PM');
        await choose('Due time', '1:00 PM');

        expect(pharmacy.getState().settings.autogeneration).toMatchObject({
            hasLunch: true,
            lunchStartTime: '12:00',
            lunchEndTime: '13:00',
            hasDelivery: true,
            deliveryStartTime: '10:00',
            deliveryEndTime: '13:00',
        });

        // A pharmacy with no lunch, or with nobody in charge of a delivery, turns them off, and their times grey out.
        await user.click(screen.getByRole('switch', { name: /^Lunch closure/ }));
        await user.click(screen.getByRole('switch', { name: /^Delivery/ }));
        expect(pharmacy.getState().settings.autogeneration).toMatchObject({ hasLunch: false, hasDelivery: false });
        expect(screen.getByRole('combobox', { name: 'Closed for lunch' })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('combobox', { name: 'Due time' })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('textbox', { name: 'OOS/PFL' })).toBeDisabled();
        expect(screen.getByRole('textbox', { name: 'MQ' })).toBeEnabled();
    });

    it('fills each task in with the time it is due, and takes the wording the pharmacy gives it', async () => {
        const { pharmacy, user } = await openSettings();
        const tasks = screen.getByRole('group', { name: 'Task due times' });
        const findField = (name: string) => within(tasks).getByRole<HTMLInputElement>('textbox', { name });
        const listValues = (names: readonly string[]) => names.map((name) => findField(name).value);
        const findTasks = () => pharmacy.getState().settings.autogeneration.tasks;
        const choose = async (name: string, time: string) => {
            await user.click(screen.getByRole('combobox', { name }));
            await user.click(await screen.findByRole('option', { name: time }));
        };
        const restore = screen.getByRole('button', { name: 'Restore defaults' });

        // In the order of the sheet. The delivery's tasks have its due time, and PCP, TPR and Deletes the hour
        // before the pharmacy closes, which is at 10:00.
        const fields = within(tasks).getAllByRole<HTMLInputElement>('textbox');
        expect(fields.map((field) => `${field.labels?.[0].textContent}: ${field.value}`)).toEqual([
            'Exception counts: 4 PM',
            'WCB/CMD: Morning',
            'PCP: 9 PM',
            'OOS/PFL: 4 PM',
            'TPR: 9 PM',
            'Deletes: 9 PM',
            'MQ: Opening',
            'MSC: Opening',
        ]);
        expect(findField('MQ')).toHaveAccessibleDescription('Assigned to all openers');
        expect(restore).toBeDisabled();

        // Those times follow the settings they come from, and that is no wording of the pharmacy's own.
        await choose('Pharmacy closes', '9:00 PM');
        await choose('Due time', '3:00 PM');
        expect(listValues(['PCP', 'TPR', 'Deletes', 'Exception counts', 'OOS/PFL'])).toEqual([
            '8 PM',
            '8 PM',
            '8 PM',
            '3 PM',
            '3 PM',
        ]);
        expect(findTasks()).toEqual(DEFAULT_SETTINGS.autogeneration.tasks);

        // The pharmacy's own wording stays as typed, and an emptied field writes nothing.
        await user.clear(findField('MQ'));
        await user.type(findField('MQ'), 'By 10 AM');
        await user.clear(findField('PCP'));
        await user.type(findField('PCP'), 'All day');
        await user.clear(findField('TPR'));
        await user.clear(findField('MSC'));
        expect(findTasks()).toEqual({
            ...DEFAULT_SETTINGS.autogeneration.tasks,
            MQ: { isAutomatic: false, when: 'By 10 AM' },
            PCP: { isAutomatic: false, when: 'All day' },
            TPR: { isAutomatic: false, when: '' },
            MSC: { isAutomatic: false, when: '' },
        });

        // An emptied field shows what it had as a placeholder. Only the fields left alone follow a new closing time.
        await choose('Pharmacy closes', '8:00 PM');
        expect(listValues(['PCP', 'TPR', 'Deletes', 'MSC'])).toEqual(['All day', '', '7 PM', '']);
        expect(['TPR', 'MSC'].map((name) => findField(name).placeholder)).toEqual(['7 PM', 'Opening']);

        // Typing the time back in has the field follow it again.
        await user.type(findField('TPR'), '7 PM');
        expect(findTasks().TPR).toEqual({ isAutomatic: true, when: '' });
        await choose('Pharmacy closes', '9:00 PM');
        expect(findField('TPR')).toHaveValue('8 PM');

        await user.click(restore);
        expect(await screen.findByText('Defaults restored')).toBeInTheDocument();
        expect(pharmacy.getState().settings.autogeneration).toEqual(DEFAULT_SETTINGS.autogeneration);
        expect(listValues(['MQ', 'MSC', 'PCP', 'Exception counts'])).toEqual(['Opening', 'Opening', '8 PM', '4 PM']);
        expect(restore).toBeDisabled();
    });

    it("writes the original board's times short until told to write them whole", async () => {
        const { pharmacy, user } = await openSettings();
        const shortTimes = screen.getByRole('switch', { name: /^Short times/ });
        expect(shortTimes).toBeChecked();

        await user.click(shortTimes);
        expect(pharmacy.getState().settings.hasShortPdfTimes).toBe(false);

        await user.click(shortTimes);
        expect(pharmacy.getState().settings.hasShortPdfTimes).toBe(true);
    });
});
