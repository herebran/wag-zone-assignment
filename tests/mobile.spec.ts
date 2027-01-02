import { expect, test, type Page } from '@playwright/test';

/**
 * The page's size in the browser of an iPhone 13 Pro, of a small Android phone, and of both on their side. What the
 * page looks like goes by the size, not by the device. Upright, the cut zone is the last one in view, a part of it.
 */
const MOBILE_PORTRAIT_SCREENS = [
    { name: 'an iPhone 13 Pro', viewport: { width: 390, height: 664 }, cutZone: 'Purple Zone' },
    { name: 'a small Android phone', viewport: { width: 360, height: 640 }, cutZone: 'Fill 2' },
];
const MOBILE_LANDSCAPE_SCREENS = [
    { name: 'an iPhone 13 Pro on its side', viewport: { width: 750, height: 342 } },
    { name: 'an Android phone on its side', viewport: { width: 863, height: 360 } },
];

async function openSite(page: Page): Promise<void> {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Zone Assignment' })).toBeVisible();
}

/** How far the page itself scrolls sideways, in pixels. Only the grid may. */
async function measureSidewaysScroll(page: Page): Promise<number> {
    return page.evaluate<number>('document.documentElement.scrollWidth - document.documentElement.clientWidth');
}

/** How much of the board date is cut off at its end, in pixels. */
async function measureCutOffDate(page: Page): Promise<number> {
    const date = "document.querySelector('main .MuiPickersSectionList-root')";
    return page.evaluate<number>(`${date}.scrollWidth - ${date}.clientWidth`);
}

/** How tall each row of the notes is, in pixels. */
async function measureNoteRows(page: Page): Promise<number[]> {
    const rows = 'document.querySelectorAll(\'main table[aria-label="Other notes and priorities"] tbody tr\')';
    return page.evaluate<number[]>(`[...${rows}].map((row) => row.getBoundingClientRect().height)`);
}

/** How many of the page's lists have a choice or a label that is cut off. */
async function countCutOffLists(page: Page): Promise<number> {
    const texts = "[...document.querySelectorAll('main [role=combobox], main .MuiInputLabel-root')]";
    return page.evaluate<number>(`${texts}.filter((text) => text.scrollWidth > text.clientWidth).length`);
}

