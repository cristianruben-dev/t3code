import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

const RECENT_COUNT = 5;

export type HomeThread = EnvironmentThreadShell;

export interface HomeSections {
  readonly needsYou: ReadonlyArray<HomeThread>;
  readonly working: ReadonlyArray<HomeThread>;
  readonly review: ReadonlyArray<HomeThread>;
  readonly recent: ReadonlyArray<HomeThread>;
}

const isPlanReady = (thread: HomeThread) =>
  thread.interactionMode === "plan" && thread.hasActionableProposedPlan;

type HomeSection = keyof HomeSections;

function homeSection(thread: HomeThread): HomeSection {
  const status = resolveThreadListRowStatus(thread);
  if (status === "approval" || status === "input" || status === "request") return "needsYou";
  // A thread of a machine that is not connected only looks busy.
  if (status === "connecting" || status === "reconnecting" || status === "offline") return "recent";
  if (isThreadWorking(thread) || status === "preparing") return "working";
  if (
    status === "failed" ||
    status === "limited" ||
    isPlanReady(thread) ||
    hasUnseenCompletion(thread)
  ) {
    return "review";
  }
  return "recent";
}

interface HomeInput {
  readonly threads: ReadonlyArray<HomeThread>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  /** Environments that support snoozing and settling, as in the sidebar. */
  readonly serverConfigs: ReadonlyMap<EnvironmentId, unknown>;
  readonly now: string;
}

/** Every thread the home shows, with its section; a parked thread only while it waits on the user. */
function classifyOpenThreads(input: HomeInput) {
  const placed: Array<readonly [HomeThread, HomeSection]> = [];
  for (const thread of filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  })) {
    const section = homeSection(thread);
    const supported = input.serverConfigs.has(thread.environmentId);
    const parked =
      supported &&
      (thread.settledOverride === "settled" || effectiveSnoozed(thread, { now: input.now }));
    if (parked && section !== "needsYou") continue;
    placed.push([thread, section]);
  }
  return placed;
}

const newestFirst = (left: HomeThread, right: HomeThread) =>
  left.updatedAt < right.updatedAt ? 1 : left.updatedAt > right.updatedAt ? -1 : 0;

/** Every open thread under the one thing it wants from the user. */
export function openThreadSections(input: HomeInput): HomeSections {
  const sections: Record<HomeSection, HomeThread[]> = {
    needsYou: [],
    working: [],
    review: [],
    recent: [],
  };
  for (const [thread, section] of classifyOpenThreads(input)) sections[section].push(thread);
  for (const list of Object.values(sections)) list.sort(newestFirst);
  return sections;
}

/** The open threads, the idle ones only as recents. */
export function homeSections(input: HomeInput): HomeSections {
  const sections = openThreadSections(input);
  return { ...sections, recent: sections.recent.slice(0, RECENT_COUNT) };
}

export function countNeedsYou(input: HomeInput): number {
  let count = 0;
  for (const [, section] of classifyOpenThreads(input)) if (section === "needsYou") count++;
  return count;
}

export function homeReviewReason(thread: HomeThread): "failed" | "limited" | "plan" | "done" {
  const status = resolveThreadListRowStatus(thread);
  if (status === "failed" || status === "limited") return status;
  return isPlanReady(thread) ? "plan" : "done";
}
