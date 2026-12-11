import { describe, expect, it } from "vite-plus/test";

import {
  filmDensity,
  filmSceneAt,
  filmStart,
  trackOfRuns,
  type DayFilm,
  type FilmTrack,
} from "./film.logic";

const MIN = 60_000;
const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 0, minutes)).toISOString();
const ms = (minutes: number) => Date.UTC(2026, 0, 1, 0, minutes);

const track = (input: Partial<Parameters<typeof trackOfRuns>[0]>) =>
  trackOfRuns({
    key: "t",
    bornMs: ms(0),
    runs: [],
    runtimeRequests: [],
    nowMs: ms(600),
    startMs: ms(0),
    ...input,
  });

const film = (tracks: FilmTrack[]): DayFilm => ({ startMs: ms(0), endMs: ms(600), tracks });

describe("trackOfRuns", () => {
  it("lets a waiting span win over the run that was working through it", () => {
    const result = track({
      runs: [{ status: "completed", startedAt: at(10), completedAt: at(60) }],
      runtimeRequests: [
        { kind: "command", status: "resolved", createdAt: at(20), resolvedAt: at(30) },
      ],
    });
    expect(result.spans).toEqual([
      { fromMs: ms(10), toMs: ms(20), status: "working" },
      { fromMs: ms(20), toMs: ms(30), status: "needsYou" },
      { fromMs: ms(30), toMs: ms(60), status: "working" },
    ]);
    expect(result.endings).toEqual([{ atMs: ms(60), status: "done" }]);
  });

  it("ignores requests the agent serves itself and runs with bad dates", () => {
    const result = track({
      runs: [{ status: "completed", startedAt: "not a date", completedAt: at(5) }],
      runtimeRequests: [
        { kind: "dynamic_tool_call", status: "pending", createdAt: at(1), resolvedAt: null },
      ],
    });
    expect(result.spans).toEqual([]);
  });

  it("runs an unfinished run to now only while its status is active", () => {
    const running = track({
      runs: [{ status: "running", startedAt: at(500), completedAt: null }],
    });
    const stale = track({
      runs: [{ status: "interrupted", startedAt: at(500), completedAt: null }],
    });
    expect(running.spans).toEqual([{ fromMs: ms(500), toMs: ms(600), status: "working" }]);
    expect(stale.spans).toEqual([]);
  });

  it("clips what began before the window", () => {
    const result = track({
      startMs: ms(100),
      runs: [{ status: "failed", startedAt: at(50), completedAt: at(150) }],
    });
    expect(result.spans).toEqual([{ fromMs: ms(100), toMs: ms(150), status: "working" }]);
    expect(result.endings).toEqual([{ atMs: ms(150), status: "failed" }]);
  });
});

describe("filmSceneAt", () => {
  const worked = track({
    key: "a",
    bornMs: ms(5),
    runs: [{ status: "completed", startedAt: at(10), completedAt: at(20) }],
  });

  it("leaves out a thread that is not born yet, or never did anything", () => {
    const quiet = track({ key: "quiet" });
    expect(filmSceneAt(film([worked, quiet]), ms(1))).toEqual([]);
  });

  it("follows the spans, then the ending for 30 minutes, then rests", () => {
    const statusAt = (minutes: number) => filmSceneAt(film([worked]), ms(minutes))[0]?.status;
    expect(statusAt(7)).toBe("idle");
    expect(statusAt(15)).toBe("working");
    expect(statusAt(20)).toBe("done");
    expect(statusAt(50)).toBe("done");
    expect(statusAt(51)).toBe("idle");
  });
});

describe("filmDensity", () => {
  it("counts the agents working at once, from 0 to 1", () => {
    const busy = (key: string) =>
      track({ key, runs: [{ status: "completed", startedAt: at(0), completedAt: at(300) }] });
    const density = filmDensity(film([busy("a"), busy("b"), busy("c"), busy("d")]), 2);
    expect(density).toEqual([1, 0]);
  });
});

describe("filmStart", () => {
  it("starts 10 minutes before the first activity, never before the window", () => {
    const later = track({
      runs: [{ status: "completed", startedAt: at(200), completedAt: at(210) }],
    });
    const early = track({ runs: [{ status: "completed", startedAt: at(4), completedAt: at(8) }] });
    expect(filmStart([later], ms(0))).toBe(ms(200) - 10 * MIN);
    expect(filmStart([early], ms(0))).toBe(ms(0));
    expect(filmStart([], ms(0))).toBe(ms(0));
  });
});