for (const { name, viewport, cutZone } of MOBILE_PORTRAIT_SCREENS) {
    test.describe(name, () => {
        test.use({ viewport, isMobile: true, hasTouch: true });

        test('fits every tab, and builds a board that is there again after a reload', async ({ page }) => {
            const pageErrors: string[] = [];
            page.on('pageerror', (error) => pageErrors.push(error.message));
            const tabs = page.getByRole('navigation', { name: 'Zone Assignment' });

            await openSite(page);
            await tabs.getByRole('button', { name: 'Team Members' }).tap();
            await page.getByRole('textbox', { name: 'First name' }).fill('Jane');
            await page.getByRole('textbox', { name: 'Last name' }).fill('Doe');
            await page.getByRole('textbox', { name: 'Abbreviation (optional)' }).fill('JD');
            await page.getByRole('button', { name: 'Add team member' }).tap();

            // The buttons at the end of the row are on the screen, not past its edge.
            await expect(page.getByRole('button', { name: 'Delete Jane Doe' })).toBeInViewport({ ratio: 1 });
            expect(await measureSidewaysScroll(page)).toBe(0);
            await tabs.getByRole('button', { name: 'Settings' }).tap();
            expect(await measureSidewaysScroll(page)).toBe(0);

            // The longest choice keeps to one line.
            const choice = await page.getByRole('button', { name: 'First name only' }).boundingBox();
            expect(choice?.height).toBeLessThan(45);
            await tabs.getByRole('button', { name: 'Zone Board' }).tap();
            expect(await measureSidewaysScroll(page)).toBe(0);

            await page.getByRole('button', { name: 'Assign a team member to Out Window, time slot 1' }).tap();
            await page.getByRole('checkbox', { name: 'Jane Doe (JD)' }).tap();
            await page.getByRole('button', { name: 'Done' }).tap();
            await page.getByRole('button', { name: 'Set the time of time slot 1' }).tap();
            const starts = page.getByRole('listbox', { name: 'Start of time slot 1' });
            await starts.getByRole('option', { name: '8:00 AM' }).tap();
            await page.getByRole('button', { name: 'Done' }).tap();

            await page.reload();
            await expect(page.getByRole('button', { name: 'Out Window, time slot 1: JD' })).toBeVisible();
            await expect(page.getByRole('button', { name: 'Time slot 1: 8 AM - 9 AM' })).toBeVisible();

            // An iPhone zooms in on a field with smaller text than this.
            await page.getByRole('tab', { name: 'Notes' }).tap();
            await expect(page.getByRole('textbox', { name: 'When, TPR' })).toHaveCSS('font-size', '16px');
            expect(await measureSidewaysScroll(page)).toBe(0);

            expect(pageErrors).toEqual([]);
        });

        test('shows a part of the next zone, as a hint that there are more to the side', async ({ page }) => {
            await openSite(page);

            const heading = page.getByRole('columnheader', { name: cutZone });
            await expect(heading).toBeInViewport({ ratio: 0.1 });
            await expect(heading).not.toBeInViewport({ ratio: 0.9 });
        });

        test("shows every task's due time and who it goes to whole, each under its label", async ({ page }) => {
            await openSite(page);
            await page.getByRole('button', { name: 'Settings' }).tap();
            const tasks = page.getByRole('table', { name: 'Task due times & assignments' });
            for (const label of ['Due time', 'Assigned to']) {
                await expect(tasks.locator('.MuiInputLabel-root', { hasText: label })).toHaveCount(8);
            }

            // The longest choice. "Split across technicians", the longest of who, is there by default.
            const dueTime = tasks.getByRole('combobox', { name: 'PCP due time' });
            await dueTime.tap();
            await page.getByRole('option', { name: '30 minutes before closing' }).tap();
            await expect(dueTime).toHaveText('30 minutes before closing');
            expect(await countCutOffLists(page)).toBe(0);
        });

        test('has each start and end time side by side, and the reset button under its text', async ({ page }) => {
            await openSite(page);
            await page.getByRole('button', { name: 'Settings' }).tap();

            // The longest time, on two lines.
            const closing = page.getByRole('combobox', { name: 'Pharmacy closes' });
            await closing.tap();
            await page.getByRole('option', { name: '12:00 AM (midnight)' }).tap();
            await expect(closing).toHaveText('12:00 AM (midnight)');

            for (const [startName, endName] of [
                ['Pharmacy opens', 'Pharmacy closes'],
                ['Closes at', 'Reopens at'],
                ['Delivery tech shift start', 'Delivery due time'],
            ]) {
                const start = await page.getByRole('combobox', { name: startName }).boundingBox();
                const end = await page.getByRole('combobox', { name: endName, exact: true }).boundingBox();
                expect(end?.y).toBeCloseTo(start?.y ?? 0, 0);
                expect(end?.x).toBeGreaterThan((start?.x ?? 0) + (start?.width ?? 0));
            }
            expect(await countCutOffLists(page)).toBe(0);
            expect(await measureSidewaysScroll(page)).toBe(0);

            const text = await page.getByText('Changes only affect future boards.').boundingBox();
            const button = await page.getByRole('button', { name: 'Reset to defaults' }).boundingBox();
            expect(button?.y).toBeGreaterThan((text?.y ?? 0) + (text?.height ?? 0));
        });

        test('has room for the longest board date', async ({ page }) => {
            await page.clock.setFixedTime(new Date(2029, 4, 30, 12));
            await openSite(page);

            await expect(page.getByRole('group', { name: 'Board date' })).toContainText('2029');
            expect(await measureCutOffDate(page)).toBe(0);
        });
    });
}

test.describe('an iPhone 17, with height to spare', () => {
    test.use({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });

    test('fills the height down to the bar with the grid, and leaves all of it off the paper', async ({ page }) => {
        await openSite(page);

        const button = await page.getByRole('button', { name: 'Add time slot' }).boundingBox();
        const bar = await page.getByRole('navigation', { name: 'Zone Assignment' }).boundingBox();

        // The page's 16 pixels, and the border of the bar the button is in.
        expect((bar?.y ?? 0) - (button?.y ?? 0) - (button?.height ?? 0)).toBeCloseTo(17, 0);
        expect(
            await page.evaluate<number>('document.documentElement.scrollHeight - document.documentElement.clientHeight')
        ).toBe(0);

        await page.emulateMedia({ media: 'print' });
        await expect(page.getByRole('table', { name: 'Zone assignments by time slot' })).toBeHidden();
    });
});

