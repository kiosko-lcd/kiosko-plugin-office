/**
 * Where everyone is, in the coordinates of the office picture (1920×462,
 * the shape of a 1920×462 bar; the scene scales it to the tile).
 *
 * What a session does decides where its person is and how:
 *
 *   working        typing at their desk
 *   thinking       at their desk, hand on chin, a "…" bubble (a prompt just
 *                  in, the context being compacted: no tool running)
 *   stuck          slumped over their desk (working, but silent for half
 *                  the source's zombie time, or three failed commands in a row)
 *   permission     at your door, a sheet of paper in hand
 *   question       at your door, a hand up (a question for you)
 *   waiting        at your door, a hand up (waiting for your input)
 *   done, new      a coffee in the corner (finished its turn; just started)
 *
 * Your door is on the right (the glass office): the one waiting longest
 * stands next to it, the rest queue behind. Everyone keeps a desk while the
 * office has room for all, so a person going to your door leaves an empty
 * chair and the others don't move; with more sessions than desks, the
 * desks go to the ones at work, and what doesn't fit is a "+N".
 *
 * A session at its desk with subagents at work has interns by it: smaller
 * people (never its own), in front of its own desk and never past its ends,
 * as many as fit there (three at a desk, fewer at the meeting table), the
 * rest a "+N" on that desk.
 */
import { lookOf, typeOf, type AgentSetting } from './agents.ts';
import { MAX_INTERNS, subagentsOf } from './desk.ts';
import { hashString } from './hash.ts';
import { rankOf, type Rank } from './rank.ts';
import { assignPeople, byArrival, PEOPLE, type Staff } from './people.ts';
import type { SessionView } from './types.ts';

export const WORLD = { w: 1920, h: 462 } as const;
/** Where feet are. */
export const FLOOR = 380;
/** Six desks, then two seats at the meeting table. */
export const SEATS = [533, 638, 741, 844, 948, 1051, 1198, 1262] as const;
/** Your door first, the queue behind it. */
export const DOOR = [1572, 1506, 1440, 1374, 1308] as const;
/** In high definition the meeting table is a little wider, its last seat faces left, and the queue stands further apart. */
export const SEATS_HD = [533, 638, 741, 844, 948, 1051, 1172, 1292] as const;
export const DOOR_HD = [1572, 1514, 1456, 1398, 1340] as const;
/** The coffee corner, on the left. */
export const COFFEE = [158, 212, 266] as const;
/** The way out (and in): the door by the filing cabinets. */
export const EXIT = 330;
/** Where "+N" goes for each place. */
export const OVERFLOW_AT = { desk: 1120, door: 1250, coffee: 300 } as const;
/** Where the server rack's lights are. */
export const RACK = { x: 1314, y: 204, w: 58, h: 62 } as const;
/** Your name plate, on the glass office. */
export const PLATE = { x: 1752, y: 120 } as const;

export const POSE = { typing: 0, thinking: 1, paper: 2, hand: 3, coffee: 4, slumped: 5, phone: 6, seated: 7 } as const;
export type Pose = (typeof POSE)[keyof typeof POSE];
/** Poses that sit (the person brings their chair). */
export const SITTING: ReadonlySet<number> = new Set([POSE.typing, POSE.thinking, POSE.slumped, POSE.phone, POSE.seated]);
/** Your seat in your glass office: the chair behind its desk (you face the desk, to the left). */
export const BOSS = { x: 1806 } as const;
/** Where the coffee pot is, on the coffee corner's counter: under the espresso machine. */
export const POT = { x: 50, bottom: 311 } as const;
/** Your glass office's room (its lights), and the glass door. */
export const GLASS = { x: 1676, y: 92, w: 244, h: 296 } as const;
export const GLASS_DOOR = { x: 1596, y: 168, w: 74, h: 216 } as const;
/** The meeting table: where Friday's pizza goes (its left end, clear of the two seats' people as far as it can). */
export const PIZZA_AT = { x: 1166, top: 327 } as const;

