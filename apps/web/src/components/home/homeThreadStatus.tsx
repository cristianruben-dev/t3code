import { T } from "gt-react";

import { AgentElapsed } from "../chat/AgentElapsed";
import { resolveWorkingStartedAt } from "../Sidebar.logic";
import { homeReviewReason, type HomeThread } from "./homeSections.logic";

export function WorkingElapsed({ thread }: { readonly thread: HomeThread }) {
  const startedAt = resolveWorkingStartedAt(thread);
  return startedAt === null ? null : (
    <AgentElapsed
      environmentId={thread.environmentId}
      agent={{ status: "running", startedAt, completedAt: null }}
    />
  );
}

export function ReviewReason({ thread }: { readonly thread: HomeThread }) {
  switch (homeReviewReason(thread)) {
    case "failed":
      return (
        <span className="text-destructive">
          <T>Failed</T>
        </span>
      );
    case "limited":
      return (
        <span className="text-warning-foreground">
          <T>Usage limit</T>
        </span>
      );
    case "plan":
      return (
        <span className="text-foreground">
          <T>Plan ready</T>
        </span>
      );
    case "done":
      return (
        <span className="text-success">
          <T context="a thread finished its work">Done</T>
        </span>
      );
  }
}
