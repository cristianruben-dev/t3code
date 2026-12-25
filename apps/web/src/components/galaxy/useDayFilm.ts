import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import * as Atom from "effect/reactivity/Atom";
import { useEffect, useEffectEvent, useState } from "react";

import { dayFilmReads, type DayFilmRead, type DayFilmTarget } from "~/state/dayFilm";
import { useAllEnvironmentShellsBootstrapped, useThreadShells } from "~/state/entities";

import type { HomeThread } from "../home/homeSections.logic";
import {
  FILM_WINDOW_MS,
  filmTimeMs,
  makeDayFilm,
  trackOfRuns,
  type DayFilm,
  type FilmTrack,
} from "./film.logic";

const MAX_THREADS = 40;

const threadKeyOf = (thread: HomeThread) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

interface DaySnapshot {
  readonly nowMs: number;
  readonly threads: ReadonlyArray<HomeThread>;
  readonly targetsKey: string;
}

const NO_READS: ReadonlyMap<string, DayFilmRead> = new Map();
const NO_READS_ATOM = Atom.make(NO_READS).pipe(Atom.withLabel("web-day-film:no-reads"));
const NO_THREADS: ReadonlyMap<string, HomeThread> = new Map();

function snapshotOfDay(shells: ReadonlyArray<HomeThread>, nowMs: number): DaySnapshot {
  const threads = shells
    .filter(
      (thread) =>
        isListedThreadLineage(thread.lineage) &&
        (filmTimeMs(thread.updatedAt) ?? 0) >= nowMs - FILM_WINDOW_MS,
    )
    .toSorted(
      (left, right) => (filmTimeMs(right.updatedAt) ?? 0) - (filmTimeMs(left.updatedAt) ?? 0),
    )
    .slice(0, MAX_THREADS);
  const targets: DayFilmTarget[] = threads.map((thread) => ({
    environmentId: thread.environmentId,
    threadId: thread.id,
  }));
  return { nowMs, threads, targetsKey: JSON.stringify(targets) };
}

function trackOfThread(
  thread: HomeThread,
  read: DayFilmRead | undefined,
  nowMs: number,
  startMs: number,
): FilmTrack {
  const base = {
    key: threadKeyOf(thread),
    bornMs: filmTimeMs(thread.createdAt) ?? startMs,
    nowMs,
    startMs,
  };
  if (read?.status === "ready") {
    return trackOfRuns({ ...base, runs: read.runs, runtimeRequests: read.runtimeRequests });
  }
  const run = thread.latestRun;
  return trackOfRuns({
    ...base,
    runs: run === null ? [] : [run],
    runtimeRequests: [],
  });
}

/**
 * The last 24 hours of the open agents: top-level threads updated in that time, each with one
 * read of its runs and requests. Nothing is read while closed. The day is fixed when the film
 * opens, so shell ticks never restart the reads; a thread whose read fails falls back to its
 * shell's latest run.
 */
export function useDayFilm(open: boolean): {
  film: DayFilm | null;
  threads: ReadonlyMap<string, HomeThread>;
  loading: boolean;
  failed: boolean;
} {
  const shells = useThreadShells(open);
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const [snapshot, setSnapshot] = useState<DaySnapshot | null>(null);
  const takeSnapshot = useEffectEvent(() => setSnapshot(snapshotOfDay(shells, Date.now())));
  const dropSnapshot = useEffectEvent(() => setSnapshot(null));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the day is fixed when the film opens and dropped when it closes, so shell updates never restart the reads
  useEffect(() => {
    if (!open || !bootstrapped) return;
    const timer = setTimeout(takeSnapshot, 0);
    return () => {
      clearTimeout(timer);
      dropSnapshot();
    };
  }, [open, bootstrapped]);

  const reads = useAtomValue(
    open && snapshot !== null ? dayFilmReads(snapshot.targetsKey) : NO_READS_ATOM,
  );

  if (!open || snapshot === null) {
    return { film: null, threads: NO_THREADS, loading: open, failed: false };
  }
  const readOf = (thread: HomeThread) => reads.get(`${thread.environmentId}:${thread.id}`);
  const settled = snapshot.threads.every(
    (thread) => readOf(thread) !== undefined && readOf(thread)?.status !== "pending",
  );
  const current = new Map(shells.map((thread) => [threadKeyOf(thread), thread]));
  const threads = new Map(
    snapshot.threads.map((thread) => {
      const key = threadKeyOf(thread);
      return [key, current.get(key) ?? thread] as const;
    }),
  );
  if (!settled) return { film: null, threads, loading: true, failed: false };
  const startMs = snapshot.nowMs - FILM_WINDOW_MS;
  const tracks = snapshot.threads.map((thread) =>
    trackOfThread(thread, readOf(thread), snapshot.nowMs, startMs),
  );
  return {
    film: makeDayFilm(tracks, startMs, snapshot.nowMs),
    threads,
    loading: false,
    failed: snapshot.threads.some((thread) => readOf(thread)?.status === "failed"),
  };
}