export type Activity = 'typing' | 'thinking' | 'stuck' | 'permission' | 'question' | 'waiting' | 'done' | 'new';
export type Place = 'desk' | 'door' | 'coffee';

const POSE_OF: Record<Activity, Pose> = {
  typing: POSE.typing,
  thinking: POSE.thinking,
  stuck: POSE.slumped,
  permission: POSE.paper,
  question: POSE.hand,
  waiting: POSE.hand,
  done: POSE.coffee,
  new: POSE.coffee,
};

export const PLACE_OF: Record<Activity, Place> = {
  typing: 'desk',
  thinking: 'desk',
  stuck: 'desk',
  permission: 'door',
  question: 'door',
  waiting: 'door',
  done: 'coffee',
  new: 'coffee',
};

/** Events in which a tool is running: anything else while working is thinking. */
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'BeforeTool', 'AfterTool']);
/** A permission prompt that is really a question for you. */
const QUESTION = /^(AskUserQuestion|ask_user|ask_followup_question|question)\b|elicitation/i;
/** Three failed commands in a row: stuck, whatever the clock says. */
export const STUCK_STREAK = 3;

/** What a session is doing, as the office shows it. */
export function activityOf(s: Pick<SessionView, 'state' | 'detail' | 'event' | 'updated' | 'failStreak'>, now: number, zombieMs: number): Activity {
  switch (s.state) {
    case 'permission':
      return QUESTION.test(s.detail ?? '') ? 'question' : 'permission';
    case 'waiting':
      return 'waiting';
    case 'ready':
      return 'done';
    case 'idle':
      return 'new';
    default: {
      if (now - (s.updated ?? now) > zombieMs / 2 || (s.failStreak ?? 0) >= STUCK_STREAK) return 'stuck';
      return TOOL_EVENTS.has(s.event ?? '') ? 'typing' : 'thinking';
    }
  }
}

/** Claims on you: they go to your door and their labels are amber. */
export function claims(a: Activity): boolean {
  return PLACE_OF[a] === 'door';
}

export interface Actor {
  id: string;
  session: SessionView;
  type: string;
  activity: Activity;
  place: Place;
  /** Its spot's index among its place's (seat, place in the queue, spot at the coffee). */
  slot: number;
  /** The building's floor it is on, 0 the ground one (see building.ts). */
  floor: number;
  /** Feet, centre: x in the office picture. */
  x: number;
  pose: Pose;
  /** Index in `PEOPLE`. */
  person: number;
  claim: boolean;
  /** By its model: a halo (senior), a trainee's lanyard (junior), or nothing. */
  rank: Rank;
}

/** A subagent: an intern by its session's desk. */
export interface Intern {
  /** `<session id>~<n>`. */
  id: string;
  owner: string;
  /** Its session's floor. */
  floor: number;
  /** Its place among its desk's interns. */
  slot: number;
  /** Feet, centre: x in the office picture. */
  x: number;
  /** Its session's desk (where it comes from and goes back to). */
  home: number;
  person: number;
}

/** Interns are smaller, and stand a little in front of the desks. */
export const INTERN_SCALE = 0.62;
export const INTERN_FLOOR = 14;
/** How wide an intern is (a person holding a paper, at the interns' scale), and how far apart they stand. */
export const INTERN_W = 40;
const INTERN_STEP = 25;

/**
 * Each seat's own stretch of floor (office x, left to right): its desk (a
 * desk runs from just behind its chair to just before the next chair), or
 * its end of the meeting table. Its interns stay inside it, so none stands
 * by the neighbour's desk.
 */
export const SEAT_SPAN: readonly (readonly [number, number])[] = SEATS.map((x, i): readonly [number, number] => (i < 5 ? [x - 43, SEATS[i + 1]! - 43] : i === 5 ? [x - 43, x + 62] : i === 6 ? [1150, 1232] : [1232, 1285]));

export const SEAT_SPAN_HD: readonly (readonly [number, number])[] = [...SEAT_SPAN.slice(0, 6), [1190, 1232], [1232, 1275]];

