import { expect, test, type Page } from '@playwright/test';
import { format } from 'date-fns';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { createSchedulePage } from './weeklySchedule.ts';

/**
 * Opens the app. Each test gets a fresh browser with nothing saved in it.
 */
async function openSite(page: Page): Promise<void> {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Priority Zone Assignment' })).toBeVisible();
}

/**
 * Adds someone to the roster on the Team Members tab, then goes back to the board.
 */
async function addTechnician(page: Page, firstName: string, lastName: string, abbreviation: string): Promise<void> {
    await page.getByRole('tab', { name: 'Team Members' }).click();
    await page.getByRole('textbox', { name: 'First name' }).fill(firstName);
    await page.getByRole('textbox', { name: 'Last name' }).fill(lastName);
    await page.getByRole('textbox', { name: 'Abbreviation (optional)' }).fill(abbreviation);
    await page.getByRole('button', { name: 'Add team member' }).click();
    await expect(page.getByText(`${firstName} ${lastName} added`)).toBeVisible();
    await page.getByRole('tab', { name: 'Zone Board' }).click();
}

/**
 * Counts the pages of a PDF the browser printed. Each page is an object in the file marked "/Type /Page".
 */
function countPages(pdf: Buffer): number {
    return (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
}

/**
 * The scale the sheet was last printed at (1 is full size). usePrintScale saves it on the sheet as a CSS variable.
 */
async function readPrintScale(page: Page): Promise<number> {
    const style = await page.locator('[style*="--print-scale"]').getAttribute('style');
    const [, scale] = /--print-scale:\s*([\d.]+)/.exec(style ?? '') ?? [];

    return Number(scale);
}

test("builds a day's board, which is there again when the page is opened again", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openSite(page);
    await addTechnician(page, 'Jane', 'Doe', 'JD');
    await addTechnician(page, 'Sam', 'Lee', '');

    // A slot starting at 8:00, which ends an hour later by itself, with two people at the Out Window.
    await page.getByRole('combobox', { name: 'Start of time slot 1' }).click();
    await page.getByRole('option', { name: '8:00 AM' }).click();
    await expect(page.getByRole('combobox', { name: 'End of time slot 1' })).toHaveText('9:00 AM');
    for (const name of ['Jane Doe (JD)', 'Sam Lee']) {
        await page.getByRole('button', { name: 'Assign a team member to Out Window, time slot 1' }).click();
        await page.getByRole('menuitem', { name }).click();
    }
    await page.getByRole('textbox', { name: 'F1 under' }).fill('5');
    await page.getByRole('textbox', { name: 'When, TPR' }).fill('by noon');

    // Everything is saved as it happens, so it is all still there after a reload.
    await page.reload();
    const board = page.getByRole('main');
    await expect(board.getByRole('button', { name: 'JD' })).toBeVisible();
    await expect(board.getByRole('button', { name: 'Sam L.' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Start of time slot 1' })).toHaveText('8:00 AM');
    await expect(page.getByRole('textbox', { name: 'F1 under' })).toHaveValue('5');
    await expect(page.getByRole('textbox', { name: 'When, TPR' })).toHaveValue('by noon');
    await expect(page.getByRole('status')).toHaveText('Saved in this browser');

    // The text export uses full names, for pasting into another board.
    await page.getByRole('button', { name: 'Export' }).click();
    const exportedText = page.getByRole('textbox', { name: 'The board as plain text' });
    await expect(exportedText).toHaveValue(/\[ 8:00 AM - 9:00 AM \]\n {2}Green \/ Out Window: Jane Doe, Sam Lee/);
    await expect(exportedText).toHaveValue(/- TPR {2}\(when: by noon\)/);

    expect(pageErrors).toEqual([]);
});

test('has the tabs in a box as wide as the content, with even space above and below', async ({ page }) => {
    await openSite(page);

    for (const name of ['Zone Board', 'Team Members', 'Settings']) {
        await page.getByRole('tab', { name }).click();
        const topBar = await page.getByRole('banner').boundingBox();
        const tabs = await page.locator('.MuiTabs-root').boundingBox();
        const content = await page.getByRole('tabpanel', { name }).boundingBox();

        expect(tabs).toMatchObject({ x: content!.x, y: topBar!.y + topBar!.height + 16, width: content!.width });
        expect(content!.y - (tabs!.y + tabs!.height)).toBe(16);
    }
});

test('keeps the toolbar on one row on a 1024 pixel screen', async ({ page }) => {
    // The second width is what a scrollbar on Windows leaves of it.
    for (const width of [1024, 1007]) {
        await page.setViewportSize({ width, height: 1024 });
        await openSite(page);
        const first = await page.getByRole('button', { name: 'Zones 4/4' }).boundingBox();
        const last = await page.getByRole('button', { name: 'More board actions' }).boundingBox();

        expect(last!.y).toBe(first!.y);
    }
});

test('keeps the rows of the notes low, and as tall with a name as without', async ({ page }) => {
    await openSite(page);
    await addTechnician(page, 'Jane', 'Doe', 'JD');
    await page.getByRole('button', { name: 'Assign a team member to PCP' }).click();
    await page.getByRole('menuitem', { name: 'Jane Doe (JD)' }).click();

    const rows = page.getByRole('table', { name: 'Other notes and priorities' }).getByRole('row');
    const withName = await rows.filter({ hasText: 'PCP' }).boundingBox();
    const withoutName = await rows.filter({ hasText: 'DUR' }).boundingBox();
    expect(withName?.height).toBeCloseTo(withoutName?.height ?? 0, 0);
    expect(withName?.height).toBeLessThan(31);
});

test('opens and runs without a connection, once it has been opened with one', async ({ page, context }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    // The first visit saves a copy of the app in the browser, and the page says when the copy is complete.
    await openSite(page);
    await expect(page.getByText('Zone Assignment is ready to work without a connection.')).toBeVisible();
    await addTechnician(page, 'Jane', 'Doe', 'JD');

    await context.setOffline(true);
    await page.reload();

    // With no network at all, the app still opens with its saved data and keeps saving.
    await expect(page.getByRole('heading', { name: 'Priority Zone Assignment' })).toBeVisible();
    await page.getByRole('button', { name: 'Assign a team member to Fill 1, time slot 2' }).click();
    await page.getByRole('menuitem', { name: 'Jane Doe (JD)' }).click();
    await page.reload();
    await expect(page.getByRole('main').getByRole('button', { name: 'JD' })).toBeVisible();

    expect(pageErrors).toEqual([]);
});

test('writes the board on the original sheet as a PDF, with no connection too', async ({ page, context }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openSite(page);
    await expect(page.getByText('Zone Assignment is ready to work without a connection.')).toBeVisible();
    await addTechnician(page, 'Jane', 'Doe', 'JD');
    await page.getByRole('button', { name: 'Assign a team member to Out Window, time slot 1' }).click();
    await page.getByRole('menuitem', { name: 'Jane Doe (JD)' }).click();

    // The PDF code is not loaded with the page. Offline, it comes from the browser's copy of the app, like the page
    // itself.
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'Export' }).click();
    await page.getByRole('button', { name: 'Original board (PDF)' }).click();

    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download .pdf' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^zone-assignment-\d{4}-\d{2}-\d{2}\.pdf$/);

    // The file is one page, at the sheet's size.
    const pdf = await PDFDocument.load(await readFile(await download.path()));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 540, height: 720 });
    expect(pdf.getTitle()).toMatch(/^Priority Zone Assignment, /);

    expect(pageErrors).toEqual([]);
});

