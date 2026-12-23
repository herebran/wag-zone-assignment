/**
 * The day's rotation, worked out from who is scheduled: the board's time slots, who is at which station in each, and
 * who does the day's tasks (the notes). It fills the board in the way the owner's pharmacy does by hand:
 *
 * - The day runs from the hour the first technician is in to the hour the last one leaves, less lunch, and never past
 *   the pharmacy's opening hours.
 * - A time slot ends where someone comes in or leaves, and lasts one to three hours. Not every coming or going ends
 *   one: the day is cut the way that leaves the fewest technicians on a slot much shorter or longer than two hours,
 *   and whoever comes in or leaves during a slot is on it as an extra. The slot before lunch is written up to the end
 *   of lunch.
 * - The stations are filled in the order of their priority, as far as the technicians go round.
 * - Everyone moves from one slot to the next, so nobody spends the day at one station.
 * - Whoever has the delivery stays out of the zones until it is due: one of those who come in when its shift starts, or
 *   of those in by then, as the pharmacy's settings say.
 *
 * When lunch is, which shift has the delivery and when it is due, and what is written for each task, are the pharmacy's
 * own: its settings' autogeneration configuration.
 */
import { differenceInCalendarDays } from 'date-fns';
import { castDraft, produce } from 'immer';
import { createTimeSlot, DEFAULT_TIME_SLOT_COUNT } from '@/lib/board';
import { parseIsoDate } from '@/lib/dates';
import type {
    AutogenerationSettings,
    Board,
    ClockFormat,
    TaskAssignee,
    TaskName,
    TimeSlot,
    ZoneKey,
} from '@/lib/records';
import { findTime, findTimeAt, formatShortTime, MINUTES_PER_HOUR } from '@/lib/times';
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
    what: TaskName;
    when: string;
    technicianIds: readonly number[];

    /** True for a task that goes to everyone, written "All". It has no names then. */
    isForEveryone: boolean;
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

    /** The pharmacy's lunch, its delivery, and when its tasks are due. */
    autogeneration: AutogenerationSettings;

    /**
     * When the pharmacy opens and closes by its settings, in minutes since the midnight that starts the day. The day's
     * board starts no sooner and ends no later, whoever is in.
     */
    openingMinutes: number;
    closingMinutes: number;
}

/**
 * What a day's hours are worked out from, beside its shifts.
 */
export type DayOptions = Pick<RotationOptions, 'autogeneration' | 'openingMinutes' | 'closingMinutes'>;

/**
 * The hours a day's board runs, from the shifts and the pharmacy's opening hours.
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
 * The pharmacy's own times of the day.
 */
interface DayTimes {
    /** Undefined for a pharmacy that does not close for lunch. */
    lunch: Span | undefined;

    /** From when the shift in charge of the delivery starts to when it is due. Undefined when no technician has it. */
    delivery: Span | undefined;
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

    /** Whoever has the delivery, for as long as they have it. Undefined on a day nobody has it. */
    delivery: Attendance | undefined;

    /** When each technician is in the zones: their attendance, less the delivery for whoever has it. */
    zoneTimes: readonly Attendance[];
}

/**
 * A day's team and its time slots.
 */
interface DayPlan {
    team: Team;
    slots: readonly Span[];
}

/**
 * A way to cut the day, or a part of it, into time slots, and what it costs.
 */
interface SlotPlan {
    slots: readonly Span[];
    cost: number;
}

/**
 * A time that a time slot must start at, or must not.
 */