/** Where a seat's interns stand (feet, centre), first to last: from the desk's far end towards its chair, as many as fit. */
export function internSpots(slot: number, hd = false): number[] {
  const [lo, hi] = (hd ? SEAT_SPAN_HD : SEAT_SPAN)[slot] ?? [SEATS[0]! - 43, SEATS[0]! + 62];
  const out: number[] = [];
  for (let x = hi - INTERN_W / 2; x >= lo + INTERN_W / 2 && out.length < MAX_INTERNS; x -= INTERN_STEP) out.push(x);
  return out;
}

/** Where a seat's "+N" of interns that don't fit goes (office x): at its desk's far end. */
export function internsMoreAt(slot: number, hd = false): number {
  const [, hi] = (hd ? SEAT_SPAN_HD : SEAT_SPAN)[slot] ?? [0, SEATS[0]! + 62];
  return hi - 8;
}

export interface Layout {
  actors: Actor[];
  /** Subagents by their sessions' desks. */
  interns: Intern[];
  /** Subagents that don't fit by their desk, by session. */
  internsMore: Record<string, number>;
  /** Sessions that don't fit, by where they would be. */
  overflow: Record<Place, number>;
  /** Who sits for each session (see `assignPeople`). */
  staff: Staff;
}

/** The places of a floor that can be used: indexes of `SEATS`, `DOOR` and `COFFEE`. */
export interface FloorSpots {
  seats: readonly number[];
  queue: readonly number[];
  coffee: readonly number[];
}
interface Spot {
  floor: number;
  slot: number;
}

/**
 * The places of a building in the order they are taken: from the ground up,
 * `by` at a time on each floor, so that every floor has someone and two that
 * go together sit together.
 */
export function spotOrder(lists: readonly (readonly number[])[], by: number): Spot[] {
  const out: Spot[] = [];
  const most = Math.max(0, ...lists.map((l) => l.length));
  for (let k = 0; k < most; k += by) lists.forEach((l, floor) => out.push(...l.slice(k, k + by).map((slot) => ({ floor, slot }))));
  return out;
}

export interface LayoutOptions {
  now: number;
  zombieMs: number;
  agents?: readonly AgentSetting[];
  /** Side by side at the desks: same kind of agent, same project, or as they came. */
  groupBy?: 'type' | 'project' | 'none';
  /** The same project, the same person. */
  byProject?: boolean;
  /** Choices already made (the widget's data). */
  staff?: Staff;
  /** Interns for subagents (default on). */
  interns?: boolean;
  /** Ranks by model: the lists of patterns, or none (everyone normal). */
  ranks?: { senior: readonly string[]; junior: readonly string[] } | null;
  /** You: on a call, the queue waits patiently (no hands up); out, it waits sitting down. */
  you?: 'in' | 'call' | 'out' | null;
  /** Your person: nobody else gets it (unless their kind of agent may have only that one). */
  reserved?: number | null;
  /** Sessions cheering now: those on a break cheer with a hand up. */
  cheer?: readonly string[];
  /** The high definition office (its own seats and queue). */
  hd?: boolean;
  /** The floors of the building, from the ground up (none: one whole office). */
  floors?: readonly FloorSpots[] | undefined;
}

/** The sessions the office shows: not those of a kind of agent the user hid. */
export function shownSessions(sessions: readonly SessionView[], agents: readonly AgentSetting[] = []): SessionView[] {
  return sessions.filter((s) => !lookOf(s.provider, agents).hide);
}

/**
 * The order of the desks: kinds of agent with an island of their own in
 * blocks, the rest together; each block as `groupBy` says; blocks by who
 * came first. Between blocks, an empty desk when there are desks to spare.
 */
