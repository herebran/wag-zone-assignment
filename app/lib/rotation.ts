/**
 * The day's rotation, worked out from who is scheduled: the board's time slots, who is at which station in each, and
 * who does the day's tasks (the notes). It fills the board in the way the owner's pharmacy does by hand:
 *
 * - The day runs from the hour the pharmacy opens to the hour it closes, less the meal break.
 * - A time slot ends when someone comes in or leaves, and lasts one to three hours. The one before the meal break is
 *   written up to the end of the break.
 * - The stations are filled in the order of their priority, as far as the technicians go round.
 * - Everyone moves from one slot to the next, so nobody spends the day at one station.
 * - Whoever has the order stays out of the zones until it is done.
 */
import { differenceInCalendarDays } from 'date-fns';
import { castDraft, produce } from 'immer';
import { createTimeSlot, DEFAULT_TIME_SLOT_COUNT } from '@/lib/board';
import { parseIsoDate } from '@/lib/dates';
import type { Board, ClockFormat, TimeSlot, ZoneKey } from '@/lib/records';
import { findTime, findTimeAt, formatTimeRange, MINUTES_PER_HOUR } from '@/lib/times';
import { findZoneGroup, ZONES } from '@/lib/zones';

/**
 * A technician's shift at the pharmacy on the day.
 */
export interface WorkShift {
    technicianId: number;

    /** 'HH:MM' on the 24-hour clock. */
    startTime: string;
    endTime: string;
}

/**
 * When a shift starts and ends, whoever works it.
 */
export type ShiftTimes = Pick<WorkShift, 'startTime' | 'endTime'>;

/**
 * Who does one of the day's tasks: a row of "Other notes and priorities".
 */
export interface RotationTask {
    /** The row's name on the sheet: 'PCP'. */
    what: string;
    when: string;
    technicianIds: readonly number[];
}

export interface Rotation {
    timeSlots: readonly TimeSlot[];

    /** Every task the rotation gives out. One that nobody has is listed with no one. */
    tasks: readonly RotationTask[];
}

export interface RotationOptions {
    /** The board's day ('YYYY-MM-DD'). Who starts where changes from one day to the next. */
    boardDate: string;

    /** How the times in a task's "when" are written. */
    clockFormat: ClockFormat;
}

/**
 * The hours the pharmacy is open on a day, as the shifts show them.
 */
export interface DayHours {
    openTime: string;
    closeTime: string;
}

/**
 * A stretch of the day, in minutes since midnight.
 */
interface Span {
    start: number;
    end: number;
}

/**
 * When a technician counts as in: their shift, moved to the times a slot can start or end at.
 */
interface Attendance extends Span {
    technicianId: number;
}

/**
 * Everyone who is in on the day.
 */
interface Team {
    /** In the order they take their turns. */
    technicianIds: readonly number[];
    attendances: readonly Attendance[];

    /** Whoever has the order, for as long as they have it. Undefined on a day with no order. */
    order: Attendance | undefined;
}

/**
 * Who is in the zones during a time slot: for all of it, or for a part of it only.
 */
interface Present {
    whole: readonly number[];
    part: readonly number[];
}

/**
 * The stations one technician works during a time slot. Usually one.
 */
type Role = readonly ZoneKey[];

/**
 * A way to give out some roles: who has each, and what that costs in all.
 */
interface Filling {
    cost: number;
    technicianIds: number[];
}

/** The meal break, when every Walgreens pharmacy is closed: 1:30 PM to 2 PM. */
const MEAL: Span = { start: 13.5 * MINUTES_PER_HOUR, end: 14 * MINUTES_PER_HOUR };

/** A time slot lasts one to three hours. A stretch longer than that is cut every two hours. */
const SHORTEST_SLOT_MINUTES = 60;
const LONGEST_SLOT_MINUTES = 180;
const USUAL_SLOT_MINUTES = 120;

/**
 * The order comes in at noon, and one of those who start then has it. They are back in the zones with the first time
 * slot that starts at 3 PM or later, which is at 4 PM at the latest where the day allows.
 */