for (const { name, viewport } of MOBILE_LANDSCAPE_SCREENS) {
    test.describe(name, () => {
        test.use({ viewport, isMobile: true, hasTouch: true });

        test("fits every zone side by side, and the sheet's eight time slots in the height", async ({ page }) => {
            await openSite(page);

            const grid = page.getByRole('table', { name: 'Zone assignments by time slot' });
            await expect(grid.getByRole('columnheader')).toHaveCount(9);
            await expect(grid.getByRole('columnheader', { name: 'CPW Lead' })).toBeInViewport({ ratio: 1 });
            expect(await measureSidewaysScroll(page)).toBe(0);

            const box = await grid.boundingBox();
            expect(box?.height).toBeLessThanOrEqual(viewport.height);

            // The zones' names stay at the top of the screen, above the last time slot.
            await grid.getByRole('button', { name: 'Set the time of time slot 8' }).scrollIntoViewIfNeeded();
            const heading = await grid.getByRole('columnheader', { name: 'Out Window' }).boundingBox();
            expect(heading?.y).toBeCloseTo(0, 0);
        });
    });
}

for (const { name, viewport } of [...MOBILE_PORTRAIT_SCREENS, ...MOBILE_LANDSCAPE_SCREENS]) {
    test.describe(name, () => {
        test.use({ viewport, isMobile: true, hasTouch: true });

        test("lists a slot's start and end side by side in the sheet, each at the time chosen", async ({ page }) => {
            await openSite(page);
            await page.getByRole('button', { name: 'Set the time of time slot 1' }).tap();
            const sheet = page.getByRole('dialog', { name: 'Time slot 1' });
            const starts = sheet.getByRole('listbox', { name: 'Start of time slot 1' });
            const ends = sheet.getByRole('listbox', { name: 'End of time slot 1' });

            // Picking a start sets the end, far down a list that was at its top.
            await starts.getByRole('option', { name: '5:00 PM' }).tap();
            await expect(ends.getByRole('option', { selected: true })).toHaveText('6:00 PM');
            for (const shown of [
                starts.getByRole('option', { selected: true }),
                ends.getByRole('option', { selected: true }),
                sheet.getByRole('heading', { name: 'Time slot 1' }),
                sheet.getByRole('button', { name: 'Done' }),
            ]) {
                await expect(shown).toBeInViewport({ ratio: 1 });
            }

            // The lists scroll, not the sheet around them.
            const list = await ends.boundingBox();
            expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThan(viewport.height);

            await sheet.getByRole('button', { name: 'Done' }).tap();
            await page.getByRole('button', { name: 'Time slot 1: 5 PM - 6 PM' }).tap();
            await expect(starts.getByRole('option', { selected: true })).toBeInViewport({ ratio: 1 });
        });

        test('saves a backup from the top of the Settings', async ({ page }) => {
            await openSite(page);
            await page.getByRole(viewport.width < 600 ? 'button' : 'tab', { name: 'Settings' }).tap();

            const save = page.getByRole('button', { name: 'Save backup' });
            const restore = page.getByRole('button', { name: 'Restore…' });
            await expect(save).toBeInViewport({ ratio: 1 });
            await expect(restore).toBeInViewport({ ratio: 1 });
            expect((await restore.boundingBox())?.y).toBeCloseTo((await save.boundingBox())?.y ?? 0, 0);

            const download = page.waitForEvent('download');
            await save.tap();
            expect((await download).suggestedFilename()).toMatch(/^zone-assignment-backup-.+\.json$/);
        });

        test('has every note on one line, in low rows on its side', async ({ page }) => {
            await openSite(page);
            await page.getByRole('tab', { name: 'Notes' }).tap();
            await page.getByRole('textbox', { name: 'When, MQ' }).fill('Opening');
            await page.getByRole('textbox', { name: 'When, WCB/CMD' }).fill('Morning');

            const heights = await measureNoteRows(page);
            expect(heights).toHaveLength(11);
            expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
            expect(heights[0]).toBeLessThan(viewport.width < 600 ? 46 : 34);
        });

        test('removes a note with a tap anywhere at the end of its cell, but not on its text', async ({ page }) => {
            await openSite(page);
            await page.getByRole('tab', { name: 'Notes' }).tap();

            const text = page.getByRole('textbox', { name: 'What, note 11' });
            const button = page.getByRole('button', { name: 'Remove note 11' });
            const cellBox = await page.getByRole('cell').filter({ has: button }).boundingBox();
            const buttonBox = await button.boundingBox();
            expect(buttonBox?.width).toBeGreaterThanOrEqual(28);
            expect(buttonBox?.height).toBeGreaterThanOrEqual((cellBox?.height ?? 0) - 2);

            // The field has 4 pixels after its text.
            const textBox = await text.boundingBox();
            await text.tap({ position: { x: (textBox?.width ?? 0) - 5, y: 10 } });
            await expect(text).toBeFocused();

            await button.tap({ position: { x: 1, y: 1 } });
            await expect(text).toHaveCount(0);
        });
    });
}