export function seatOrder(sessions: readonly SessionView[], o: Pick<LayoutOptions, 'agents' | 'groupBy'>, seats: number = SEATS.length): (SessionView | null)[] {
  const agents = o.agents ?? [];
  const keyOf = (s: SessionView) => (o.groupBy === 'type' ? typeOf(s.provider) : o.groupBy === 'project' ? s.project : '');
  const blocks = new Map<string, SessionView[]>();
  for (const s of byArrival(sessions)) {
    const look = lookOf(s.provider, agents);
    const block = look.zone === 'island' ? `island:${look.type}` : 'mixed';
    (blocks.get(block) ?? blocks.set(block, []).get(block)!).push(s);
  }
  const ordered = [...blocks.values()].map((list) => {
    // Within a block, groups by key, each group where its first member came.
    const first = new Map<string, number>();
    list.forEach((s, i) => first.has(keyOf(s)) || first.set(keyOf(s), i));
    return list.map((s, i) => ({ s, i })).sort((a, b) => first.get(keyOf(a.s))! - first.get(keyOf(b.s))! || a.i - b.i).map((x) => x.s);
  });
  let spare = Math.max(0, seats - sessions.length);
  const out: (SessionView | null)[] = [];
  ordered.forEach((block, i) => {
    if (i > 0 && spare > 0) {
      out.push(null);
      spare--;
    }
    out.push(...block);
  });
  return out;
}

/** Where everyone is. */
export function layoutOffice(sessions: readonly SessionView[], o: LayoutOptions): Layout {
  const agents = o.agents ?? [];
  const shown = shownSessions(sessions, agents);
  const reserved = typeof o.reserved === 'number' ? o.reserved : null;
  const staff = assignPeople(shown, agents, { byProject: !!o.byProject, kept: o.staff ?? {}, ...(reserved !== null ? { reserved } : {}) });
  const activity = new Map(shown.map((s) => [s.session_id, activityOf(s, o.now, o.zombieMs)]));
  const cheer = new Set(o.cheer ?? []);
  const poseOf = (a: Activity, place: Place, id: string): Pose => {
    if (place === 'door' && o.you === 'out') return POSE.seated;
    if (place === 'door' && o.you === 'call' && POSE_OF[a] === POSE.hand) return POSE.coffee;
    if (place === 'coffee' && cheer.has(id)) return POSE.hand;
    return POSE_OF[a];
  };
  const make = (s: SessionView, place: Place, { slot, floor }: Spot, x: number): Actor => {
    const a = activity.get(s.session_id)!;
    return { id: s.session_id, session: s, type: typeOf(s.provider), activity: a, place, slot, floor, x, pose: poseOf(a, place, s.session_id), person: staff[s.session_id] ?? 0, claim: claims(a), rank: o.ranks ? rankOf(s, o.ranks) : 'normal' };
  };
  const all = (list: readonly number[]) => list.map((_, slot): Spot => ({ floor: 0, slot }));
  const seats = o.floors ? spotOrder(o.floors.map((f) => f.seats), 2) : all(SEATS);
  // The queue goes from your door outwards, then on the floor above.
  const line = o.floors ? o.floors.flatMap((f, floor) => f.queue.map((slot): Spot => ({ floor, slot }))) : all(DOOR);
  const breaks = o.floors ? spotOrder(o.floors.map((f) => f.coffee), 2) : all(COFFEE);
  const actors: Actor[] = [];
  const overflow: Record<Place, number> = { desk: 0, door: 0, coffee: 0 };

  // Desks: everyone keeps one while there is room for all; else the ones at work.
  const atDesk = (s: SessionView) => PLACE_OF[activity.get(s.session_id)!] === 'desk';
  const seated = shown.length <= seats.length ? shown : shown.filter(atDesk);
  const order = seatOrder(seated, o, seats.length);
  order.slice(0, seats.length).forEach((s, i) => {
    if (s && atDesk(s)) actors.push(make(s, 'desk', seats[i]!, (o.hd ? SEATS_HD : SEATS)[seats[i]!.slot]!));
  });
  overflow.desk = order.slice(seats.length).filter((s) => s && atDesk(s)).length;

  // Your door: the longest waiting first, next to it.
  const queue = shown.filter((s) => PLACE_OF[activity.get(s.session_id)!] === 'door').sort((a, b) => a.since - b.since || (a.session_id < b.session_id ? -1 : 1));
  queue.slice(0, line.length).forEach((s, i) => actors.push(make(s, 'door', line[i]!, (o.hd ? DOOR_HD : DOOR)[line[i]!.slot]!)));
  overflow.door = Math.max(0, queue.length - line.length);

  // The coffee corner.
  const coffee = shown.filter((s) => PLACE_OF[activity.get(s.session_id)!] === 'coffee').sort((a, b) => a.since - b.since || (a.session_id < b.session_id ? -1 : 1));
  coffee.slice(0, breaks.length).forEach((s, i) => actors.push(make(s, 'coffee', breaks[i]!, COFFEE[breaks[i]!.slot]!)));
  overflow.coffee = Math.max(0, coffee.length - breaks.length);

  // Interns: by the desks of the sessions at work with subagents.
  const interns: Intern[] = [];
  const internsMore: Record<string, number> = {};
  if (o.interns !== false) {
    for (const a of actors) {
      if (a.place !== 'desk') continue;
      const n = subagentsOf(a.session);
      if (!n) continue;
      const taken = new Set([a.person, ...(reserved !== null ? [reserved] : [])]);
      const spots = internSpots(a.slot, !!o.hd);
      for (let k = 0; k < Math.min(n, spots.length); k++) {
        const start = hashString(`${a.id}~${k}`) % PEOPLE.length;
        let person = start;
        for (let j = 0; j < PEOPLE.length; j++) {
          const c = (start + j) % PEOPLE.length;
          if (!taken.has(c)) {
            person = c;
            break;
          }
        }
        taken.add(person);
        interns.push({ id: `${a.id}~${k}`, owner: a.id, floor: a.floor, slot: k, x: spots[k]!, home: a.x, person });
      }
      if (n > spots.length) internsMore[a.id] = n - spots.length;
    }
  }

  return { actors, interns, internsMore, overflow, staff };
}

