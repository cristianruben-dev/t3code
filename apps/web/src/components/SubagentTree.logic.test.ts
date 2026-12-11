import { describe, expect, it } from "vite-plus/test";

import {
  railContinues,
  SUBAGENT_LINGER_MS,
  subagentLingerDeadline,
  visibleSubagents,
} from "./SubagentTree.logic";

const row = (active: boolean, completedAtMs: number | null = null) => ({
  active,
  completedAt: completedAtMs === null ? null : new Date(completedAtMs).toISOString(),
});

describe("visible subagents", () => {
  it("keeps a finished subagent listed only for the linger", () => {
    const running = row(true);
    const finished = row(false, 10_000);
    const rows = [running, finished];
    const deadline = 10_000 + SUBAGENT_LINGER_MS;

    expect(subagentLingerDeadline(rows)).toBe(deadline);
    expect(visibleSubagents(rows, deadline - 1)).toEqual(rows);
    expect(visibleSubagents(rows, deadline)).toEqual([running]);
  });

  it("has no deadline while everything runs", () => {
    expect(subagentLingerDeadline([row(true)])).toBeNull();
  });

  it("drops a subagent that never ran", () => {
    expect(visibleSubagents([row(false)], 1)).toEqual([]);
  });
});

describe("tree rails", () => {
  it("run on only to a later row of the same level", () => {
    const rows = [0, 1, 1, 0].map((depth) => ({ depth }));
    expect(rows.map((_, index) => railContinues(rows, index, 0))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(railContinues(rows, 1, 1)).toBe(true);
    expect(railContinues(rows, 2, 1)).toBe(false);
  });
});