const ORDER_START = 12 * MINUTES_PER_HOUR;
const ORDER_END_EARLIEST = 15 * MINUTES_PER_HOUR;
const ORDER_END_LATEST = 16 * MINUTES_PER_HOUR;

/** Someone who starts before noon is a morning person. */
const NOON = 12 * MINUTES_PER_HOUR;

/** With one technician, they have the whole Green Zone. With two, the other fills. */
const SMALL_TEAM_ROLES: readonly Role[] = [['outWindow', 'driveThru'], ['fill1']];

/**
 * From three technicians on, one at each station, filled in this order. The Yellow Zone is there to support, so the
 * fourth goes to it before a second one fills. The sixth is at the Out Window beside the one already there.
 */
const STATION_ROLES: readonly Role[] = [['outWindow'], ['driveThru'], ['fill1'], ['yellow'], ['fill2'], ['outWindow']];

/** Where anyone after that goes: the Yellow Zone. */
const SPARE_ROLE: Role = ['yellow'];

/**
 * How much a role counts against a technician. A station they have in the slot before or after counts most, then a
 * station of the zone they are in then, then each minute they spend at the station in the rest of the day.
 */
const SAME_STATION_COST = 1000;
const SAME_ZONE_COST = 200;

/** The tasks, by their names on the sheet, and when each is done. */
const ORDER_TASKS: readonly string[] = ['Exception counts', 'OOS/PFL'];
const EVERY_OPENER_TASK = 'MQ';
const ONE_OPENER_TASK = 'MSC';
const MORNING_TASK = 'WCB/CMD';
const ALL_DAY_TASKS: readonly string[] = ['PCP', 'TPR', 'Deletes'];
const OPENING = 'Opening';
const MORNING = 'Morning';
const ALL_DAY = 'All day';

/** Days are counted from here, to tell one day's turns from the next day's. */
const FIRST_DAY = new Date(2000, 0, 1);

/**
 * Fills a board in from the day's shifts: its time slots, with who is at each station, and the notes' tasks. The rest
 * of the board stays as it is: the Phlomometer, the calls for IC3, the other notes. The board is returned as it was
 * when the shifts make no day.
 */
export function fillBoardFromShifts(board: Board, shifts: readonly WorkShift[], options: RotationOptions): Board {
    const rotation = planRotation(shifts, options);
    if (!rotation) {
        return board;
    }

    const filled = produce(board, (draft) => {
        // The sheet keeps its eight rows, even when the day needs fewer.
        const spareSlotCount = Math.max(0, DEFAULT_TIME_SLOT_COUNT - rotation.timeSlots.length);
        const spareSlots = Array.from({ length: spareSlotCount }, createTimeSlot);
        draft.timeSlots = castDraft([...rotation.timeSlots, ...spareSlots]);

        for (const note of draft.notes) {
            const task = rotation.tasks.find((candidate) => candidate.what === note.what);
            if (note.isFixed && task) {
                note.when = task.when;
                note.technicianIds = [...task.technicianIds];
            }
        }
    });

    // A board that already says all this is returned as it was, like any change that changes nothing.
    return JSON.stringify(filled) === JSON.stringify(board) ? board : filled;
}

/**
 * The hours the pharmacy is open on a day: from the first hour a technician is in for, to the last hour one is still
 * there. Openers come in a little early (8:45 for 9:00), so the opening is the hour after they arrive. Null when the
 * shifts leave no hour.
 */
export function findDayHours(shifts: readonly ShiftTimes[]): DayHours | null {
    const day = findDay(shifts);

    return day ? { openTime: findTimeAt(day.start), closeTime: findTimeAt(day.end) } : null;
}

/**
 * Works out the day's rotation. Null when nobody is scheduled for as long as a time slot.
 */
