/**
 * Small pieces of the sentences the dialogs and the notifications write.
 */

const LIST_FORMAT = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/**
 * A count with its noun: "1 technician", "12 technicians".
 */
export function formatCount(count: number, thing: string): string {
    return count === 1 ? `1 ${thing}` : `${count} ${thing}s`;
}

/**
 * A list the way a sentence writes it: "9, 10, and 11".
 */
export function formatList(items: readonly string[]): string {
    return LIST_FORMAT.format(items);
}
