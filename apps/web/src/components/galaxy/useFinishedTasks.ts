import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import {
  unloadedOlderSettledCount,
  type OlderSettled,
} from "@t3tools/client-runtime/state/threads";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";

import { useNowMinute } from "~/hooks/useNowMinute";
import { useDelegatedUnderParent, useQuietThreadShells, useServerConfigs } from "~/state/entities";
import { environmentPresentations } from "~/state/presentation";
import { olderSettledThreads } from "~/state/threads";

import { FINISHED_WINDOW_DAYS, finishedTasks, type FinishedTask } from "./finishedTasks.logic";

const NO_TASKS: ReadonlyArray<FinishedTask> = [];
const DAY_MS = 24 * 60 * 60 * 1000;

const olderSettledByEnvironmentAtom = Atom.make((get) => {
  const next = new Map<EnvironmentId, OlderSettled | null>();
  for (const environmentId of get(environmentPresentations.serverConfigsAtom).keys()) {
    next.set(environmentId, get(olderSettledThreads.olderSettledAtom(environmentId)));
  }
  const previous = Option.getOrNull(get.self<ReadonlyMap<EnvironmentId, OlderSettled | null>>());
  const same =
    previous !== null &&
    previous.size === next.size &&
    [...next].every(([environmentId, older]) => previous.get(environmentId) === older);
  return same ? previous : next;
}).pipe(Atom.withLabel("galaxy-older-settled"));

/**
 * Top-level threads settled in the last 30 days, oldest first, from the shells this client holds
 * (older pages the sidebar's Settled shelf loaded included). `missing` is true when the shells
 * left out settled threads that may fall in that window; nothing is paged in here.
 */
export function useFinishedTasks(): {
  readonly tasks: ReadonlyArray<FinishedTask>;
  readonly missing: boolean;
} {
  const nowMs = Date.parse(`${useNowMinute()}:00Z`);
  const shells = useQuietThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const serverConfigs = useServerConfigs();
  const olderSettled = useAtomValue(olderSettledByEnvironmentAtom);

  const listed = filterVisibleThreadListThreads(shells, { delegatedUnderParent }).filter((thread) =>
    serverConfigs.has(thread.environmentId),
  );
  const tasks = finishedTasks(listed, nowMs, (thread) =>
    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
  );
  const since = nowMs - FINISHED_WINDOW_DAYS * DAY_MS;
  const missing = [...olderSettled].some(
    ([environmentId, older]) =>
      older !== null &&
      older.beforeMs > since &&
      unloadedOlderSettledCount({
        olderSettled: () => older,
        scopes: [{ environmentId, projectIds: null }],
        threads: shells,
      }) > 0,
  );
  return { tasks: tasks.length === 0 ? NO_TASKS : tasks, missing };
}
