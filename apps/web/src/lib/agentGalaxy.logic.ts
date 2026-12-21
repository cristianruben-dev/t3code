/** A steady number for a key, so a thread keeps its planet. */
export function hashKey(key: string) {
  let hash = 2_166_136_261;
  for (let i = 0; i < key.length; i += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16_777_619);
  }
  return (hash ^ (hash >>> 15)) >>> 0;
}

const PLANET_KINDS = [0, 1, 2, 3, 5];
const ROCK = 4;

/** What a planet's seed decides: how it looks, and how far it strays from its orbit. */
export function bodyMotion(seed: number, idle: boolean) {
  const kind = idle ? ROCK : PLANET_KINDS[seed % PLANET_KINDS.length]!;
  return {
    kind,
    ringed: kind === 2 && (seed >>> 8) % 2 === 0,
    lift: idle ? (((seed >>> 4) % 100) / 100 - 0.5) * 0.7 : 0,
    /** From -1 to 1. */
    jitter: ((seed >>> 11) % 200) / 100 - 1,
  };
}

export interface GalaxyOrbit {
  /** Which group of planets it carries; the first group is the closest to the sun. */
  readonly group: number;
  readonly belt: boolean;
  readonly radius: number;
  readonly count: number;
  readonly lean: number;
  readonly phase: number;
  /** Radians per second. */
  readonly speed: number;
}

// Below the sun's bright core, which reaches about 0.9, so the sun leads the system.
const FULL_SIZE = 0.7;
const LEAST_SIZE = 0.4;
/** Past this many orbits, planets share them instead of spreading the system thin. */
const MOST_ORBITS = 6;
/** Clear of the sun's glow. */
const FIRST_RADIUS = 4.3;

/**
 * The orbits for groups of planets, from the sun outwards, with the idle ones in a belt at the
 * edge. A few planets get an orbit each, like a solar system; more share them evenly. Planets of
 * one orbit turn together and orbits stay apart, so planets never collide.
 */
export function galaxyLayout(input: { readonly counts: readonly number[]; readonly idle: number }) {
  const total = input.counts.reduce((sum, count) => sum + count, 0);
  const size = Math.min(Math.max(FULL_SIZE - 0.025 * (total - 4), LEAST_SIZE), FULL_SIZE);
  const orbitsFor = (share: number) =>
    input.counts.reduce((sum, count) => sum + Math.ceil(count / share), 0);
  let share = 1;
  while (orbitsFor(share) > MOST_ORBITS) share += 1;
  // Apart by distance, not by planet size, so smaller planets do not crowd the orbits together.
  const gap = orbitsFor(share) <= 4 ? 1.9 : 1.6;
  const orbits: GalaxyOrbit[] = [];
  let radius = FIRST_RADIUS;
  const push = (orbit: Pick<GalaxyOrbit, "group" | "belt" | "radius" | "count">) => {
    const index = orbits.length;
    orbits.push({
      ...orbit,
      lean: orbit.belt ? 0 : (index % 2 === 0 ? 0.04 : -0.05) * (index < 4 ? 1 : 0.5),
      phase: 0.9 + index * 2.4,
      speed: 0.32 / orbit.radius,
    });
  };
  input.counts.forEach((count, group) => {
    let left = count;
    while (left > 0) {
      const room = Math.max(1, Math.floor((radius * Math.PI * 2) / (size * 4)));
      // Even orbits look better than full ones and a stray planet.
      const here = Math.min(Math.ceil(left / Math.ceil(left / share)), room);
      push({ group, belt: false, radius, count: here });
      left -= here;
      radius += gap;
    }
  });
  const edge = orbits.at(-1)?.radius ?? radius;
  const belt = input.idle > 0 ? edge + gap * 0.5 + 1.4 : null;
  if (belt !== null) push({ group: -1, belt: true, radius: belt, count: input.idle });
  return {
    orbits,
    size,
    belt,
    /** How far from the sun the farthest planet goes. */
    reach: belt === null ? edge + size * 1.4 : belt + 0.6,
  };
}

/**
 * Where each planet sits on its orbit, in radians after the orbit's own turn (base). A planet
 * already in the sky (with an angle) keeps where it is, and the others space evenly from the first
 * of those, so a planet that joins or changes orbit moves in or out, not round the sun.
 */
export function orbitSlots(input: {
  readonly base: number;
  /** From -1 to 1: how far each one strays from an even spacing. */
  readonly jitters: readonly number[];
  /** Null for a planet that is not in the sky yet. */
  readonly angles: readonly (number | null)[];
}) {
  const count = input.jitters.length;
  const even = input.jitters.map((jitter, index) => ((index + jitter * 0.3) / count) * Math.PI * 2);
  const first = input.angles.findIndex((angle) => angle !== null);
  const angle = input.angles[first] ?? null;
  const shift = angle === null ? 0 : angle - input.base - even[first]!;
  const turned = Math.atan2(Math.sin(shift), Math.cos(shift));
  return even.map((slot) => slot + turned);
}