// The last one is a small Android phone, with its browser's bar and the phone's own above the page.
for (const { name, viewport } of [
    ...MOBILE_LANDSCAPE_SCREENS,
    { name: 'a small Android phone on its side', viewport: { width: 640, height: 280 } },
]) {
    test.describe(name, () => {
        test.use({ viewport, isMobile: true, hasTouch: true });

        test('has the Settings in two columns, with every choice and time on one line', async ({ page }) => {
            await openSite(page);
            await page.getByRole('tab', { name: 'Settings' }).tap();

            const display = await page.getByRole('heading', { name: 'Board display' }).boundingBox();
            const hours = await page.getByRole('heading', { name: 'Operating hours' }).boundingBox();
            expect(hours?.y).toBeCloseTo(display?.y ?? 0, 0);

            for (const name of ['First name only', '24-hour (military)']) {
                const choice = await page.getByRole('button', { name }).boundingBox();
                expect(choice?.height).toBeLessThan(45);
            }
            const opening = await page.getByRole('combobox', { name: 'Pharmacy opens' }).boundingBox();
            const closing = await page.getByRole('combobox', { name: 'Pharmacy closes' }).boundingBox();
            expect(closing?.y).toBeCloseTo(opening?.y ?? 0, 0);
            expect(await countCutOffLists(page)).toBe(0);
            expect(await measureSidewaysScroll(page)).toBe(0);
        });

        test('shows its whole menu, and the newest of many saved boards', async ({ page }) => {
            await openSite(page);
            await page.evaluate(`for (let day = 10; day < 25; day++) {
                localStorage.setItem('zoneAssignment.board.2026-11-' + day, '{"updatedAt":"","board":{}}');
            }`);
            await page.reload();

            await page.getByRole('button', { name: 'More board actions' }).tap();
            await expect(page.getByRole('menuitem', { name: 'Delete this board' })).toBeInViewport({ ratio: 1 });
            const listButton = page.getByRole('menuitem', { name: 'Saved boards…' });
            await expect(listButton).toBeInViewport({ ratio: 1 });

            await listButton.tap();
            const savedBoards = page.getByRole('menu', { name: 'Saved boards' }).getByRole('menuitem');
            await expect(savedBoards).toHaveCount(15);
            await expect(savedBoards.first()).toBeInViewport({ ratio: 1 });
        });
    });
}

test.describe("an iPhone's browser", () => {
    test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

    test('says how to keep the boards until it is closed, and has an icon for the Home Screen', async ({ page }) => {
        await page.addInitScript("Object.defineProperty(navigator, 'standalone', { value: false })");
        await openSite(page);
        const notice = page.getByRole('alert').filter({ hasText: 'Add to Home Screen' });
        await expect(notice).toBeInViewport({ ratio: 1 });
        expect(await measureSidewaysScroll(page)).toBe(0);

        await notice.getByRole('button', { name: 'Close' }).tap();
        await expect(notice).toHaveCount(0);
        await page.reload();
        await expect(page.getByRole('table', { name: 'Zone assignments by time slot' })).toBeVisible();
        await expect(notice).toHaveCount(0);

        const icon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
        const response = await page.request.get(icon ?? '');
        expect(response.headers()['content-type']).toBe('image/png');
    });
});
