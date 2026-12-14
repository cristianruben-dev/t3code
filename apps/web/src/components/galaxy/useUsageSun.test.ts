import { describe, expect, it } from "vite-plus/test";

import { tightestLimit, type SunProvider, type SunWindow } from "./useUsageSun";

const window = (id: string, remainingPercent: number, resetsAt: number | null): SunWindow => ({
  id,
  label: id,
  remainingPercent,
  usedPercent: 100 - remainingPercent,
  resetsAt,
});

const provider = (driver: string, windows: ReadonlyArray<SunWindow>): SunProvider => ({
  driver,
  name: driver,
  color: "#fff",
  windows,
});

describe("tightestLimit", () => {
  it("picks the window with the least left across providers", () => {
    const picked = tightestLimit([
      provider("codex", [window("5h", 60, 1), window("week", 35, 2)]),
      provider("claude", [window("5h", 12, 3)]),
    ]);
    expect(picked?.provider.driver).toBe("claude");
    expect(picked?.window.id).toBe("5h");
  });

  it("breaks a tie with the window that resets later", () => {
    const picked = tightestLimit([provider("codex", [window("5h", 20, 1), window("week", 20, 9)])]);
    expect(picked?.window.id).toBe("week");
  });

  it("returns null when no provider reports a limit", () => {
    expect(tightestLimit([])).toBeNull();
    expect(tightestLimit([provider("codex", [])])).toBeNull();
  });
});
