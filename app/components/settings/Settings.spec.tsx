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
        await user.click(screen.getByRole('button', { name: 'Assign a team member to Fill 1, time slot 1' }));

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

        expect(['Closes at', 'Reopens at', 'Delivery tech shift start', 'Delivery due time'].map(findValue)).toEqual([
            '1:30 PM',
            '2:00 PM',
            '12:00 PM',
            '4:00 PM',
        ]);

        // A new start keeps lunch as long as it was, and the end is picked from the times after it.
        await choose('Closes at', '12:00 PM');
        expect(findValue('Reopens at')).toBe('12:30 PM');
        await user.click(screen.getByRole('combobox', { name: 'Reopens at' }));
        const lunchEnds = (await screen.findAllByRole('option')).map((option) => option.textContent);
        expect(lunchEnds.slice(0, 2)).toEqual(['12:15 PM', '12:30 PM']);
        expect(lunchEnds.at(-1)).toBe('12:00 AM (midnight)');
        await user.click(screen.getByRole('option', { name: '1:00 PM' }));

        // The delivery's times are whole hours. Another shift in charge leaves its due time where it was, unless
        // that shift starts after it.
        await user.click(screen.getByRole('combobox', { name: 'Delivery tech shift start' }));
        expect(await screen.findAllByRole('option')).toHaveLength(24);
        await user.click(screen.getByRole('option', { name: '5:00 PM' }));
        expect(findValue('Delivery due time')).toBe('9:00 PM');
        await choose('Delivery tech shift start', '10:00 AM');
        expect(findValue('Delivery due time')).toBe('9:00 PM');
        await choose('Delivery due time', '1:00 PM');

        // Only those who start at the delivery's shift start have it, unless earlier shifts are let in too.
        const earlierShifts = screen.getByRole('checkbox', { name: /^Include earlier shifts/ });
        expect(earlierShifts).not.toBeChecked();
        expect(screen.getByText('Only technicians starting at 10:00 AM are eligible.')).toBeInTheDocument();
        await user.click(earlierShifts);
        expect(
            screen.getByText('Technicians starting at or before 10:00 AM (and staying through 1:00 PM) rotate.')
        ).toBeInTheDocument();

        expect(pharmacy.getState().settings.autogeneration).toMatchObject({
            hasLunch: true,
            lunchStartTime: '12:00',
            lunchEndTime: '13:00',
            hasDelivery: true,
            deliveryStartTime: '10:00',
            deliveryEndTime: '13:00',
            canEarlierShiftsTakeDelivery: true,
        });

        // A pharmacy with no lunch, or with nobody in charge of a delivery, turns them off, and their times grey out.
        await user.click(screen.getByRole('switch', { name: /^Lunch closure/ }));
        await user.click(screen.getByRole('switch', { name: /^Delivery/ }));
        expect(pharmacy.getState().settings.autogeneration).toMatchObject({ hasLunch: false, hasDelivery: false });
        expect(screen.getByRole('combobox', { name: 'Closes at' })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('combobox', { name: 'Delivery due time' })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('checkbox', { name: /^Include earlier shifts/ })).toBeDisabled();
        expect(screen.getByRole('combobox', { name: 'OOS/PFL due time' })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('combobox', { name: 'OOS/PFL assigned to' })).not.toHaveAttribute('aria-disabled');
        expect(screen.getByRole('combobox', { name: 'MQ due time' })).not.toHaveAttribute('aria-disabled');
    });

    it("takes when each task is due and who it goes to from lists, or the when as a text of the pharmacy's own", async () => {
        const { pharmacy, user } = await openSettings();
        const tasks = screen.getByRole('table', { name: 'Task due times & assignments' });
        const findDue = (name: string) => within(tasks).getByRole('combobox', { name: `${name} due time` });
        const findAssignee = (name: string) => within(tasks).getByRole('combobox', { name: `${name} assigned to` });
        const findText = (name: string) =>
            within(tasks).getByRole<HTMLInputElement>('textbox', { name: `${name} display label` });
        const findAutogeneration = () => pharmacy.getState().settings.autogeneration;
        const listChoices = async () => (await screen.findAllByRole('option')).map((option) => option.textContent);
        const choose = async (combobox: HTMLElement, choice: string) => {
            await user.click(combobox);
            await user.click(await screen.findByRole('option', { name: choice }));
        };
        const restore = screen.getByRole('button', { name: 'Reset to defaults' });

        // In the order of the sheet. A task that has a text of its own has it beside the list.
        const names = ['Exception counts', 'WCB/CMD', 'PCP', 'OOS/PFL', 'TPR', 'Deletes', 'MQ', 'MSC'];
        const rows = within(tasks).getAllByRole('row').slice(1);
        expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual(names);
        expect(names.map((name) => findDue(name).textContent)).toEqual([
            'Delivery due time',
            'Custom',
            '1 hour before closing',
            'Delivery due time',
            '1 hour before closing',
            '1 hour before closing',
            'Custom',
            'Custom',
        ]);
        expect(within(tasks).getAllByRole('textbox')).toHaveLength(3);
        expect(['WCB/CMD', 'MQ', 'MSC'].map((name) => findText(name).value)).toEqual(['Morning', 'Opening', 'Opening']);
        expect(names.map((name) => findAssignee(name).textContent)).toEqual([
            'Delivery technician',
            '1 morning technician',
            'All technicians on shift',
            'Delivery technician',
            'Split across technicians',
            'Split across technicians',
            'All openers',
            '1 opener',
        ]);
        expect(screen.getByText(/assigns every scheduled technician/)).toBeInTheDocument();
        expect(restore).toBeDisabled();

        // Any task can go to any of them.
        await user.click(findAssignee('PCP'));
        expect(await listChoices()).toEqual([
            'Delivery technician',
            'All openers',
            '1 opener',
            '1 morning technician',
            'Split across technicians',
            '1 technician',
            '2 technicians',
            '3 technicians',
            'All technicians on shift',
        ]);
        await user.click(screen.getByRole('option', { name: 'Split across technicians' }));
        await choose(findAssignee('TPR'), '2 technicians');
        expect(findAutogeneration().assignees).toEqual({
            ...DEFAULT_SETTINGS.autogeneration.assignees,
            PCP: 'shared',
            TPR: 'twoTechnicians',
        });

        // Any task can be due before closing, or as a text says. Only a task of the delivery can be due with it.
        await user.click(findDue('PCP'));
        expect(await listChoices()).toEqual([
            'At closing',
            '30 minutes before closing',
            '1 hour before closing',
            '2 hours before closing',
            '3 hours before closing',
            'Custom',
        ]);
        await user.click(screen.getByRole('option', { name: '2 hours before closing' }));
        await user.click(findDue('OOS/PFL'));
        expect((await listChoices())[0]).toBe('Delivery due time');
        await user.click(screen.getByRole('option', { name: 'At closing' }));

        // A task given to the delivery can be due with it. One given to someone else stays so until changed.
        await choose(findAssignee('Deletes'), 'Delivery technician');
        await user.click(findDue('Deletes'));
        expect((await listChoices())[0]).toBe('Delivery due time');
        await user.click(screen.getByRole('option', { name: '1 hour before closing' }));
        await choose(findAssignee('Exception counts'), '1 opener');
        expect(findDue('Exception counts')).toHaveTextContent('Delivery due time');

        // The pharmacy's own text is typed beside the list. A task that had none starts with an empty one, which
        // writes nothing.
        await choose(findDue('TPR'), 'Custom');
        expect(findText('TPR')).toHaveValue('');

        // An empty text shows an example, with the hour the pharmacy closes.
        expect(findText('TPR')).toHaveAttribute('placeholder', 'e.g., 10 PM or Opening');
        await choose(findDue('Deletes'), 'Custom');
        await user.type(findText('Deletes'), 'All day');
        await user.clear(findText('MSC'));
        await user.type(findText('MSC'), 'By 10 AM');
        await choose(findDue('MQ'), '3 hours before closing');
        expect(within(tasks).queryByRole('textbox', { name: 'MQ display label' })).not.toBeInTheDocument();
        expect(findAutogeneration().tasks).toEqual({
            ...DEFAULT_SETTINGS.autogeneration.tasks,
            PCP: { due: 'closing', minutesBeforeClosing: 120 },
            'OOS/PFL': { due: 'closing', minutesBeforeClosing: 0 },
            TPR: { due: 'text', when: '' },
            Deletes: { due: 'text', when: 'All day' },
            MSC: { due: 'text', when: 'By 10 AM' },
            MQ: { due: 'closing', minutesBeforeClosing: 180 },
        });

        // A task that has a text by default starts with it again, and one of the delivery can be due with it again.
        await choose(findDue('MQ'), 'Custom');
        expect(findText('MQ')).toHaveValue('Opening');
        await choose(findDue('OOS/PFL'), 'Delivery due time');
        expect(findAutogeneration().tasks).toMatchObject({
            MQ: { due: 'text', when: 'Opening' },
            'OOS/PFL': { due: 'delivery' },
        });

        await user.click(restore);
        expect(await screen.findByText('Defaults restored')).toBeInTheDocument();
        expect(findAutogeneration()).toEqual(DEFAULT_SETTINGS.autogeneration);
        expect(findDue('PCP')).toHaveTextContent('1 hour before closing');
        expect(findAssignee('PCP')).toHaveTextContent('All technicians on shift');
        expect(findText('MSC')).toHaveValue('Opening');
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
