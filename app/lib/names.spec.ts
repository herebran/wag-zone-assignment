import { describe, expect, it } from 'vitest';
import {
    abbreviateNames,
    findTechnician,
    formatBoardName,
    formatExportName,
    formatFullName,
    formatRosterName,
    sortTechnicians,
    technicianNamesSchema,
} from '@/lib/names';
import type { Technician } from '@/lib/records';
import { SAMPLE_TECHNICIANS } from '@/testing/sampleBoard';

const [jane, sam, maria] = SAMPLE_TECHNICIANS;

function createTechnician(id: number, firstName: string, lastName: string): Technician {
    return { ...jane, id, firstName, lastName };
}

describe('names', () => {
    it('finds a technician by id, and no one for an id the roster no longer has', () => {
        expect(findTechnician(SAMPLE_TECHNICIANS, 2)).toBe(sam);
        expect(findTechnician(SAMPLE_TECHNICIANS, 9)).toBeUndefined();
    });

    it('sorts the roster by first name or by last name, capitals and accents aside', () => {
        const technicians = [
            createTechnician(1, 'zoe', 'Adams'),
            createTechnician(2, 'Álvaro', 'Zimmer'),
            createTechnician(3, 'Bea', 'adams'),
        ];

        expect(sortTechnicians(technicians, 'firstName').map((technician) => technician.id)).toEqual([2, 3, 1]);
        expect(sortTechnicians(technicians, 'lastName').map((technician) => technician.id)).toEqual([3, 1, 2]);
    });

    it('keeps two people of one name in the order they joined, and leaves the roster given as it was', () => {
        const technicians = [
            createTechnician(7, 'Sam', 'Lee'),
            createTechnician(4, 'Sam', 'Lee'),
            createTechnician(5, 'Ann', 'Lee'),
        ];

        expect(sortTechnicians(technicians, 'lastName').map((technician) => technician.id)).toEqual([5, 4, 7]);
        expect(technicians.map((technician) => technician.id)).toEqual([7, 4, 5]);
    });

    it("writes a technician in a cell in each of the board's styles", () => {
        expect(formatBoardName(jane, 'abbreviation')).toBe('JD');
        expect(formatBoardName(sam, 'abbreviation')).toBe('Sam L.');
        expect(formatBoardName(maria, 'lastFirst')).toBe('Garcia-Lopez, Maria');
        expect(formatBoardName(maria, 'firstLast')).toBe('Maria Garcia-Lopez');
        expect(formatBoardName(maria, 'firstName')).toBe('Maria');
    });

    it('writes someone deleted from the roster as removed', () => {
        expect(formatBoardName(undefined, 'abbreviation')).toBe('(removed)');
        expect(formatBoardName(undefined, 'firstLast')).toBe('(removed)');
        expect(formatFullName(undefined)).toBe('Removed technician');
        expect(formatExportName(undefined)).toBe('(removed)');
    });

    it('takes the names a form sends without the spaces around them', () => {
        const names = technicianNamesSchema.parse({ firstName: ' Jane ', lastName: 'Doe ', abbreviation: ' JD' });

        expect(names).toEqual({ firstName: 'Jane', lastName: 'Doe', abbreviation: 'JD' });
        expect(technicianNamesSchema.parse({ firstName: 'Sam', lastName: 'Lee', abbreviation: '' }).abbreviation).toBe(
            ''
        );
    });

    it('refuses a name that says nothing, and an abbreviation too long for a cell', () => {
        const isTaken = (names: object) => technicianNamesSchema.safeParse(names).success;

        expect(isTaken({ firstName: '   ', lastName: 'Doe', abbreviation: '' })).toBe(false);
        expect(isTaken({ firstName: 'Jane', lastName: '', abbreviation: '' })).toBe(false);
        expect(isTaken({ firstName: 'Jane', lastName: 'Doe', abbreviation: 'ABCDEFGHI' })).toBe(false);
        expect(isTaken({ firstName: 'Jane', lastName: 'Doe', abbreviation: 'ABCDEFGH' })).toBe(true);
    });

    it('abbreviates people joining the roster by their initials, whatever else their names hold', () => {
        const people = [
            createTechnician(1, 'Jane', 'Doe'),
            createTechnician(2, 'ana', 'de la Cruz'),
            createTechnician(3, 'Pat', "O'Neil"),
            createTechnician(4, 'Maria', 'Garcia-Lopez'),
            createTechnician(5, 'Álvaro', 'Zimmer'),
        ];

        expect(abbreviateNames(people, [])).toEqual(['JD', 'AD', 'PO', 'MG', 'ÁZ']);
        expect(abbreviateNames([], SAMPLE_TECHNICIANS)).toEqual([]);
    });

    it('gives people with the same initials as many more letters as tell them apart', () => {
        const janeDoe = createTechnician(1, 'Jane', 'Doe');
        const johnDavis = createTechnician(2, 'John', 'Davis');
        const johnDoe = createTechnician(3, 'John', 'Doe');
        const jackDavis = createTechnician(4, 'Jack', 'Davis');
        const samLee = createTechnician(5, 'Sam', 'Lee');

        // Letters of the last name first. They are of no help when it is the same, so the first name gives them.
        expect(abbreviateNames([janeDoe, johnDavis, samLee], [])).toEqual(['JDO', 'JDA', 'SL']);
        expect(abbreviateNames([janeDoe, johnDoe], [])).toEqual(['JAD', 'JOD']);

        // "JAD" would be Jack Davis as much as Jane Doe.
        expect(abbreviateNames([janeDoe, johnDoe, jackDavis], [])).toEqual(['JADO', 'JOD', 'JDA']);

        // No letters tell two people of one name apart, so they get none.
        expect(abbreviateNames([janeDoe, janeDoe, samLee], [])).toEqual(['', '', 'SL']);

        // All in capitals, however the names are written. A letter that makes two capitals counts as two.
        const people = [createTechnician(6, 'jo', 'groß'), createTechnician(7, 'jo', 'grote')];
        expect(abbreviateNames(people, [])).toEqual(['JGROS', 'JGROT']);
    });

    it('gives no one the initials or the abbreviation of someone on the roster', () => {
        // On the roster: Jane Doe (JD), Sam Lee with no abbreviation, and Maria Garcia-Lopez (MGL).
        const abbreviate = (firstName: string, lastName: string) =>
            abbreviateNames([createTechnician(7, firstName, lastName)], SAMPLE_TECHNICIANS)[0];

        expect(abbreviate('John', 'Davis')).toBe('JDA');
        expect(abbreviate('Sara', 'Long')).toBe('SLO');

        // "MGL" is Maria's.
        expect(abbreviate('Mia', 'Glass')).toBe('MIG');
        expect(abbreviate('Ann', 'Hill')).toBe('AH');
    });

    it('writes whole names and the names of the list to assign from', () => {
        expect(formatFullName(jane)).toBe('Jane Doe');
        expect(formatExportName(jane)).toBe('Jane Doe');
        expect(formatRosterName(jane, 'firstName')).toBe('Jane Doe (JD)');
        expect(formatRosterName(jane, 'lastName')).toBe('Doe, Jane (JD)');
        expect(formatRosterName(sam, 'lastName')).toBe('Lee, Sam');
    });
});