export function planRotation(
    shifts: readonly WorkShift[],
    { boardDate, clockFormat }: RotationOptions
): Rotation | null {
    const day = findDay(shifts);
    if (!day) {
        return null;
    }

    const openStretches = listOpenStretches(day);
    const attendances = listAttendances(shifts, listSlotEdges(openStretches));
    if (attendances.length === 0) {
        return null;
    }

    const technicianIds = listTurns(attendances, boardDate);
    const orderShift = findOrderShift(technicianIds, attendances);
    const cutSlots = listSlots(openStretches, attendances);
    const slots = orderShift ? cutForOrder(cutSlots) : cutSlots;
    const order = orderShift && { ...orderShift, end: findOrderEnd(orderShift, slots) };
    const team: Team = { technicianIds, attendances, order };

    return {
        timeSlots: fillSlots(fitSlots(slots, team), team),
        tasks: planTasks(team, day, clockFormat),
    };
}

/**
 * The day, from the hour the pharmacy opens to the hour it closes. Undefined when that leaves no room for a time slot.
 */
function findDay(shifts: readonly ShiftTimes[]): Span | undefined {
    if (shifts.length === 0) {
        return undefined;
    }

    const firstStart = Math.min(...shifts.map((shift) => readMinutes(shift.startTime)));
    const lastEnd = Math.max(...shifts.map((shift) => readMinutes(shift.endTime)));
    const day = {
        start: Math.ceil(firstStart / MINUTES_PER_HOUR) * MINUTES_PER_HOUR,
        end: Math.floor(lastEnd / MINUTES_PER_HOUR) * MINUTES_PER_HOUR,
    };

    return listOpenStretches(day).length > 0 ? day : undefined;
}

function readMinutes(time: string): number {
    return findTime(time)?.minutes ?? 0;
}

/**
 * The parts of the day the pharmacy is open: before the meal break and after it. A part too short for a time slot is
 * left out.
 */
function listOpenStretches(day: Span): Span[] {
    const beforeMeal = { start: day.start, end: Math.min(day.end, MEAL.start) };
    const afterMeal = { start: Math.max(day.start, MEAL.end), end: day.end };

    return [beforeMeal, afterMeal].filter((stretch) => stretch.end - stretch.start >= SHORTEST_SLOT_MINUTES);
}

/**
 * The times a slot can start or end at: where an open stretch starts and ends, and the hours in between that leave a
 * whole slot on either side.
 */
