import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlankBoard, setIc3Amount } from '@/lib/board';
import { readPdfPages } from '@/lib/schedulePdf';
import { showOnMobile } from '@/testing/mobileScreen';
import { addSampleTechnicians, renderApp, TODAY } from '@/testing/renderApp';
import { addTechnician, IPHONE_PAPER, layOutSchedule, SAMPLE_CASHIER, SAMPLE_GROUPS } from '@/testing/sampleSchedule';

// pdf.js reads a PDF in a worker, which the tests' page has none of. The tests give the pages it would have read.
vi.mock('@/lib/schedulePdf', () => ({ readPdfPages: vi.fn() }));

const SATURDAY = '2026-11-14';

/**
 * Opens the dialog and chooses a file. The schedule read from it is the sample week, which starts on the tests' day,
 * unless the test has set up another reading.
 */
async function chooseSchedule(user: UserEvent): Promise<HTMLElement> {
    await user.click(screen.getByRole('button', { name: 'Generate from schedule…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Generate boards from an ESS schedule' });
    const file = new File(['%PDF-1.4'], 'weekly-schedule.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Schedule file (PDF)'), file);

    return dialog;
}

function getDay(dialog: HTMLElement, name: RegExp): HTMLElement {
    return within(dialog).getByRole('checkbox', { name });
}

