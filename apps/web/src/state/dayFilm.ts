import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { createEnvironmentRpcQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { connectionAtomRuntime } from "../connection/runtime";

const READ_WAVE = 6;

const runsRead = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:day-film:runs",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadProjection,
  staleTimeMs: Number.POSITIVE_INFINITY,
  idleTtlMs: 10 * 60_000,
});

export interface DayFilmTarget {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

export type DayFilmRead =
  | { readonly status: "pending" }
  | { readonly status: "failed" }
  | {
      readonly status: "ready";
      readonly runs: ReadonlyArray<{
        readonly status: string;
        readonly startedAt: string | null;
        readonly completedAt: string | null;
      }>;
      readonly runtimeRequests: ReadonlyArray<{
        readonly kind: string;
        readonly status: string;
        readonly createdAt: string | null;
        readonly resolvedAt: string | null;
      }>;
    };

const iso = (value: DateTime.Utc | null | undefined) =>
  value === null || value === undefined ? null : DateTime.formatIso(value);

/**
 * One read of runs and runtime requests per thread, a few threads at a time: a wave is read
 * only once the one before it has answered. Reads are kept, so nothing is read twice.
 */
export const dayFilmReads = Atom.family((targetsKey: string) =>
  Atom.make((get): ReadonlyMap<string, DayFilmRead> => {
    const targets = JSON.parse(targetsKey) as ReadonlyArray<DayFilmTarget>;
    const reads = new Map<string, DayFilmRead>();
    for (let from = 0; from < targets.length; from += READ_WAVE) {
      let settled = true;
      for (const target of targets.slice(from, from + READ_WAVE)) {
        const result = get(
          runsRead({
            environmentId: target.environmentId,
            input: { threadId: target.threadId, fields: ["runs", "runtimeRequests"] },
          }),
        );
        const key = `${target.environmentId}:${target.threadId}`;
        if (AsyncResult.isSuccess(result) && !result.waiting) {
          const { runs, runtimeRequests } = result.value;
          reads.set(key, {
            status: "ready",
            runs: runs.map((run) => ({
              status: run.status,
              startedAt: iso(run.startedAt),
              completedAt: iso(run.completedAt),
            })),
            runtimeRequests: runtimeRequests.map((request) => ({
              kind: request.kind,
              status: request.status,
              createdAt: iso(request.createdAt),
              resolvedAt: iso(request.resolvedAt),
            })),
          });
        } else if (AsyncResult.isFailure(result) && !result.waiting) {
          reads.set(key, { status: "failed" });
        } else {
          reads.set(key, { status: "pending" });
          settled = false;
        }
      }
      if (!settled) break;
    }
    return reads;
  }).pipe(Atom.withLabel("web-day-film:reads")),
);