interface CutRule {
    time: number;
    isCut: boolean;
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

/** A time slot lasts one to three hours, and two where it can. */
const SHORTEST_SLOT_MINUTES = 60;
const LONGEST_SLOT_MINUTES = 180;
const USUAL_SLOT_MINUTES = 120;

/**
 * What a way of cutting the day into time slots costs, so that the least costly is taken. A slot of the usual two hours
 * costs nothing. A shorter one costs each technician on it for every minute it is short, and a longer one a little less
 * for every minute over: three hours at a station are better than one hour and a move. A technician on a slot's row
 * while not in costs little, enough to choose between two ways that are otherwise as good.
 */
const SHORT_MINUTE_COST = 20;
const LONG_MINUTE_COST = 18;
const AWAY_MINUTE_COST = 1;

/**
 * Someone in for a part of a slot only is an extra on it, and the slot starts and ends where someone comes in or
 * leaves. A slot that is not so costs more than a whole day's slots, and a row more than the sheet has costs more
 * again: such a slot is only made to keep the day to the sheet's rows.
 */
const LAST_RESORT_COST = 1_000_000;
const EXTRA_ROW_COST = 100_000_000;

/**
 * One of those on the shift in charge of the delivery has it, or of those in by then where the pharmacy's settings let
 * an earlier shift have it. They are back in the zones when it is due, or an hour sooner on a day when someone else
 * comes in or leaves then and a time slot starts with it: at 4 PM, or at 3 PM, for the owner's pharmacy.
 */
const DELIVERY_EARLY_MINUTES = 60;

/** Someone who starts before noon is a morning person. */
const NOON = 12 * MINUTES_PER_HOUR;

/** With one technician, they have the whole Green Zone. With two, the other fills. */
const SMALL_TEAM_ROLES: readonly Role[] = [['outWindow', 'driveThru'], ['fill1']];

/** From three technicians on, one at each of the stations that are always manned. */
const STATION_ROLES: readonly Role[] = [['outWindow'], ['driveThru'], ['fill1']];

/**
 * Where the technicians beyond those go, in this order. The Yellow Zone is there to support, so it comes before a
 * second one who fills. The third is at the Out Window beside the one already there.
 */
const EXTRA_ROLES: readonly Role[] = [['yellow'], ['fill2'], ['outWindow']];

/** Where anyone after that goes: the Yellow Zone. */
const SPARE_ROLE: Role = ['yellow'];

/**
 * How much a role counts against a technician. A station they have in the slot before or after counts most, then a
 * station of the zone they are in then, then each minute they spend at the station in the rest of the day.
 */
const SAME_STATION_COST = 1000;
const SAME_ZONE_COST = 200;

/**
 * The tasks, by their names on the sheet, in the order they are given out. When each is due and who it goes to are in
 * the pharmacy's settings.
 */
export const GENERATED_TASKS: readonly TaskName[] = [
    'Exception counts',
    'OOS/PFL',
    'MQ',
    'MSC',
    'WCB/CMD',
    'PCP',
    'TPR',
    'Deletes',
];

/** How many technicians a task set to a number of them goes to. */
const TECHNICIAN_COUNTS: Partial<Record<TaskAssignee, number>> = {
    oneTechnician: 1,
    twoTechnicians: 2,
    threeTechnicians: 3,
};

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
                note.isForEveryone = task.isForEveryone;
            }
        }
    });

    // A board that already says all this is returned as it was, like any change that changes nothing.
    return JSON.stringify(filled) === JSON.stringify(board) ? board : filled;
}

/**
 * The hours a day's board runs: from the first hour a technician is in for, to the last hour one is still there, within
 * the pharmacy's opening hours. Openers come in a little early (8:45 for 9:00), so the day starts the hour after they
 * arrive. Null when that leaves no hour.
 */
export function findDayHours(shifts: readonly ShiftTimes[], options: DayOptions): DayHours | null {
    const day = findDay(shifts, readDayTimes(options.autogeneration).lunch, options);

    return day ? { openTime: findTimeAt(day.start), closeTime: findTimeAt(day.end) } : null;
}

/**
 * Works out the day's rotation. Null when nobody is scheduled for as long as a time slot.
 */
export function planRotation(shifts: readonly WorkShift[], options: RotationOptions): Rotation | null {
    const times = readDayTimes(options.autogeneration);
    const day = findDay(shifts, times.lunch, options);
    if (!day) {
        return null;
    }

    const openStretches = listOpenStretches(day, times.lunch);
    const slotEdges = listSlotEdges(openStretches);
    const attendances = listAttendances(shifts, slotEdges);
    if (attendances.length === 0) {
        return null;
    }

    const turns = listTurns(attendances, options.boardDate);
    const delivery = findDelivery(times.delivery, slotEdges);
    const earlierDeliveryIds = listEarlierDeliveryTechnicians(shifts, times.delivery, options.autogeneration);
    const deliveryShift =
        delivery && findDeliveryShift(turns, attendances, delivery, earlierDeliveryIds, options.boardDate);
    const { team, slots } = planDay(openStretches, turns, attendances, delivery, deliveryShift);

    return {
        timeSlots: fillSlots(slots, team, times.lunch),
        tasks: planTasks(team, day, options),
    };
}

