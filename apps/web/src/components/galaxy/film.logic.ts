import type { GalaxyStatus } from "~/lib/agentGalaxy";

export const FILM_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How long a planet keeps the colour of how it ended. */
export const FILM_ENDING_MS = 30 * 60 * 1000;
/** The film starts this long before the first activity. */
export const FILM_LEAD_MS = 10 * 60 * 1000;

export interface FilmSpan {
  readonly fromMs: number;
  readonly toMs: number;
  readonly status: "working" | "needsYou";
}

export interface FilmEnding {
  readonly atMs: number;
  readonly status: "done" | "failed" | "limited";
}

export interface FilmTrack {
  readonly key: string;
  readonly bornMs: number;
  readonly spans: readonly FilmSpan[];
  readonly endings: readonly FilmEnding[];
}

export interface DayFilm {
  readonly startMs: number;
  readonly endMs: number;
  readonly tracks: readonly FilmTrack[];
}

export interface FilmMoment {
  readonly atMs: number;
  readonly status: "needsYou" | "done" | "failed" | "limited";
}

interface FilmRunInput {
  readonly status: string;
  readonly startedAt: string | null | undefined;
  readonly completedAt: string | null | undefined;
}

interface FilmRequestInput {
  readonly kind: string;
  readonly status: string;
  readonly createdAt: string | null | undefined;
  readonly resolvedAt: string | null | undefined;
}

interface Interval {
  readonly from: number;
  readonly to: number;
}

const ACTIVE_RUN_STATUSES: ReadonlySet<string> = new Set(["starting", "running", "waiting"]);
// Tool calls and token refreshes the agent makes on its own never wait for the user.
const SELF_SERVED_REQUEST_KINDS: ReadonlySet<string> = new Set([
  "dynamic_tool_call",
  "auth_refresh",
]);

