/**
 * The shapes of the data the app saves: technicians, a day's board and the settings. The browser's storage and the
 * backup file both hold these shapes. If one changes, raise the backup's version (backup.ts) and teach stored.ts to
 * read the old shape.
 */

/**
 * The stations of the zone grid. Each is a column.
 */
export type ZoneKey = 'outWindow' | 'driveThru' | 'fill1' | 'fill2' | 'purple' | 'red' | 'yellow' | 'cpwLead';

export type PhlomometerQueue = 'F1' | 'F4' | 'FILL' | 'REV';

export type Ic3Queue = 'F1' | 'FILL';

export interface Technician {
    /** Never reused, so a saved board always points at the same person. */
    id: number;
    firstName: string;
    lastName: string;

    /** Shown on the board instead of the name. '' when there is none. */
    abbreviation: string;
    role: string;
    createdAt: string;
}

/**
 * A row of the zone grid: a time range and who works each station during it.
 */
export interface TimeSlot {
    /** 'HH:MM' on the 24-hour clock. '' until a time is chosen. */
    startTime: string;
    endTime: string;

    /** The technician ids at each station, in the order they were assigned. */
    assignments: Readonly<Record<ZoneKey, readonly number[]>>;
}

/**
 * The two counts a Phlomometer queue should stay between, as typed.
 */
export interface PhlomometerThreshold {
    under: string;
    above: string;
}

/**
 * The amount at which a queue calls for IC3, as typed, and who makes the call.
 */
export interface Ic3Call {
    amount: string;
    technicianIds: readonly number[];
}

/**
 * A row of "Other notes and priorities".
 */
export interface Note {
    what: string;

    /** True for the sheet's printed rows. Their "what" cannot be changed and the row cannot be removed. */
    isFixed: boolean;
    when: string;
    technicianIds: readonly number[];

    /** True when the row is for everyone, written "All" where the names go. It then has no names of its own. */
    isForEveryone: boolean;
}

/**
 * A day's Priority Zone Assignment sheet.
 */
export interface Board {
    timeSlots: readonly TimeSlot[];
    phlomometer: Readonly<Record<PhlomometerQueue, PhlomometerThreshold>>;
    ic3Calls: Readonly<Record<Ic3Queue, Ic3Call>>;
    notes: readonly Note[];
}

export interface SavedBoard {
    updatedAt: string;
    board: Board;
}

/**
 * How the board writes a technician: the abbreviation ("First L." when there is none), "Last, First", "First Last", or
 * the first name only.
 */
export type NameStyle = 'abbreviation' | 'lastFirst' | 'firstLast' | 'firstName';

/**
 * Which name the roster and the assign list are sorted by.
 */
export type RosterOrder = 'firstName' | 'lastName';

/**
 * Whether times read 1:30 PM or 13:30.
 */
export type ClockFormat = '12-hour' | '24-hour';

/**
 * How far apart the times in the lists are.
 */
export type TimeStepMinutes = 15 | 30 | 60;

/**
 * What the export produces: the board as a plain text list, or as a PDF written on the original sheet.
 */
export type ExportStyle = 'list' | 'pdf';

/**
 * The rows of "Other notes and priorities" that a schedule gives out, by their names on the sheet.
 */
export type TaskName = 'Exception counts' | 'WCB/CMD' | 'PCP' | 'OOS/PFL' | 'TPR' | 'Deletes' | 'MQ' | 'MSC';

/**
 * When one task is due on a board filled in from a schedule (lib/rotation.ts): with the delivery, some time before
 * the pharmacy closes, or as a text of the pharmacy's own says. For the first two the board gets the time of its own
 * day ("8 PM"). An empty text writes nothing.
 */
export type TaskSettings =
    | { due: 'delivery' }
    | { due: 'closing'; minutesBeforeClosing: number }
    | { due: 'text'; when: string };

/**
 * Who a task goes to on a board filled in from a schedule (lib/rotation.ts): whoever has the delivery, everyone who
 * opens, one of them, one of those in before noon, a share of everyone in turn, one to three technicians, or everyone,
 * written "All".
 */
export type TaskAssignee =
    | 'delivery'
    | 'openers'
    | 'oneOpener'
    | 'morning'
    | 'shared'
    | 'oneTechnician'
    | 'twoTechnicians'
    | 'threeTechnicians'
    | 'everyone';

/**
 * What "Generate from schedule" goes by to work out a day (lib/rotation.ts): the pharmacy's lunch, its delivery, and
 * when each task is due and who it goes to. The Settings tab calls it "Board generation". Times are 'HH:MM' on the
 * 24-hour clock.
 */
export interface AutogenerationSettings {
    /** Whether the pharmacy closes for lunch. No time slot runs through lunch. */
    hasLunch: boolean;
    lunchStartTime: string;
    lunchEndTime: string;

    /** Whether a technician is in charge of the delivery, with no station until it is due. */
    hasDelivery: boolean;

    /** When the shift in charge of the delivery starts. */
    deliveryStartTime: string;

    /** When the delivery is due. */
    deliveryEndTime: string;

    /**
     * Whether someone in before that shift starts, and still in when the delivery is due, can have it too: a morning
     * technician in place of the one who comes in at noon.
     */
    canEarlierShiftsTakeDelivery: boolean;
    tasks: Readonly<Record<TaskName, TaskSettings>>;
    assignees: Readonly<Record<TaskName, TaskAssignee>>;
}

/**
 * How the pharmacy uses the board. The settings apply to every day's board.
 */
export interface Settings {
    /** The pharmacy's hours, 'HH:MM' on the 24-hour clock. The time lists run between them. */
    openTime: string;
    closeTime: string;

    /** A 24-hour pharmacy. Every time of the day can be picked. */
    isOpenAllDay: boolean;
    clockFormat: ClockFormat;
    timeStepMinutes: TimeStepMinutes;
    nameStyle: NameStyle;
    rosterOrder: RosterOrder;

    /** The sections under the zone grid. One that is off is left out of the board, the print and the export. */
    hasPhlomometer: boolean;
    hasIc3Calls: boolean;
    hasNotes: boolean;

    /** The zones that are turned off. Their assignments are kept and come back with the zone. */
    hiddenZones: readonly ZoneKey[];
    exportStyle: ExportStyle;

    /**
     * Whether the PDF writes a time on the hour without its minutes: "5 PM" for "5:00 PM". Only on the 12-hour clock,
     * because "17" does not read as a time.
     */
    hasShortPdfTimes: boolean;

    /** Read when boards are generated from a schedule. A board already generated is not changed by it. */
    autogeneration: AutogenerationSettings;
}