/**
 * The pharmacy's lunch and its delivery, in minutes. One that is turned off, or whose times are the wrong way round, is
 * left out.
 */
function readDayTimes(autogeneration: AutogenerationSettings): DayTimes {
    const lunch = { start: readMinutes(autogeneration.lunchStartTime), end: readMinutes(autogeneration.lunchEndTime) };
    const delivery = {
        start: readMinutes(autogeneration.deliveryStartTime),
        end: readMinutes(autogeneration.deliveryEndTime),
    };

    return {
        lunch: autogeneration.hasLunch && lunch.end > lunch.start ? lunch : undefined,
        delivery: autogeneration.hasDelivery && delivery.end > delivery.start ? delivery : undefined,
    };
}

/**
 * Who can have the delivery where the pharmacy's settings let an earlier shift have it: those in by the time its shift
 * starts and still in when it is due. Their shifts' own times count, so someone in at 12:30 cannot have a delivery from
 * noon, though the board may count them from noon. Empty when the settings do not let them, or nobody is.
 */
function listEarlierDeliveryTechnicians(
    shifts: readonly WorkShift[],
    delivery: Span | undefined,
    autogeneration: AutogenerationSettings
): Set<number> {
    if (!delivery || !autogeneration.canEarlierShiftsTakeDelivery) {
        return new Set();
    }

    const isInForDelivery = (shift: WorkShift) =>
        readMinutes(shift.startTime) <= delivery.start && readMinutes(shift.endTime) >= delivery.end;

    return new Set(shifts.filter(isInForDelivery).map((shift) => shift.technicianId));
}

/**
 * The delivery, counted from a time a slot can start at, as the shift in charge of it is. Undefined when that shift
 * starts outside the day, or when that leaves none of it.
 */
function findDelivery(delivery: Span | undefined, slotEdges: readonly number[]): Span | undefined {
    if (!delivery || delivery.start < slotEdges[0] || delivery.start > slotEdges[slotEdges.length - 1]) {
        return undefined;
    }

    const start = findNearest(slotEdges, delivery.start, 'later');

    return delivery.end > start ? { start, end: delivery.end } : undefined;
}

/**
 * The day, from the first hour a technician is in for to the last hour one is still there. Undefined when that leaves
 * no room for a time slot.
 */
function findDay(
    shifts: readonly ShiftTimes[],
    lunch: Span | undefined,
    { openingMinutes, closingMinutes }: DayOptions
): Span | undefined {
    if (shifts.length === 0) {
        return undefined;
    }

    // Someone in before the pharmacy opens, or still in after it closes, does not make the day longer.
    const firstStart = Math.min(...shifts.map((shift) => readMinutes(shift.startTime)));
    const lastEnd = Math.max(...shifts.map((shift) => readMinutes(shift.endTime)));
    const day = {
        start: Math.max(Math.ceil(firstStart / MINUTES_PER_HOUR) * MINUTES_PER_HOUR, openingMinutes),
        end: Math.min(Math.floor(lastEnd / MINUTES_PER_HOUR) * MINUTES_PER_HOUR, closingMinutes),
    };

    return listOpenStretches(day, lunch).length > 0 ? day : undefined;
}

function readMinutes(time: string): number {
    return findTime(time)?.minutes ?? 0;
}

/**
 * The parts of the day the pharmacy is open: before lunch and after it, or the whole day when it does not close. A
 * part too short for a time slot is left out.
 */