/**
 * The place each moon keeps around its planet, by key. A moon already drawn stays in its place
 * whatever the order of the list, and one on its way out holds its own until it is gone, so new
 * moons only take the free places. Those that do not fit are left out.
 */
export function moonSlots(input: {
  readonly drawn: readonly { readonly key: string; readonly slot: number }[];
  readonly wanted: readonly string[];
  readonly most: number;
}): ReadonlyMap<string, number> {
  const held = new Map(input.drawn.map(({ key, slot }) => [key, slot]));
  const taken = new Set(held.values());
  const free = Array.from({ length: input.most }, (_, slot) => slot).filter(
    (slot) => !taken.has(slot),
  );
  const slots = new Map<string, number>();
  for (const key of input.wanted) {
    const slot = held.get(key) ?? free.shift();
    if (slot !== undefined) slots.set(key, slot);
  }
  return slots;
}

export type LabelSide = "below" | "above" | "left" | "right";

export interface LabelBox {
  readonly key: string;
  /** The planet on the screen: its middle, its radius, and its distance. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly depth: number;
  /** The label. */
  readonly width: number;
  readonly height: number;
  /** The lowest goes first. */
  readonly rank: number;
  /** It shows even over another planet, for what waits for the user or is under the pointer. */
  readonly must: boolean;
  /** Where it is now: a label that shows gives way later than a hidden one appears. */
  readonly side: LabelSide | null;
}

interface Area {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const SIDES: readonly LabelSide[] = ["below", "above", "right", "left"];
const LABEL_GAP = 8;

const meet = (a: Area, b: Area) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The label's top left corner on a side of its planet. */
export function labelSpot(
  box: Pick<LabelBox, "x" | "y" | "size" | "width" | "height">,
  side: LabelSide,
  screenWidth: number,
) {
  const reach = box.size + LABEL_GAP;
  const left =
    side === "left"
      ? box.x - reach - box.width
      : side === "right"
        ? box.x + reach
        : box.x - box.width / 2;
  const top =
    side === "above"
      ? box.y - reach - box.height
      : side === "below"
        ? box.y + reach
        : box.y - box.height / 2;
  const most = Math.max(screenWidth - box.width - 8, 8);
  return {
    left: side === "left" || side === "right" ? left : Math.min(Math.max(left, 8), most),
    top,
  };
}

/** Which labels fit next to their planets without covering each other, a planet, or the sun. */
export function placeLabels(
  boxes: readonly LabelBox[],
  planets: ReadonlyArray<Pick<LabelBox, "key" | "x" | "y" | "size">>,
  sun: Pick<LabelBox, "x" | "y" | "size">,
  screen: { readonly width: number; readonly top: number; readonly bottom: number },
): ReadonlyMap<string, LabelSide> {
  const placed = new Map<string, LabelSide>();
  const taken: Area[] = [];
  const order = boxes
    .filter((box) => box.depth > 1)
    .sort(
      (a, b) =>
        a.rank - b.rank || Number(b.side !== null) - Number(a.side !== null) || a.depth - b.depth,
    );
  for (const box of order) {
    const areaOf = (side: LabelSide, slack: number): Area => {
      const { left, top } = labelSpot(box, side, screen.width);
      return {
        left: left - slack,
        right: left + box.width + slack,
        top: top - slack / 2,
        bottom: top + box.height + slack / 2,
      };
    };
    const inside = (area: Area) =>
      area.left > 0 &&
      area.right < screen.width &&
      area.top > screen.top &&
      area.bottom < screen.bottom &&
      !taken.some((other) => meet(area, other));
    const apart = (area: Area, { x, y, size }: Pick<LabelBox, "x" | "y" | "size">) => {
      const reach = size * 0.8;
      return !meet(area, { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach });
    };
    const clear = (area: Area) =>
      planets.every((planet) => planet.key === box.key || apart(area, planet));
    const sides = box.side === null ? SIDES : [box.side, ...SIDES];
    const slackOf = (side: LabelSide) => (side === box.side ? 1 : 7);
    const free = sides.filter((side) => inside(areaOf(side, slackOf(side))));
    const dark = free.filter((side) => apart(areaOf(side, slackOf(side)), sun));
    const side =
      dark.find((option) => clear(areaOf(option, slackOf(option)))) ??
      (box.must ? (dark[0] ?? free[0]) : undefined);
    if (side === undefined) continue;
    taken.push(areaOf(side, 1));
    placed.set(box.key, side);
  }
  return placed;
}
