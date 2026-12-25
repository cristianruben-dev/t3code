import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  deriveLatestContextWindowSnapshot,
  keptProviderTurns,
  latestProviderTurnTokenUsage,
} from "@t3tools/client-runtime/state/context-window";

import { useQuietThreadProjection } from "~/state/entities";

/** How full the thread's context window is, from 0 to 1, as the chat's meter reads it; null when unknown. */
export function useContextFill(threadRef: ScopedThreadRef): number | null {
  const projection = useQuietThreadProjection(threadRef)?.projection;
  if (projection === undefined) return null;
  const providerThread = projection.providerThreads.find(
    (thread) => thread.id === projection.thread.activeProviderThreadId,
  );
  const snapshot = deriveLatestContextWindowSnapshot(
    projection.visibleTurnItems,
    latestProviderTurnTokenUsage(keptProviderTurns(projection), projection, providerThread),
    providerThread,
  );
  if (snapshot?.usedPercentage == null) return null;
  return Math.min(1, Math.max(0, snapshot.usedPercentage / 100));
}
