import { describe, expect, it } from "vite-plus/test";

import { finishedByDay, finishedTasks } from "./finishedTasks.logic";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 10, 15, 0, 0).getTime();

const shell = (id: string, settledAt: number | null, override: "settled" | "active" | null) => ({
  environmentId: "env",
  id,
  title: `Task ${id}`,
  settledOverride: override,
  settledAt: settledAt === null ? null : new Date(settledAt).toISOString(),
});
const keyOf = (thread: { environmentId: string; id: string }) =>
  `${thread.environmentId}:${thread.id}`;

describe("finishedTasks", () => {
  it("keeps settled threads of the last 30 days, oldest first", () => {
    const tasks = finishedTasks(
      [
        shell("new", NOW - DAY_MS, "settled"),
        shell("old", NOW - 29 * DAY_MS, "settled"),
        shell("expired", NOW - 31 * DAY_MS, "settled"),
        shell("active", NOW - DAY_MS, "active"),
        shell("unsettled", null, null),
      ],
      NOW,
      keyOf,
    );
    expect(tasks.map((task) => task.key)).toEqual(["env:old", "env:new"]);
  });

  it("returns one task per key, keeping the latest settle", () => {
    const tasks = finishedTasks(
      [shell("a", NOW - 3 * DAY_MS, "settled"), shell("a", NOW - DAY_MS, "settled")],
      NOW,
      keyOf,
    );
    expect(tasks).toEqual([{ key: "env:a", title: "Task a", finishedAtMs: NOW - DAY_MS }]);
  });
});

describe("finishedByDay", () => {
  it("groups by local day, oldest day first, with days ago", () => {
    const at = (daysAgo: number, hour: number) =>
      new Date(2026, 11, 10 - daysAgo, hour, 0, 0).getTime();
    const task = (key: string, finishedAtMs: number) => ({ key, title: key, finishedAtMs });
    const groups = finishedByDay(
      [task("c", at(0, 9)), task("a", at(2, 1)), task("b", at(2, 23)), task("a", at(2, 5))],
      NOW,
    );
    expect(groups).toEqual([
      { day: "2026-12-08", daysAgo: 2, keys: ["a", "b"] },
      { day: "2026-12-10", daysAgo: 0, keys: ["c"] },
    ]);
  });
});