/** The queue at your door, longest waiting first (all of it, also what doesn't fit in the picture). */
export function doorQueue(sessions: readonly SessionView[], o: LayoutOptions): { session: SessionView; activity: Activity }[] {
  return shownSessions(sessions, o.agents ?? [])
    .map((s) => ({ session: s, activity: activityOf(s, o.now, o.zombieMs) }))
    .filter((x) => claims(x.activity))
    .sort((a, b) => a.session.since - b.session.since || (a.session.session_id < b.session.session_id ? -1 : 1));
}

// ---------- Labels ----------

export interface LabelWish {
  id: string;
  /** Centre over the head. */
  x: number;
  /** The lowest its bottom may be (just above the head). */
  bottom: number;
  w: number;
  h: number;
  /** Placed first: claims on you. */
  priority: number;
}

export interface LabelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: LabelRect, b: LabelRect, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * Labels over heads that never cover each other: each tries just above
 * its head, then a row higher, and so on, claims on you first; kept inside
 * `minX`..`maxX` and below `minY`. One that fits nowhere is left out.
 */
export function placeLabels(wishes: readonly LabelWish[], o: { minX: number; maxX: number; minY: number; gap: number; rows: number }): Map<string, LabelRect> {
  const placed = new Map<string, LabelRect>();
  const order = [...wishes].sort((a, b) => b.priority - a.priority || a.x - b.x);
  for (const w of order) {
    const width = Math.min(w.w, o.maxX - o.minX);
    const x = Math.max(o.minX, Math.min(o.maxX - width, w.x - width / 2));
    for (let r = 0; r < o.rows; r++) {
      const y = w.bottom - w.h - r * (w.h + o.gap);
      if (y < o.minY) break;
      const rect = { x, y, w: width, h: w.h };
      if ([...placed.values()].every((p) => !overlaps(p, rect, o.gap))) {
        placed.set(w.id, rect);
        break;
      }
    }
  }
  return placed;
}
