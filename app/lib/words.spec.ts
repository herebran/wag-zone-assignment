import { describe, expect, it } from 'vitest';
import { formatCount, formatList } from '@/lib/words';

describe('words', () => {
    it('writes a count with its noun, in the plural for none or several', () => {
        expect(formatCount(1, 'board')).toBe('1 board');
        expect(formatCount(7, 'board')).toBe('7 boards');
        expect(formatCount(0, 'technician')).toBe('0 technicians');
    });

    it('writes a list as a sentence does', () => {
        expect(formatList([])).toBe('');
        expect(formatList(['Jane Doe'])).toBe('Jane Doe');
        expect(formatList(['Jane Doe', 'Sam Lee'])).toBe('Jane Doe and Sam Lee');
        expect(formatList(['9', '10', '11'])).toBe('9, 10, and 11');
    });
});
