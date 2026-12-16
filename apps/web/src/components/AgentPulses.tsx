import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { useEffect, useRef, type CSSProperties } from "react";

import { createAgentPulse, type AgentPulseKind } from "~/lib/agentPulse";
import { useDelegatedUnderParent, useQuietThreadShells } from "~/state/entities";

type AgentState = "asking" | "working" | "failed" | "resting";

function agentState(thread: EnvironmentThreadShell): AgentState | null {
  switch (resolveThreadListStatus(thread)) {
    case "approval":
    case "input":
    case "action":
    case "request":
      return "asking";
    case "preparing":
    case "working":
    case "waiting":
      return "working";
    case "failed":
    case "limited":
      return "failed";
    case "ready":
      return "resting";
    case "connecting":
    case "reconnecting":
    case "offline":
      return null;
  }
}

function pulseFor(
  before: AgentState | undefined,
  after: AgentState,
  thread: EnvironmentThreadShell,
): AgentPulseKind | null {
  if (before === undefined || before === after) return null;
  if (after === "asking") return "ask";
  if (before !== "working") return null;
  if (after === "failed") return "ask";
  const stopped =
    thread.latestRun?.status === "interrupted" || thread.latestRun?.status === "cancelled";
  return after === "resting" && !stopped ? "done" : null;
}

/** A wave through the window's backdrop when an agent asks for the user or finishes. */
export function AgentPulses() {
  const threads = filterVisibleThreadListThreads(useQuietThreadShells(), {
    delegatedUnderParent: useDelegatedUnderParent(),
  });
  const canvas = useRef<HTMLCanvasElement>(null);
  const pulse = useRef<ReturnType<typeof createAgentPulse>>(null);
  const states = useRef(new Map<string, AgentState>());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a wave answers a change of the threads, not a render.
  useEffect(() => {
    if (!canvas.current) return;
    if (pulse.current === null) pulse.current = createAgentPulse(canvas.current);
    for (const thread of threads) {
      const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
      const after = agentState(thread);
      // A lost connection says nothing about the agent.
      if (after === null) continue;
      const kind = pulseFor(states.current.get(key), after, thread);
      states.current.set(key, after);
      if (kind !== null) pulse.current(kind, key);
    }
  }, [threads]);
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-1 size-full text-primary caret-info"
      style={{ columnGap: "var(--agent-pulse-cell)" } as CSSProperties}
    />
  );
}
