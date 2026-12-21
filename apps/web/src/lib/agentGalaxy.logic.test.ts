import { describe, expect, it } from "vite-plus/test";

import { galaxyLayout, moonSlots, orbitSlots } from "./agentGalaxy.logic";

const planetOrbits = (layout: ReturnType<typeof galaxyLayout>) =>
  layout.orbits.filter((orbit) => !orbit.belt);

describe("galaxyLayout", () => {
  it("gives each of a few planets its own orbit, like a solar system", () => {
    const layout = galaxyLayout({ counts: [0, 4, 0], idle: 0 });
    expect(planetOrbits(layout).map((orbit) => orbit.count)).toEqual([1, 1, 1, 1]);
  });

  it("keeps planets smaller than the sun's bright core", () => {
    for (const total of [1, 4, 8, 30]) {
      const { size } = galaxyLayout({ counts: [0, total, 0], idle: 0 });
      // A planet that waits for the user is drawn 1.15 times larger; the core reaches about 0.9.
      expect(size * 1.15).toBeLessThan(0.9);
    }
  });

  it("spaces the orbits apart whatever the planets' size", () => {
    for (const total of [1, 4, 8, 30]) {
      const radii = planetOrbits(galaxyLayout({ counts: [0, total, 0], idle: 0 })).map(
        (orbit) => orbit.radius,
      );
      expect(radii[0]).toBeGreaterThanOrEqual(4);
      radii.slice(1).forEach((radius, index) => {
        expect(radius - radii[index]!).toBeGreaterThanOrEqual(1.5);
      });
    }
  });

  it("keeps what waits for the user closest to the sun", () => {
    const layout = galaxyLayout({ counts: [1, 2, 1], idle: 0 });
    expect(planetOrbits(layout).map((orbit) => orbit.group)).toEqual([0, 1, 1, 2]);
  });

  it("shares orbits evenly once there are many planets", () => {
    const eight = planetOrbits(galaxyLayout({ counts: [0, 8, 0], idle: 0 }));
    expect(eight.map((orbit) => orbit.count)).toEqual([2, 2, 2, 2]);

    const many = galaxyLayout({ counts: [3, 30, 2], idle: 0 });
    const orbits = planetOrbits(many);
    expect(orbits.length).toBeLessThanOrEqual(6);
    expect(orbits.reduce((sum, orbit) => sum + orbit.count, 0)).toBe(35);
    for (const orbit of orbits) {
      // The arc between two neighbors leaves room for both planets and a gap.
      expect((orbit.radius * Math.PI * 2) / orbit.count).toBeGreaterThanOrEqual(many.size * 3);
    }
  });

  it("puts the idle planets in a belt beyond the last orbit", () => {
    const layout = galaxyLayout({ counts: [0, 4, 0], idle: 5 });
    const belt = layout.orbits.at(-1)!;
    expect(belt).toMatchObject({ belt: true, count: 5, radius: layout.belt });
    expect(belt.radius).toBeGreaterThan(planetOrbits(layout).at(-1)!.radius);
    expect(layout.reach).toBeGreaterThan(belt.radius);
  });
});

describe("orbitSlots", () => {
  const TURN = Math.PI * 2;
  const same = (a: number, b: number) =>
    expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))).toBeLessThan(1e-9);

  it("keeps a planet where it is when it moves to another orbit", () => {
    const [slot] = orbitSlots({ base: 5, jitters: [0], angles: [2] });
    same(5 + slot!, 2);
  });

  it("spaces the others evenly from the first planet already there", () => {
    const slots = orbitSlots({ base: 1, jitters: [0, 0, 0], angles: [null, 4, 0.3] });
    same(1 + slots[1]!, 4);
    same(slots[2]! - slots[1]!, TURN / 3);
    same(slots[1]! - slots[0]!, TURN / 3);
  });

  it("lays out a new orbit from its start", () => {
    expect(orbitSlots({ base: 1, jitters: [0, 0.5], angles: [null, null] })).toEqual([
      0,
      ((1 + 0.15) / 2) * TURN,
    ]);
  });
});

describe("moonSlots", () => {
  const drawn = [
    { key: "a", slot: 0 },
    { key: "b", slot: 1 },
    { key: "c", slot: 2 },
  ];

  it("keeps drawn moons in place when the list changes order or grows past the limit", () => {
    const slots = moonSlots({ drawn, wanted: ["new", "c", "a", "b"], most: 3 });
    expect(Object.fromEntries(slots)).toEqual({ a: 0, b: 1, c: 2 });
  });

  it("gives a place away only once the moon that left it is gone", () => {
    const wanted = ["new", "a", "c"];
    expect(moonSlots({ drawn, wanted, most: 3 }).has("new")).toBe(false);
    const gone = drawn.filter((moon) => moon.key !== "b");
    expect(moonSlots({ drawn: gone, wanted, most: 3 }).get("new")).toBe(1);
  });
});