describe('ScheduleDialog', () => {
    beforeEach(() => {
        vi.mocked(readPdfPages).mockReset().mockResolvedValue(layOutSchedule());
    });
    afterEach(() => vi.restoreAllMocks());

    it('says which file it takes and where its settings are, before one is chosen', async () => {
        const { user } = renderApp();
        await user.click(screen.getByRole('button', { name: 'Generate from schedule…' }));
        const dialog = await screen.findByRole('dialog', { name: 'Generate boards from an ESS schedule' });

        expect(dialog).toHaveTextContent('Select an Employee Self Service weekly schedule ("Summary" PDF).');

        // The shifts are what the boards are worked out from, not something the boards get.
        expect(dialog).toHaveTextContent(
            'Its shift times are used to automatically fill in time slots, stations, and tasks.'
        );
        expect(within(dialog).getByText('Settings > Board generation')).toBeInTheDocument();
        expect(within(dialog).getByRole('button', { name: 'Select PDF…' })).toBeEnabled();
    });

    it('reads a schedule and says what is in it: its days, who is new, and who is found by last name', async () => {
        const { pharmacy, user } = renderApp({ prepare: addSampleTechnicians });
        const dialog = await chooseSchedule(user);
        const days = await within(dialog).findByRole('list', { name: 'Days of the schedule' });

        expect(dialog).toHaveTextContent('The schedule runs from Thu, Nov 12, 2026 to Wed, Nov 18, 2026.');
        expect(within(days).getAllByRole('checkbox')).toHaveLength(7);
        expect(getDay(dialog, /Thu, Nov 12, 2026/)).toBeChecked();
        expect(within(days).getByText('9 AM - 9 PM, 6 technicians')).toBeInTheDocument();
        expect(within(days).getByText('9 AM - 9 PM, 4 technicians, 1 at another pharmacy')).toBeInTheDocument();
        expect(within(days).getByText('10 AM - 6 PM, 3 technicians')).toBeInTheDocument();
        expect(within(days).getByText('9 AM - 1 PM, 1 technician')).toBeInTheDocument();

        // Nobody is scheduled on the Tuesday, so there is no board to generate for it.
        expect(getDay(dialog, /Tue, Nov 17, 2026/)).toBeDisabled();
        expect(getDay(dialog, /Tue, Nov 17, 2026/)).not.toBeChecked();
        expect(within(days).getByText('No technicians scheduled')).toBeInTheDocument();

        // Jane Doe and Maria Garcia-Lopez are on the roster. Sam Lee is the schedule's Samuel.
        const [added, found] = within(dialog).getAllByRole('alert');
        expect(added).toHaveTextContent(
            "Will be added to the roster: Alejandro Hernandez, Ana De La Cruz, and Pat O'Neil."
        );
        expect(found).toHaveTextContent('Found on the roster by last name: Samuel Lee as Sam Lee.');
        expect(within(dialog).getByRole('button', { name: 'Generate 6 boards' })).toBeEnabled();
        expect(pharmacy.getState().technicians).toHaveLength(3);
    });

    it("generates the chosen days' boards with who is new on the roster, and shows the open day's", async () => {
        const { pharmacy, user } = renderApp({ prepare: addSampleTechnicians });
        const dialog = await chooseSchedule(user);
        await user.click(await within(dialog).findByRole('button', { name: 'Generate 6 boards' }));
        expect(dialog).not.toBeInTheDocument();

        expect(screen.getByText('6 boards generated. 3 technicians added to the roster.')).toBeInTheDocument();
        expect(pharmacy.getState().technicians).toHaveLength(6);
        expect(pharmacy.getState().savedBoardDates).toEqual([
            '2026-11-18',
            '2026-11-16',
            '2026-11-15',
            SATURDAY,
            '2026-11-13',
            TODAY,
        ]);

        // Today's board, which was open: Jane Doe (JD) and Sam Lee open it.
        expect(pharmacy.getState().boardDate).toBe(TODAY);
        expect(screen.getByRole('combobox', { name: 'Start of time slot 1' })).toHaveTextContent('9:00 AM');
        expect(screen.getByRole('combobox', { name: 'End of time slot 7' })).toHaveTextContent('9:00 PM');
        expect(screen.getByRole('textbox', { name: 'When, MQ' })).toHaveValue('Opening');
        expect(screen.getAllByRole('button', { name: 'JD' }).length).toBeGreaterThan(1);

        // Ana De La Cruz is new on the roster, and came with her initials as her abbreviation.
        expect(screen.getAllByRole('button', { name: 'AD' }).length).toBeGreaterThan(1);

        await user.click(screen.getByRole('button', { name: 'Undo' }));
        expect(pharmacy.getState().board).toEqual(createBlankBoard());
    });

    it('leaves a day that has a board unticked, and says what ticking it replaces', async () => {
        const { pharmacy, user } = renderApp({
            prepare: (preparedPharmacy) => {
                preparedPharmacy.openBoard(SATURDAY);
                preparedPharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '20'));
                preparedPharmacy.openBoard(TODAY);
            },
        });
        const dialog = await chooseSchedule(user);
        const saturday = await within(dialog).findByRole('checkbox', { name: /Sat, Nov 14, 2026/ });

        expect(saturday).not.toBeChecked();
        expect(within(dialog).getByText('Has a board')).toBeInTheDocument();
        expect(within(dialog).getByRole('button', { name: 'Generate 5 boards' })).toBeInTheDocument();
        expect(dialog).not.toHaveTextContent('already has a board');

        await user.click(saturday);
        expect(saturday).toBeChecked();
        expect(dialog).toHaveTextContent(
            'One of these days already has a board: its time slots, stations, and tasks are replaced, and the rest is kept.'
        );
        await user.click(within(dialog).getByRole('button', { name: 'Generate 6 boards' }));
        expect(dialog).not.toBeInTheDocument();

        // The Saturday's board keeps what the schedule has no say on.
        pharmacy.openBoard(SATURDAY);
        expect(pharmacy.getState().board.ic3Calls.F1.amount).toBe('20');
        expect(pharmacy.getState().board.timeSlots[0]).toMatchObject({ startTime: '09:00', endTime: '11:00' });
    });

    it('keeps two buttons at the bottom on an upright phone, and says Undo where a computer has Ctrl+Z', async () => {
        showOnMobile('portrait');
        const { pharmacy, user } = renderApp({
            prepare: (preparedPharmacy) => preparedPharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '20')),
        });
        await user.click(screen.getByRole('button', { name: 'More board actions' }));
        await user.click(screen.getByRole('menuitem', { name: 'Generate from schedule…' }));
        const file = new File(['%PDF-1.4'], 'weekly-schedule.pdf', { type: 'application/pdf' });
        await user.upload(screen.getByLabelText('Schedule file (PDF)'), file);
        const dialog = await screen.findByRole('dialog', { name: 'Generate boards from an ESS schedule' });
        await user.click(await within(dialog).findByRole('button', { name: 'Select all' }));

        const buttons = within(dialog)
            .getAllByRole('button')
            .filter((button) => button.tagName === 'BUTTON');
        expect(buttons.map((button) => button.textContent)).toEqual([
            'Select another PDF…',
            'Clear all',
            'Cancel',
            'Generate 6 boards',
        ]);
        expect(dialog).toHaveTextContent('Only the open board can be brought back, with Undo.');

        await user.click(within(dialog).getByRole('button', { name: 'Generate 6 boards' }));
        expect(pharmacy.getState().savedBoardDates).toHaveLength(6);
    });

    it('generates only the days that stay ticked, and opens the first of them when the open day is not one', async () => {
        const { pharmacy, user } = renderApp({
            prepare: (preparedPharmacy) => preparedPharmacy.openBoard('2026-11-10'),
        });
        const dialog = await chooseSchedule(user);
        for (const name of [/Thu, Nov 12/, /Fri, Nov 13/, /Mon, Nov 16/, /Wed, Nov 18/]) {
            await user.click(await within(dialog).findByRole('checkbox', { name }));
        }
        await user.click(within(dialog).getByRole('button', { name: 'Generate 2 boards' }));
        expect(dialog).not.toBeInTheDocument();

        expect(pharmacy.getState().savedBoardDates).toEqual(['2026-11-15', SATURDAY]);
        expect(pharmacy.getState().boardDate).toBe(SATURDAY);
        expect(within(screen.getByRole('main')).getByText('Date: Sat, Nov 14, 2026')).toBeInTheDocument();

        // Only those in on the two days were added: not Jane Doe's colleagues of the weekdays.
        expect(pharmacy.getState().technicians.map((technician) => technician.firstName)).toEqual([
            'Alejandro',
            'Ana',
            'Jane',
            'Maria',
            'Samuel',
        ]);
    });

    it('has nothing to generate while no day is ticked', async () => {
        const { user } = renderApp();
        const dialog = await chooseSchedule(user);
        for (const name of [/Thu, Nov 12/, /Fri, Nov 13/, /Sat, Nov 14/, /Sun, Nov 15/, /Mon, Nov 16/, /Wed, Nov 18/]) {
            await user.click(await within(dialog).findByRole('checkbox', { name }));
        }

        expect(within(dialog).getByRole('button', { name: 'Generate boards' })).toBeDisabled();
        expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('clears every day at once, and selects them all again, those with a board too', async () => {
        const { user } = renderApp({
            prepare: (preparedPharmacy) => {
                preparedPharmacy.openBoard(SATURDAY);
                preparedPharmacy.changeBoard((board) => setIc3Amount(board, 'F1', '20'));
                preparedPharmacy.openBoard(TODAY);
            },
        });
        const dialog = await chooseSchedule(user);
        await within(dialog).findByRole('checkbox', { name: /Thu, Nov 12/ });

        // The Saturday has a board, so not every day starts ticked.
        await user.click(within(dialog).getByRole('button', { name: 'Select all' }));
        expect(getDay(dialog, /Sat, Nov 14/)).toBeChecked();
        expect(getDay(dialog, /Tue, Nov 17/)).not.toBeChecked();
        expect(within(dialog).getByRole('button', { name: 'Generate 6 boards' })).toBeEnabled();
        expect(dialog).toHaveTextContent('One of these days already has a board');

        await user.click(within(dialog).getByRole('button', { name: 'Clear all' }));
        expect(within(dialog).queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
        expect(within(dialog).getByRole('button', { name: 'Generate boards' })).toBeDisabled();
        expect(within(dialog).getByRole('button', { name: 'Select all' })).toBeInTheDocument();
    });

    it("keeps each day within the pharmacy's opening hours, and says who works another job", async () => {
        vi.mocked(readPdfPages).mockResolvedValue(layOutSchedule(addTechnician(SAMPLE_CASHIER)));
        const { user } = renderApp({
            prepare: (pharmacy) => pharmacy.updateSettings({ openTime: '10:00', closeTime: '20:00' }),
        });
        const dialog = await chooseSchedule(user);
        const days = await within(dialog).findByRole('list', { name: 'Days of the schedule' });

        // Riley Park is a cashier on the Thursday and the pharmacy's cashier on the Monday.
        expect(within(days).getByText('10 AM - 8 PM, 6 technicians, 1 on another job')).toBeInTheDocument();
        expect(within(days).getByText('10 AM - 8 PM, 5 technicians')).toBeInTheDocument();
        expect(within(days).getByText('10 AM - 1 PM, 1 technician')).toBeInTheDocument();
    });

    it('warns of a technician whose shifts do not add up to their hours on the schedule', async () => {
        const groups = SAMPLE_GROUPS.map((group) => ({
            ...group,
            people: group.people.map((person) =>
                person.name === 'DOE, JANE' ? { ...person, hours: '40:00' } : person
            ),
        }));
        vi.mocked(readPdfPages).mockResolvedValue(layOutSchedule(groups));
        const { user } = renderApp({ prepare: addSampleTechnicians });
        const dialog = await chooseSchedule(user);

        expect(await within(dialog).findByText(/The shifts read for Jane Doe do not add up/)).toBeInTheDocument();
    });

    it('warns of a PDF that ends partway through the technicians', async () => {
        const pages = layOutSchedule(SAMPLE_GROUPS, undefined, IPHONE_PAPER);
        vi.mocked(readPdfPages).mockResolvedValue(pages.slice(0, 2));
        const { user } = renderApp({ prepare: addSampleTechnicians });
        const dialog = await chooseSchedule(user);

        expect(await within(dialog).findByText(/ends partway through the technicians/)).toBeInTheDocument();
    });

    it('says why a file cannot be read, and reads another', async () => {
        vi.mocked(readPdfPages).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Invalid PDF structure.'));
        const { pharmacy, user } = renderApp();
        const stateBefore = pharmacy.getState();
        const dialog = await chooseSchedule(user);
        const file = new File(['not a PDF'], 'notes.pdf', { type: 'application/pdf' });

        expect(await within(dialog).findByRole('alert')).toHaveTextContent(
            'That PDF is not a weekly schedule from Employee Self Service'
        );

        await user.upload(screen.getByLabelText('Schedule file (PDF)'), file);
        expect(await within(dialog).findByText(/That file could not be read\./)).toBeInTheDocument();
        expect(pharmacy.getState()).toBe(stateBefore);

        await user.upload(screen.getByLabelText('Schedule file (PDF)'), file);
        expect(await within(dialog).findByRole('list', { name: 'Days of the schedule' })).toBeInTheDocument();
        expect(within(dialog).queryByText(/could not be read/)).not.toBeInTheDocument();
    });

    it('changes nothing when it is cancelled', async () => {
        const { pharmacy, user } = renderApp({ prepare: addSampleTechnicians });
        const stateBefore = pharmacy.getState();
        const dialog = await chooseSchedule(user);
        await within(dialog).findByRole('list', { name: 'Days of the schedule' });
        await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(dialog).not.toBeInTheDocument();

        expect(pharmacy.getState()).toBe(stateBefore);
    });
});
