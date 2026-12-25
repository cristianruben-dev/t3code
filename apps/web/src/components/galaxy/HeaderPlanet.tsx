import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";

import type { GalaxyStatus } from "~/lib/agentGalaxy";
import { planetPortrait } from "~/lib/planetPortrait";
import { useThreadShell } from "~/state/entities";

import { homeReviewReason, type HomeThread } from "../home/homeSections.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** The status the galaxy gives the thread, sorted as the home sorts it. */
function planetStatus(thread: HomeThread): GalaxyStatus {
  const status = resolveThreadListRowStatus(thread);
  if (status === "approval" || status === "input" || status === "request") return "needsYou";
  if (status === "connecting" || status === "reconnecting" || status === "offline") return "idle";
  if (isThreadWorking(thread) || status === "preparing") return "working";
  const planReady = thread.interactionMode === "plan" && thread.hasActionableProposedPlan;
  if (status === "failed" || status === "limited" || planReady || hasUnseenCompletion(thread)) {
    const reason = homeReviewReason(thread);
    return reason === "plan" ? "done" : reason;
  }
  return "idle";
}

const DOT: Record<GalaxyStatus, string | null> = {
  needsYou: "bg-primary",
  working: "bg-info",
  done: "bg-success",
  failed: "bg-destructive",
  limited: "bg-primary",
  idle: null,
};

/** The agent's planet, small, beside the thread title; it leads to the planet in the galaxy. */
export function HeaderPlanet({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const thread = useThreadShell(threadRef);
  const key = scopedThreadKey(threadRef);
  const status = thread === null ? "idle" : planetStatus(thread);
  const image = planetPortrait(key, status);
  if (image === null) return null;
  const label = gt`Show in galaxy`;
  const dot = DOT[status];
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Link
          to="/galaxy"
          search={{ planet: key }}
          aria-label={label}
          className="relative mr-2 inline-flex size-5 shrink-0 rounded-full transition-transform hover:scale-110 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:scale-100"
        />
      }
    >
      <img src={image} alt="" draggable={false} className="size-5" />
      {dot === null ? null : (
        <span
          aria-hidden
          className={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-background ${dot}`}
        />
      )}
    </SharedTooltipTrigger>
  );
}