export function filmTimeMs(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function clipped(from: number, to: number, startMs: number, nowMs: number): Interval | null {
  const clippedFrom = Math.max(from, startMs);
  const clippedTo = Math.min(to, nowMs);
  return clippedTo > clippedFrom ? { from: clippedFrom, to: clippedTo } : null;
}

function covers(intervals: readonly Interval[], ms: number): boolean {
  return intervals.some((interval) => interval.from <= ms && ms < interval.to);
}

function layered(working: readonly Interval[], waiting: readonly Interval[]): FilmSpan[] {
  const points = [...new Set([...working, ...waiting].flatMap(({ from, to }) => [from, to]))].sort(
    (left, right) => left - right,
  );
  const spans: FilmSpan[] = [];
  for (let index = 0; index + 1 < points.length; index += 1) {
    const fromMs = points[index]!;
    const toMs = points[index + 1]!;
    const middle = (fromMs + toMs) / 2;
    const status = covers(waiting, middle)
      ? "needsYou"
      : covers(working, middle)
        ? "working"
        : null;
    if (status === null) continue;
    const last = spans.at(-1);
    if (last !== undefined && last.status === status && last.toMs === fromMs) {
      spans[spans.length - 1] = { ...last, toMs };
    } else {
      spans.push({ fromMs, toMs, status });
    }
  }
  return spans;
}

/** One thread's runs and requests as the spans of work and waiting it had inside the window. */
export function trackOfRuns(input: {
  readonly key: string;
  readonly bornMs: number;
  readonly runs: readonly FilmRunInput[];
  readonly runtimeRequests: readonly FilmRequestInput[];
  readonly nowMs: number;
  readonly startMs: number;
}): FilmTrack {
  const { nowMs, startMs } = input;
  const working: Interval[] = [];
  const endings: FilmEnding[] = [];
  for (const run of input.runs) {
    const from = filmTimeMs(run.startedAt);
    if (from === null) continue;
    const completed = filmTimeMs(run.completedAt);
    const to = completed ?? (ACTIVE_RUN_STATUSES.has(run.status) ? nowMs : null);
    if (to === null) continue;
    const interval = clipped(from, to, startMs, nowMs);
    if (interval !== null) working.push(interval);
    if (completed !== null && completed >= startMs && completed <= nowMs) {
      if (run.status === "completed") endings.push({ atMs: completed, status: "done" });
      if (run.status === "failed") endings.push({ atMs: completed, status: "failed" });
    }
  }
  const waiting: Interval[] = [];
  for (const request of input.runtimeRequests) {
    if (SELF_SERVED_REQUEST_KINDS.has(request.kind)) continue;
    const from = filmTimeMs(request.createdAt);
    if (from === null) continue;
    const resolved = filmTimeMs(request.resolvedAt);
    const to = resolved ?? (request.status === "pending" ? nowMs : null);
    if (to === null) continue;
    const interval = clipped(from, to, startMs, nowMs);
    if (interval !== null) waiting.push(interval);
  }
  return {
    key: input.key,
    bornMs: input.bornMs,
    spans: layered(working, waiting),
    endings: endings.sort((left, right) => left.atMs - right.atMs),
  };
}

const hasActivity = (track: FilmTrack) => track.spans.length > 0 || track.endings.length > 0;

export function filmIsEmpty(film: DayFilm): boolean {
  return !film.tracks.some(hasActivity);
}

/** Every planet that took part in the film, as it looks at one moment of it. */
export function filmSceneAt(
  film: DayFilm,
  ms: number,
): ReadonlyArray<{ readonly key: string; readonly status: GalaxyStatus }> {
  const scene: Array<{ key: string; status: GalaxyStatus }> = [];
  for (const track of film.tracks) {
    if (!hasActivity(track) || ms < track.bornMs) continue;
    const span = track.spans.find((candidate) => candidate.fromMs <= ms && ms < candidate.toMs);
    if (span !== undefined) {
      scene.push({ key: track.key, status: span.status });
      continue;
    }
    const ending = track.endings.findLast((candidate) => candidate.atMs <= ms);
    scene.push({
      key: track.key,
      status: ending !== undefined && ms - ending.atMs <= FILM_ENDING_MS ? ending.status : "idle",
    });
  }
  return scene;
}

/** How many agents worked at once in each slice of the film, from 0 to 1. */
export function filmDensity(film: DayFilm, buckets: number): number[] {
  if (buckets <= 0) return [];
  const length = film.endMs - film.startMs;
  if (length <= 0) return Array.from({ length: buckets }, () => 0);
  const counts = Array.from({ length: buckets }, (_, index) => {
    const from = film.startMs + (length * index) / buckets;
    const to = film.startMs + (length * (index + 1)) / buckets;
    return film.tracks.filter((track) =>
      track.spans.some((span) => span.status === "working" && span.fromMs < to && span.toMs > from),
    ).length;
  });
  // A lone agent reads as a low swell, not a wall.
  const scale = Math.max(3, ...counts);
  return counts.map((count) => count / scale);
}

/** The asks and endings that deserve a mark on the bar. */
export function filmMoments(film: DayFilm): FilmMoment[] {
  const moments: FilmMoment[] = [];
  for (const track of film.tracks) {
    for (const span of track.spans) {
      if (span.status === "needsYou") moments.push({ atMs: span.fromMs, status: "needsYou" });
    }
    for (const ending of track.endings) moments.push(ending);
  }
  const seen = new Set<string>();
  return moments
    .filter((moment) => {
      const id = `${moment.atMs}:${moment.status}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((left, right) => left.atMs - right.atMs);
}

/** The first moment with activity, so an empty morning is skipped. */
export function filmStart(tracks: readonly FilmTrack[], startMs: number): number {
  let first = Number.POSITIVE_INFINITY;
  for (const track of tracks) {
    for (const span of track.spans) first = Math.min(first, span.fromMs);
    for (const ending of track.endings) first = Math.min(first, ending.atMs);
  }
  return Number.isFinite(first) ? Math.max(startMs, first - FILM_LEAD_MS) : startMs;
}

export function makeDayFilm(tracks: readonly FilmTrack[], windowStartMs: number, nowMs: number) {
  return { startMs: filmStart(tracks, windowStartMs), endMs: nowMs, tracks } satisfies DayFilm;
}