function listSlotEdges(openStretches: readonly Span[]): number[] {
    const edges: number[] = [];
    for (const stretch of openStretches) {
        edges.push(stretch.start);

        const firstHour = Math.ceil((stretch.start + SHORTEST_SLOT_MINUTES) / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;
        for (let hour = firstHour; hour <= stretch.end - SHORTEST_SLOT_MINUTES; hour += MINUTES_PER_HOUR) {
            edges.push(hour);
        }
        edges.push(stretch.end);
    }

    return edges;
}

/**
 * When each technician counts as in: their shift, with its start and its end moved to the nearest time a slot can
 * start or end at. Someone who comes in at 8:45 counts from 9:00. A shift that is half a slot or less is left out.
 */
function listAttendances(shifts: readonly WorkShift[], slotEdges: readonly number[]): Attendance[] {
    return shifts
        .map((shift) => ({
            technicianId: shift.technicianId,
            start: findNearest(slotEdges, readMinutes(shift.startTime), 'later'),
            end: findNearest(slotEdges, readMinutes(shift.endTime), 'earlier'),
        }))
        .filter((attendance) => attendance.end > attendance.start);
}

/**
 * The nearest of some times to a given one.
 *
 * @param times in order, earliest first
 * @param tie which to take when two are as near
 */
function findNearest(times: readonly number[], minutes: number, tie: 'earlier' | 'later'): number {
    let nearest = times[0];
    for (const time of times) {
        const distance = Math.abs(time - minutes);
        const nearestDistance = Math.abs(nearest - minutes);
        if (distance < nearestDistance || (distance === nearestDistance && tie === 'later')) {
            nearest = time;
        }
    }

    return nearest;
}

/**
 * Everyone in on the day, in the order they take their turns. The order starts one person further on each day, so the
 * same person does not open at the same station every day.
 */
function listTurns(attendances: readonly Attendance[], boardDate: string): number[] {
    const technicianIds = [...new Set(attendances.map((attendance) => attendance.technicianId))].sort((a, b) => a - b);
    const dayNumber = differenceInCalendarDays(parseIsoDate(boardDate), FIRST_DAY);
    const firstTurn = ((dayNumber % technicianIds.length) + technicianIds.length) % technicianIds.length;

    return [...technicianIds.slice(firstTurn), ...technicianIds.slice(0, firstTurn)];
}

function isCovering(span: Span, other: Span): boolean {
    return span.start <= other.start && span.end >= other.end;
}

function isOverlapping(span: Span, other: Span): boolean {
    return span.start < other.end && span.end > other.start;
}

/**
 * The shift of whoever has the order: the first in turn of those who start when it comes in. Undefined when nobody
 * does.
 */
function findOrderShift(technicianIds: readonly number[], attendances: readonly Attendance[]): Attendance | undefined {
    const orderShifts = attendances.filter((attendance) => attendance.start === ORDER_START);
    const technicianId = technicianIds.find((id) => orderShifts.some((attendance) => attendance.technicianId === id));

    return orderShifts.find((attendance) => attendance.technicianId === technicianId);
}

/**
 * The day's time slots: each open stretch, cut wherever someone comes in or leaves.
 */
function listSlots(openStretches: readonly Span[], attendances: readonly Attendance[]): Span[] {
    const changes = attendances.flatMap((attendance) => [attendance.start, attendance.end]);
    const slots: Span[] = [];
    for (const stretch of openStretches) {
        const cuts = [...new Set(changes)]
            .filter((change) => change > stretch.start && change < stretch.end)
            .sort((a, b) => a - b);
        let start = stretch.start;
        for (const end of [...cuts, stretch.end]) {
            // Nobody comes or goes for a long while: cut it every two hours, so the stations still change hands.
            while (end - start > LONGEST_SLOT_MINUTES) {
                slots.push({ start, end: start + USUAL_SLOT_MINUTES });
                start += USUAL_SLOT_MINUTES;
            }
            slots.push({ start, end });
            start = end;
        }
    }

    return slots;
}

/**
 * Makes sure a slot starts at 3 PM or at 4 PM, for whoever has the order to come back into the zones with. When none
 * does, the slot that runs through 4 PM (or else through 3 PM) is cut in two there, if both halves are long enough.
 */
function cutForOrder(slots: readonly Span[]): Span[] {
    const hasSlotStart = slots.some((slot) => slot.start === ORDER_END_EARLIEST || slot.start === ORDER_END_LATEST);
    for (const cut of [ORDER_END_LATEST, ORDER_END_EARLIEST]) {
        const slotIndex = slots.findIndex(
            (slot) => cut - slot.start >= SHORTEST_SLOT_MINUTES && slot.end - cut >= SHORTEST_SLOT_MINUTES
        );
        if (!hasSlotStart && slotIndex !== -1) {
            const slot = slots[slotIndex];
            const halves = [
                { start: slot.start, end: cut },
                { start: cut, end: slot.end },
            ];

            return [...slots.slice(0, slotIndex), ...halves, ...slots.slice(slotIndex + 1)];
        }
    }

    return [...slots];
}

/**
 * When whoever has the order is back in the zones: with the first slot that starts at 3 PM or later, or when their
 * shift ends if that comes first.
 */
function findOrderEnd(orderShift: Attendance, slots: readonly Span[]): number {
    const nextSlot = slots.find((slot) => slot.start >= ORDER_END_EARLIEST);

    return Math.min(nextSlot?.start ?? orderShift.end, orderShift.end);
}

/**
 * Who is in the zones during a time slot, in the order of their turns. Whoever has the order is not, for as long as
 * they have it.
 */
function listPresent({ technicianIds, attendances, order }: Team, slot: Span): Present {
    const isIn = (technicianId: number, isCounted: (attendance: Attendance) => boolean) =>
        attendances.some((attendance) => attendance.technicianId === technicianId && isCounted(attendance));
    const inZones = technicianIds.filter((id) => id !== order?.technicianId || !isOverlapping(order, slot));
    const whole = inZones.filter((id) => isIn(id, (attendance) => isCovering(attendance, slot)));
    const part = inZones.filter(
        (id) => !whole.includes(id) && isIn(id, (attendance) => isOverlapping(attendance, slot))
    );

    return { whole, part };
}

/**
 * Brings the slots down to the sheet's eight rows where it can, by joining two that follow each other. The two that
 * are joined are those where the fewest people come or go in between, and not the opening or the closing slot unless
 * nothing else can be joined. Two slots are not joined across the meal break, past three hours, or where the order
 * ends.
 */
function fitSlots(slots: readonly Span[], team: Team): Span[] {
    const listPeople = (slot: Span) => {
        const { whole, part } = listPresent(team, slot);

        return [...whole, ...part];
    };

    const fitted = [...slots];
    while (fitted.length > DEFAULT_TIME_SLOT_COUNT) {
        const joins = fitted.slice(0, -1).flatMap((slot, slotIndex) => {
            const nextSlot = fitted[slotIndex + 1];
            const joined = { start: slot.start, end: nextSlot.end };
            const isAllowed =
                slot.end === nextSlot.start &&
                joined.end - joined.start <= LONGEST_SLOT_MINUTES &&
                slot.end !== team.order?.end;
            if (!isAllowed) {
                return [];
            }

            // Someone in only one of the two slots would be on the board for time they are not there.
            const people = listPeople(slot);
            const nextPeople = listPeople(nextSlot);
            const leaving = people.filter((id) => !nextPeople.includes(id));
            const coming = nextPeople.filter((id) => !people.includes(id));
            const minutesAway =
                leaving.length * (nextSlot.end - nextSlot.start) + coming.length * (slot.end - slot.start);
            const isAtDayEdge = slotIndex === 0 || slotIndex + 1 === fitted.length - 1;

            return [{ slotIndex, joined, minutesAway, isAtDayEdge }];
        });
        if (joins.length === 0) {
            break;
        }

        const [best] = joins.sort(
            (a, b) =>
                Number(a.isAtDayEdge) - Number(b.isAtDayEdge) ||
                a.minutesAway - b.minutesAway ||
                a.joined.end - a.joined.start - (b.joined.end - b.joined.start)
        );
        fitted.splice(best.slotIndex, 2, best.joined);
    }

    return fitted;
}

/**
 * Puts everyone at a station in each time slot.
 *
 * The slots with the fewest people are given out first, because they leave the least choice: when two close, one has
 * the whole Green Zone and the other fills. The slots around them are then given out to fit, so nobody keeps a station
 * from one slot to the next where that can be helped.
 */
function fillSlots(slots: readonly Span[], team: Team): TimeSlot[] {
    const presents = slots.map((slot) => listPresent(team, slot));
    const countPeople = (slotIndex: number) => presents[slotIndex].whole.length + presents[slotIndex].part.length;
    const fewestFirst = slots.map((_slot, slotIndex) => slotIndex).sort((a, b) => countPeople(a) - countPeople(b));

    // Who has which role in each slot, once it is given out, and the minutes each technician has at each station.
    const rolesBySlot = slots.map(() => new Map<number, Role>());
    const minutesAt = new Map<number, Map<ZoneKey, number>>();

    // The role a technician has in the slot they work before a given one (step -1) or after it (step 1). Undefined
    // when there is no such slot, or it is not given out yet.
    const findNextRole = (technicianId: number, slotIndex: number, step: -1 | 1) => {
        for (let index = slotIndex + step; index >= 0 && index < slots.length; index += step) {
            const { whole, part } = presents[index];
            if (whole.includes(technicianId) || part.includes(technicianId)) {
                return rolesBySlot[index].get(technicianId);
            }
        }

        return undefined;
    };

    for (const slotIndex of fewestFirst) {
        const { whole, part } = presents[slotIndex];
        const roles = listRoles(countPeople(slotIndex));
        const countCost = (technicianId: number, role: Role) => {
            const minutes = role.map((zone) => minutesAt.get(technicianId)?.get(zone) ?? 0);
            const rolesAround = [findNextRole(technicianId, slotIndex, -1), findNextRole(technicianId, slotIndex, 1)];

            return sum(minutes) + sum(rolesAround.map((roleAround) => countRepeatCost(role, roleAround)));
        };

        // Those in for the whole slot take the stations that matter most. Someone in for a part of it takes what is
        // left, so a station that must be manned is not left empty while they are away.
        const holders = [
            ...assignRoles(whole, roles.slice(0, whole.length), countCost),
            ...assignRoles(part, roles.slice(whole.length), countCost),
        ];
        holders.forEach((technicianId, roleIndex) => {
            const role = roles[roleIndex];
            const minutes = minutesAt.get(technicianId) ?? new Map<ZoneKey, number>();
            for (const zone of role) {
                minutes.set(zone, (minutes.get(zone) ?? 0) + slots[slotIndex].end - slots[slotIndex].start);
            }
            minutesAt.set(technicianId, minutes);
            rolesBySlot[slotIndex].set(technicianId, role);
        });
    }

    return slots.map((slot, slotIndex) => {
        const assignments = Object.fromEntries(ZONES.map((zone) => [zone.key, [] as number[]])) as Record<
            ZoneKey,
            number[]
        >;

        // A Map keeps the order its entries were added in, which is the order of the roles: at the Out Window, the
        // one whose station it is comes before the one who is spare.
        for (const [technicianId, role] of rolesBySlot[slotIndex]) {
            for (const zone of role) {
                assignments[zone].push(technicianId);
            }
        }

        return { startTime: findTimeAt(slot.start), endTime: findEndTime(slot), assignments };
    });
}

/**
 * The time a slot is written as ending at. The slot before the meal break is written up to the end of the break (2 PM
 * for 1:30 PM), which takes less room on the sheet: everyone knows when the break is.
 */
function findEndTime(slot: Span): string {
    return findTimeAt(slot.end === MEAL.start ? MEAL.end : slot.end);
}

function sum(numbers: readonly number[]): number {
    return numbers.reduce((total, number) => total + number, 0);
}

/**
 * The roles to fill in a time slot, most important first, one for each technician in the zones.
 */
function listRoles(headCount: number): Role[] {
    if (headCount <= SMALL_TEAM_ROLES.length) {
        return SMALL_TEAM_ROLES.slice(0, headCount);
    }

    const roles = STATION_ROLES.slice(0, headCount);
    while (roles.length < headCount) {
        roles.push(SPARE_ROLE);
    }

    return roles;
}

/**
 * How much a role counts against a technician for the role they have in the slot before or after: the same station
 * again, or another station of the same zone. Nothing when they have no role then.
 */
function countRepeatCost(role: Role, roleAround: Role | undefined): number {
    if (!roleAround) {
        return 0;
    }

    const isSameStation = roleAround.some((zone) => role.includes(zone));
    const isSameZone = roleAround.some((zone) => findZoneGroup(zone) === findZoneGroup(role[0]));

    return (isSameStation ? SAME_STATION_COST : 0) + (isSameZone ? SAME_ZONE_COST : 0);
}

/**
 * Gives each role to one technician, at the lowest cost in all. It tries every way of doing so, and remembers the best
 * way to fill the roles that remain for each group of technicians still free, so no group is worked out twice.
 *
 * @param technicianIds as many technicians as there are roles
 * @returns who has each role, in the order of the roles
 */
function assignRoles(
    technicianIds: readonly number[],
    roles: readonly Role[],
    countCost: (technicianId: number, role: Role) => number
): number[] {
    const fillings = new Map<string, Filling>();

    const fillFrom = (roleIndex: number, freeIds: readonly number[]): Filling => {
        const key = freeIds.join(' ');
        let best = fillings.get(key);
        if (best || roleIndex === roles.length) {
            return best ?? { cost: 0, technicianIds: [] };
        }

        for (const technicianId of freeIds) {
            const rest = fillFrom(
                roleIndex + 1,
                freeIds.filter((id) => id !== technicianId)
            );
            const cost = countCost(technicianId, roles[roleIndex]) + rest.cost;
            if (!best || cost < best.cost) {
                best = { cost, technicianIds: [technicianId, ...rest.technicianIds] };
            }
        }
        best ??= { cost: 0, technicianIds: [] };
        fillings.set(key, best);

        return best;
    };

    return fillFrom(0, technicianIds).technicianIds;
}

/**
 * Who does the day's tasks:
 *
 * - the order's two tasks: whoever has the order;
 * - MQ: everyone who opens;
 * - PCP, TPR and Deletes: everyone in turn, so each has people from the morning through to closing;
 * - MSC: one opener, who is not on PCP where there is another;
 * - WCB/CMD: one morning person who is not on PCP, and does not open where there is another.
 */
function planTasks({ technicianIds, attendances, order }: Team, day: Span, clockFormat: ClockFormat): RotationTask[] {
    const findStart = (technicianId: number) => {
        const starts = attendances.filter((attendance) => attendance.technicianId === technicianId);

        return Math.min(...starts.map((attendance) => attendance.start));
    };

    // Earliest in first. Those who start together keep the order of their turns.
    const byStart = [...technicianIds].sort((a, b) => findStart(a) - findStart(b));
    const openers = byStart.filter((technicianId) => findStart(technicianId) === day.start);
    const orderTeam = order ? [order.technicianId] : [];

    const allDayTeams: number[][] = ALL_DAY_TASKS.map(() => []);
    byStart.forEach((technicianId, index) => allDayTeams[index % allDayTeams.length].push(technicianId));
    for (const [teamIndex, team] of allDayTeams.entries()) {
        // Fewer technicians than tasks: someone takes a second one.
        if (team.length === 0 && byStart.length > 0) {
            team.push(byStart[teamIndex % byStart.length]);
        }
    }

    // PCP is the first of the all-day tasks, so the earliest person in starts on it.
    const [pcpTeam] = allDayTeams;
    const isOffPcp = (technicianId: number) => !pcpTeam.includes(technicianId);

    // A task for one person goes to whoever has the fewest tasks so far, the first listed where several do.
    const taken = [...orderTeam, ...openers, ...allDayTeams.flat()];
    const pickLeastBusy = (candidates: readonly number[]) => {
        const countTasks = (technicianId: number) => taken.filter((id) => id === technicianId).length;
        const [leastBusy] = [...candidates].sort((a, b) => countTasks(a) - countTasks(b));
        const picked = candidates.length > 0 ? [leastBusy] : [];
        taken.push(...picked);

        return picked;
    };
    const oneOpenerTeam = pickLeastBusy([...openers.filter(isOffPcp), ...openers]);
    const morningPeople = byStart.filter((id) => findStart(id) < NOON && isOffPcp(id));
    const morningTeam = pickLeastBusy([...morningPeople.filter((id) => !openers.includes(id)), ...morningPeople]);

    const orderTime = order ? formatTimeRange(findTimeAt(order.start), findTimeAt(order.end), clockFormat, true) : '';

    return [
        ...ORDER_TASKS.map((what) => createTask(what, orderTime, orderTeam)),
        createTask(EVERY_OPENER_TASK, OPENING, openers),
        createTask(ONE_OPENER_TASK, OPENING, oneOpenerTeam),
        createTask(MORNING_TASK, MORNING, morningTeam),
        ...ALL_DAY_TASKS.map((what, taskIndex) => createTask(what, ALL_DAY, allDayTeams[taskIndex])),
    ];
}

/**
 * A task and who does it. With no one to do it, it has no "when" either.
 */
function createTask(what: string, when: string, technicianIds: readonly number[]): RotationTask {
    return { what, when: technicianIds.length > 0 ? when : '', technicianIds };
}