function listOpenStretches(day: Span, lunch: Span | undefined): Span[] {
    if (!lunch) {
        return [day];
    }

    const beforeLunch = { start: day.start, end: Math.min(day.end, lunch.start) };
    const afterLunch = { start: Math.max(day.start, lunch.end), end: day.end };

    return [beforeLunch, afterLunch].filter((stretch) => stretch.end - stretch.start >= SHORTEST_SLOT_MINUTES);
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
 * The shift of whoever has the delivery. Undefined when nobody can have it.
 *
 * @param technicianIds the day's turns. The first in turn of those who start when the delivery does has it.
 * @param earlierTechnicianIds those in by the time the delivery starts who can have it, where the settings say so.
 * Where there are any, they take it in turns of their own, one day each.
 */
function findDeliveryShift(
    technicianIds: readonly number[],
    attendances: readonly Attendance[],
    delivery: Span,
    earlierTechnicianIds: ReadonlySet<number>,
    boardDate: string
): Attendance | undefined {
    // Each one's own turn, so that it does not fall most days to whoever comes after those who cannot have it.
    const earlierShifts = attendances.filter(
        (attendance) =>
            earlierTechnicianIds.has(attendance.technicianId) &&
            attendance.start <= delivery.start &&
            attendance.end > delivery.start
    );
    if (earlierShifts.length > 0) {
        const [firstInTurn] = listTurns(earlierShifts, boardDate);

        return earlierShifts.find((attendance) => attendance.technicianId === firstInTurn);
    }

    const shifts = attendances.filter((attendance) => attendance.start === delivery.start);
    const technicianId = technicianIds.find((id) => shifts.some((attendance) => attendance.technicianId === id));

    return shifts.find((attendance) => attendance.technicianId === technicianId);
}

/**
 * The day's team and its time slots. Whoever has the delivery is back in the zones when it is due, or an hour sooner
 * with a slot that starts then: on a day when someone else comes in or leaves at that hour both are tried, and the less
 * costly day is taken.
 */
function planDay(
    openStretches: readonly Span[],
    technicianIds: readonly number[],
    attendances: readonly Attendance[],
    delivery: Span | undefined,
    deliveryShift: Attendance | undefined
): DayPlan {
    if (!delivery || !deliveryShift) {
        const team: Team = { technicianIds, attendances, delivery: undefined, zoneTimes: attendances };

        return { team, slots: planSlots(openStretches, team, undefined, delivery?.start)?.slots ?? openStretches };
    }

    // Whoever has the delivery leaves the zones when it starts. Someone who came in earlier is in the zones before.
    const createTeam = (deliveryEnd: number): Team => {
        const ownDelivery = { ...deliveryShift, start: delivery.start, end: Math.min(deliveryEnd, deliveryShift.end) };
        const zoneTimes = attendances
            .flatMap((attendance) =>
                attendance === deliveryShift
                    ? [
                          { ...attendance, end: ownDelivery.start },
                          { ...attendance, start: ownDelivery.end },
                      ]
                    : [attendance]
            )
            .filter((time) => time.end > time.start);

        return { technicianIds, attendances, delivery: ownDelivery, zoneTimes };
    };

    // Whoever has the delivery comes back into the zones, unless they go home first. A slot starts an hour before
    // it is due when they are back then, and only then. A delivery of an hour leaves no hour to be back sooner.
    const earlyEnd = delivery.end - DELIVERY_EARLY_MINUTES;
    const isBackInZones = earlyEnd > delivery.start && deliveryShift.end > earlyEnd;
    const isChangeAtEarlyEnd = attendances.some(
        (attendance) => attendance !== deliveryShift && (attendance.start === earlyEnd || attendance.end === earlyEnd)
    );
    const lateTeam = createTeam(delivery.end);
    const ways: { team: Team; cutRule: CutRule | undefined }[] = [
        { team: lateTeam, cutRule: isBackInZones ? { time: earlyEnd, isCut: false } : undefined },
    ];
    if (isBackInZones && isChangeAtEarlyEnd) {
        ways.push({ team: createTeam(earlyEnd), cutRule: { time: earlyEnd, isCut: true } });
    }

    let best: (DayPlan & { cost: number }) | undefined;
    for (const { team, cutRule } of ways) {
        const plan = planSlots(openStretches, team, cutRule, delivery.start);
        if (plan && (!best || plan.cost < best.cost)) {
            best = { team, slots: plan.slots, cost: plan.cost };
        }
    }

    // A stretch can always be cut hour by hour, so one of the ways always has a plan.
    return best ?? { team: lateTeam, slots: openStretches };
}

/**
 * Cuts the open stretches into time slots, the least costly way that is allowed, with no more rows than the sheet has
 * where that can be. Undefined when no way is allowed.
 *
 * @param deliveryStart when the delivery starts, whether or not someone has it. Undefined with no delivery.
 */
function planSlots(
    openStretches: readonly Span[],
    team: Team,
    cutRule: CutRule | undefined,
    deliveryStart: number | undefined
): SlotPlan | undefined {
    // Where someone comes in or leaves, the delivery's end among them, where the pharmacy opens and closes, and when
    // the delivery starts.
    const changes = new Set(
        [...team.attendances, ...team.zoneTimes, ...openStretches].flatMap((span) => [span.start, span.end])
    );
    if (deliveryStart !== undefined) {
        changes.add(deliveryStart);
    }

    // The best plans for the stretches so far, by how many slots they make.
    let plans = new Map<number, SlotPlan>([[0, { slots: [], cost: 0 }]]);
    for (const stretch of openStretches) {
        const stretchPlans = planStretch(stretch, team, changes, cutRule);
        const longerPlans = new Map<number, SlotPlan>();
        for (const [count, plan] of plans) {
            for (const [stretchCount, stretchPlan] of stretchPlans) {
                keepBetter(longerPlans, count + stretchCount, {
                    slots: [...plan.slots, ...stretchPlan.slots],
                    cost: plan.cost + stretchPlan.cost,
                });
            }
        }
        plans = longerPlans;
    }

    // Fewest slots first, so of two plans that cost the same the shorter board is taken.
    let best: SlotPlan | undefined;
    for (const [count, plan] of [...plans].sort(([count], [otherCount]) => count - otherCount)) {
        const cost = plan.cost + Math.max(0, count - DEFAULT_TIME_SLOT_COUNT) * EXTRA_ROW_COST;
        if (!best || cost < best.cost) {
            best = { slots: plan.slots, cost };
        }
    }

    return best;
}

/**
 * The least costly ways to cut one open stretch into time slots, by how many slots they make. Each is built up from the
 * best ways to cut the stretch up to an earlier time, so no way is worked out twice.
 */
function planStretch(
    stretch: Span,
    team: Team,
    changes: ReadonlySet<number>,
    cutRule: CutRule | undefined
): Map<number, SlotPlan> {
    const times = listSlotEdges([stretch]);
    const plansTo = times.map(() => new Map<number, SlotPlan>());
    plansTo[0].set(0, { slots: [], cost: 0 });

    for (let endIndex = 1; endIndex < times.length; endIndex++) {
        const isCutForbidden = cutRule?.isCut === false && cutRule.time === times[endIndex];
        if (isCutForbidden && endIndex < times.length - 1) {
            continue;
        }

        // Earliest start first: of two plans that cost the same, the one whose last slot is longer is kept.
        for (let startIndex = 0; startIndex < endIndex; startIndex++) {
            const slot = { start: times[startIndex], end: times[endIndex] };
            const cost = countSlotCost(slot, team, changes, cutRule);
            if (cost === undefined) {
                continue;
            }

            for (const [count, plan] of plansTo[startIndex]) {
                keepBetter(plansTo[endIndex], count + 1, { slots: [...plan.slots, slot], cost: plan.cost + cost });
            }
        }
    }

    return plansTo[times.length - 1];
}

/**
 * Keeps a plan as the best with its number of slots, unless one that costs no more is kept already.
 */
function keepBetter(plans: Map<number, SlotPlan>, count: number, plan: SlotPlan): void {
    const best = plans.get(count);
    if (!best || plan.cost < best.cost) {
        plans.set(count, plan);
    }
}

/**
 * What a time slot costs. Undefined when it is not allowed: one shorter than an hour or longer than three, or one that
 * runs through a time a slot has to start at.
 *
 * @param changes the times a slot that someone is on for a part only starts and ends at
 */
function countSlotCost(
    slot: Span,
    team: Team,
    changes: ReadonlySet<number>,
    cutRule: CutRule | undefined
): number | undefined {
    const minutes = slot.end - slot.start;
    const isCutInside = cutRule?.isCut === true && cutRule.time > slot.start && cutRule.time < slot.end;
    if (minutes < SHORTEST_SLOT_MINUTES || minutes > LONGEST_SLOT_MINUTES || isCutInside) {
        return undefined;
    }

    // The stations are manned by those in for the whole slot, so that none is empty while someone is away.
    const { whole, part } = listPresent(team, slot);
    const isAtChanges = changes.has(slot.start) && changes.has(slot.end);
    const isLastResort = part.length > 0 && (whole.length < STATION_ROLES.length || !isAtChanges);

    const minuteCost =
        minutes < USUAL_SLOT_MINUTES
            ? (USUAL_SLOT_MINUTES - minutes) * SHORT_MINUTE_COST
            : (minutes - USUAL_SLOT_MINUTES) * LONG_MINUTE_COST;
    const minutesAway = sum(part.map((technicianId) => minutes - countMinutesIn(team, technicianId, slot)));

    return (
        (whole.length + part.length) * minuteCost +
        minutesAway * AWAY_MINUTE_COST +
        (isLastResort ? LAST_RESORT_COST : 0)
    );
}

/**
 * The minutes of a time slot a technician is in the zones for.
 */
function countMinutesIn({ zoneTimes }: Team, technicianId: number, slot: Span): number {
    const ownTimes = zoneTimes.filter((time) => time.technicianId === technicianId);

    return sum(ownTimes.map((time) => Math.max(0, Math.min(time.end, slot.end) - Math.max(time.start, slot.start))));
}

/**
 * Who is in the zones during a time slot, in the order of their turns: for all of it, or for a part of it only.
 */
function listPresent({ technicianIds, zoneTimes }: Team, slot: Span): Present {
    const isIn = (technicianId: number, isCounted: (time: Attendance) => boolean) =>
        zoneTimes.some((time) => time.technicianId === technicianId && isCounted(time));
    const whole = technicianIds.filter((id) => isIn(id, (time) => isCovering(time, slot)));
    const part = technicianIds.filter((id) => !whole.includes(id) && isIn(id, (time) => isOverlapping(time, slot)));

    return { whole, part };
}

/**
 * Puts everyone at a station in each time slot.
 *
 * The slots with the fewest people are given out first, because they leave the least choice: when two close, one has
 * the whole Green Zone and the other fills. The slots around them are then given out to fit, so nobody keeps a station
 * from one slot to the next where that can be helped.
 */
function fillSlots(slots: readonly Span[], team: Team, lunch: Span | undefined): TimeSlot[] {
    const presents = slots.map((slot) => listPresent(team, slot));
    const countPeople = (slotIndex: number) => presents[slotIndex].whole.length + presents[slotIndex].part.length;
    const fewestFirst = slots.map((_slot, slotIndex) => slotIndex).sort((a, b) => countPeople(a) - countPeople(b));

    // The roles of each slot, most important first, and which of them each technician has once it is given out. Then
    // the minutes each technician has at each station.
    const rolesBySlot = slots.map((_slot, slotIndex) => listRoles(countPeople(slotIndex)));
    const roleIndexesBySlot = slots.map(() => new Map<number, number>());
    const minutesAt = new Map<number, Map<ZoneKey, number>>();

    // The role a technician has in the slot they work before a given one (step -1) or after it (step 1). Undefined
    // when there is no such slot, or it is not given out yet.
    const findNextRole = (technicianId: number, slotIndex: number, step: -1 | 1) => {
        for (let index = slotIndex + step; index >= 0 && index < slots.length; index += step) {
            const { whole, part } = presents[index];
            if (whole.includes(technicianId) || part.includes(technicianId)) {
                const roleIndex = roleIndexesBySlot[index].get(technicianId);

                return roleIndex === undefined ? undefined : rolesBySlot[index][roleIndex];
            }
        }

        return undefined;
    };

    // Gives some of a slot's technicians one role each, from a given role on.
    const giveOut = (slotIndex: number, technicianIds: readonly number[], firstRoleIndex: number) => {
        const roles = rolesBySlot[slotIndex].slice(firstRoleIndex, firstRoleIndex + technicianIds.length);
        const countCost = (technicianId: number, role: Role) => {
            const minutes = role.map((zone) => minutesAt.get(technicianId)?.get(zone) ?? 0);
            const rolesAround = [findNextRole(technicianId, slotIndex, -1), findNextRole(technicianId, slotIndex, 1)];

            return sum(minutes) + sum(rolesAround.map((roleAround) => countRepeatCost(role, roleAround)));
        };

        assignRoles(technicianIds, roles, countCost).forEach((technicianId, index) => {
            const minutes = minutesAt.get(technicianId) ?? new Map<ZoneKey, number>();
            for (const zone of roles[index]) {
                minutes.set(zone, (minutes.get(zone) ?? 0) + slots[slotIndex].end - slots[slotIndex].start);
            }
            minutesAt.set(technicianId, minutes);
            roleIndexesBySlot[slotIndex].set(technicianId, firstRoleIndex + index);
        });
    };

    // Those in for a whole slot take the stations that matter most. Someone in for a part of it takes what is left,
    // so a station that must be manned is not left empty while they are away. That leaves them no choice, so theirs
    // are given out before anyone else's, and the slots around are given out to fit.
    for (const slotIndex of fewestFirst) {
        giveOut(slotIndex, presents[slotIndex].part, presents[slotIndex].whole.length);
    }
    for (const slotIndex of fewestFirst) {
        giveOut(slotIndex, presents[slotIndex].whole, 0);
    }

    return slots.map((slot, slotIndex) => {
        const assignments = Object.fromEntries(ZONES.map((zone) => [zone.key, [] as number[]])) as Record<
            ZoneKey,
            number[]
        >;

        // In the order of the roles: at the Out Window, the one whose station it is comes before the extra.
        const byRole = [...roleIndexesBySlot[slotIndex]].sort(
            ([, roleIndex], [, otherIndex]) => roleIndex - otherIndex
        );
        for (const [technicianId, roleIndex] of byRole) {
            for (const zone of rolesBySlot[slotIndex][roleIndex]) {
                assignments[zone].push(technicianId);
            }
        }

        return { startTime: findTimeAt(slot.start), endTime: findEndTime(slot, lunch), assignments };
    });
}

/**
 * The time a slot is written as ending at. The slot before lunch is written up to the end of lunch (2 PM for 1:30 PM),
 * which takes less room on the sheet: everyone knows when lunch is.
 */
function findEndTime(slot: Span, lunch: Span | undefined): string {
    return findTimeAt(lunch && slot.end === lunch.start ? lunch.end : slot.end);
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

    const roles = [...STATION_ROLES, ...EXTRA_ROLES].slice(0, headCount);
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
 * Who does the day's tasks, as the pharmacy's settings say, and what is written under "When" for each. By default:
 *
 * - the delivery's two tasks: whoever has the delivery;
 * - MQ: everyone who opens;
 * - MSC: one opener;
 * - WCB/CMD: one morning person, who does not open where there is another;
 * - PCP: everyone, written "All";
 * - TPR and Deletes: split across the technicians, each having one of them, so each task has people from the
 *   morning through to closing.
 *
 * Any task can go to any of those or to one to three technicians spread over the day. Where PCP is split across the
 * technicians with other tasks, MSC and WCB/CMD go to someone not on it where they can. Under "When" each gets the
 * time it is due on the day, or the pharmacy's own text, as its settings say.
 */
function planTasks(
    { technicianIds, attendances, delivery }: Team,
    day: Span,
    { clockFormat, autogeneration }: RotationOptions
): RotationTask[] {
    const findStart = (technicianId: number) => {
        const starts = attendances.filter((attendance) => attendance.technicianId === technicianId);

        return Math.min(...starts.map((attendance) => attendance.start));
    };

    // Earliest in first. Those who start together keep the order of their turns.
    const byStart = [...technicianIds].sort((a, b) => findStart(a) - findStart(b));
    const openers = byStart.filter((technicianId) => findStart(technicianId) === day.start);
    const deliveryTeam = delivery ? [delivery.technicianId] : [];

    const { assignees } = autogeneration;
    const sharedTasks = GENERATED_TASKS.filter((what) => assignees[what] === 'shared');
    const sharedTeams: number[][] = sharedTasks.map(() => []);
    if (sharedTeams.length > 0) {
        byStart.forEach((technicianId, index) => sharedTeams[index % sharedTeams.length].push(technicianId));
    }
    for (const [teamIndex, team] of sharedTeams.entries()) {
        // Fewer technicians than tasks: someone takes a second one.
        if (team.length === 0 && byStart.length > 0) {
            team.push(byStart[teamIndex % byStart.length]);
        }
    }

    // PCP comes before the other shared tasks, so the earliest person in starts on it. Nobody is on it this way when
    // it is not shared with another task: then it is everyone's, or someone's picked as for any other task.
    const pcpTeam = sharedTasks.length > 1 ? (sharedTeams[sharedTasks.indexOf('PCP')] ?? []) : [];
    const isOffPcp = (technicianId: number) => !pcpTeam.includes(technicianId);
    const morningPeople = byStart.filter((id) => findStart(id) < NOON && isOffPcp(id));

    // A task for one person goes to whoever has the fewest tasks so far, the first listed where several do.
    const taken = [...deliveryTeam, ...openers, ...sharedTeams.flat()];
    const pickLeastBusy = (candidates: readonly number[]) => {
        const countTasks = (technicianId: number) => taken.filter((id) => id === technicianId).length;
        const [leastBusy] = [...candidates].sort((a, b) => countTasks(a) - countTasks(b));
        const picked = candidates.length > 0 ? [leastBusy] : [];
        taken.push(...picked);

        return picked;
    };

    // A number of technicians: the day cut into that many parts, earliest in to latest, and one from each.
    const pickSpread = (count: number) => {
        const partCount = Math.min(count, byStart.length);
        const findEdge = (partIndex: number) => Math.floor((partIndex * byStart.length) / partCount);
        const parts = Array.from({ length: partCount }, (_, partIndex) =>
            byStart.slice(findEdge(partIndex), findEdge(partIndex + 1))
        );

        return parts.flatMap((part) => pickLeastBusy(part));
    };

    const findTeam = (what: TaskName): readonly number[] => {
        const assignee = assignees[what];
        switch (assignee) {
            case 'delivery':
                return deliveryTeam;
            case 'openers':
                return openers;
            case 'oneOpener':
                return pickLeastBusy([...openers.filter(isOffPcp), ...openers]);
            case 'morning':
                return pickLeastBusy([...morningPeople.filter((id) => !openers.includes(id)), ...morningPeople]);
            case 'shared':
                return sharedTeams[sharedTasks.indexOf(what)];
            default:
                return pickSpread(TECHNICIAN_COUNTS[assignee] ?? 0);
        }
    };

    const formatDue = (minutes: number) => formatShortTime(findTimeAt(minutes), clockFormat);

    // What each task gets under "When": the time it is due on this day, or the pharmacy's own text. A task due with
    // the delivery is due when whoever has it is done with it. Closing is when the day ends: when the pharmacy closes,
    // or when the last technician leaves where that is sooner. A task is never due before the day starts.
    const findWhen = (what: TaskName) => {
        const settings = autogeneration.tasks[what];
        switch (settings.due) {
            case 'delivery':
                return delivery ? formatDue(delivery.end) : '';
            case 'closing':
                return formatDue(Math.max(day.start, day.end - settings.minutesBeforeClosing));
            default:
                return settings.when.trim();
        }
    };

    return GENERATED_TASKS.map((what) =>
        assignees[what] === 'everyone'
            ? { what, when: findWhen(what), technicianIds: [], isForEveryone: true }
            : createTask(what, findWhen(what), findTeam(what))
    );
}

/**
 * A task and who does it. With no one to do it, it has no "when" either.
 */
function createTask(what: TaskName, when: string, technicianIds: readonly number[]): RotationTask {
    return { what, when: technicianIds.length > 0 ? when : '', technicianIds, isForEveryone: false };
}