test('generates the boards of a week from a schedule saved as a PDF, with no connection too', async ({
    page,
    context,
}, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    // A made-up schedule for the week that starts today, printed to a PDF the way a browser saves the real one: on a
    // letter page on its side, with the date, the title and the page number the browser adds in the margins.
    const schedulePath = testInfo.outputPath('weekly-schedule.pdf');
    const schedulePage = await context.newPage();
    await schedulePage.setContent(createSchedulePage(new Date()));
    await schedulePage.pdf({
        path: schedulePath,
        format: 'Letter',
        landscape: true,
        displayHeaderFooter: true,
        margin: { top: '0.4in', right: '0.4in', bottom: '0.4in', left: '0.4in' },
    });
    await schedulePage.close();

    await openSite(page);
    await expect(page.getByText('Zone Assignment is ready to work without a connection.')).toBeVisible();

    // What reads a PDF is not loaded with the page. Offline, it comes from the browser's copy of the app, with the
    // worker it runs in.
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.getByLabel('Schedule file (PDF)').setInputFiles(schedulePath);

    // Six technicians are in today. Tomorrow two are, with one more at another pharmacy and one off.
    const dialog = page.getByRole('dialog', { name: 'Generate boards from an ESS schedule' });
    const days = dialog.getByRole('list', { name: 'Days of the schedule' });
    await expect(days.getByRole('checkbox')).toHaveCount(7);
    await expect(days.getByText('9 AM - 9 PM, 6 technicians')).toBeVisible();
    await expect(days.getByText('9 AM - 6 PM, 2 technicians, 1 at another pharmacy')).toBeVisible();
    await expect(days.getByText('No technicians scheduled')).toHaveCount(4);

    // The names are put back together from the lines the narrow column broke them over.
    await expect(dialog.getByRole('alert')).toHaveText(
        "Will be added to the roster: Jane Doe, Samuel Lee, Maria Garcia-Lopez, Alejandro Hernandez, Ana De La Cruz, and Pat O'Neil."
    );

    await dialog.getByRole('button', { name: 'Generate 3 boards' }).click();
    await expect(page.getByText('3 boards generated. 6 technicians added to the roster.')).toBeVisible();

    // Today's board: seven time slots from opening to closing, and the tasks. Ana De La Cruz starts at noon, so she
    // has the delivery. She is new on the roster, and is written by the initials she was added with.
    await expect(page.getByRole('combobox', { name: 'Start of time slot 1' })).toHaveText('9:00 AM');
    await expect(page.getByRole('combobox', { name: 'End of time slot 2' })).toHaveText('12:00 PM');
    await expect(page.getByRole('combobox', { name: 'End of time slot 7' })).toHaveText('9:00 PM');
    await expect(page.getByRole('textbox', { name: 'When, MQ' })).toHaveValue('Opening');
    await expect(page.getByRole('textbox', { name: 'When, OOS/PFL' })).toHaveValue('4 PM');
    await expect(page.getByRole('textbox', { name: 'When, PCP' })).toHaveValue('8 PM');
    const deliveryRow = page.getByRole('row', { name: /OOS\/PFL/ });
    await expect(deliveryRow.getByRole('button', { name: 'AD', exact: true })).toBeVisible();

    // The boards and the roster are saved like any other change.
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Saved boards' })).toHaveText(
        format(new Date(), 'EEE, MMM d, yyyy')
    );
    await expect(page.getByRole('combobox', { name: 'End of time slot 7' })).toHaveText('9:00 PM');
    await page.getByRole('tab', { name: 'Team Members' }).click();
    const roster = page.getByRole('table', { name: 'Pharmacy roster' });
    await expect(roster.getByRole('row')).toHaveCount(7);
    await expect(
        roster
            .getByRole('row', { name: /Ana De La Cruz/ })
            .getByRole('cell')
            .nth(1)
    ).toHaveText('AD');

    expect(pageErrors).toEqual([]);
});

test('prints the board on one letter page, a long day scaled down to fit', async ({ page }) => {
    await openSite(page);
    await addTechnician(page, 'Jane', 'Doe', 'JD');
    await page.getByRole('button', { name: 'Assign a team member to CPW Lead, time slot 1' }).click();
    await page.getByRole('menuitem', { name: 'Jane Doe (JD)' }).click();

    expect(countPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(1);

    // Fourteen time slots are too many for one page at full size, so the sheet shrinks to fit.
    for (let slotNumber = 9; slotNumber <= 14; slotNumber++) {
        await page.getByRole('button', { name: 'Add time slot' }).click();
    }
    await expect(page.getByRole('combobox', { name: 'Start of time slot 14' })).toBeVisible();

    expect(countPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(1);
    expect(await readPrintScale(page)).toBeLessThan(0.9);

    // Back at the sheet's eight slots, it prints at full size again.
    for (let slotNumber = 14; slotNumber > 8; slotNumber--) {
        await page.getByRole('button', { name: 'Remove last' }).click();
    }

    expect(countPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(1);
    expect(await readPrintScale(page)).toBe(1);
});
