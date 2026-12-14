import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { part, plural, useGT } from "gt-react";
import { useEffect } from "react";

import type { GalaxyStatus } from "~/lib/agentGalaxy";

import { homeReviewReason, type HomeThread } from "../home/homeSections.logic";
import { useOpenThreadSections } from "../home/useHomeSections";
import { galaxyPalette, galaxyStatusColors, useGalaxyColors } from "./galaxyPalette";
import { setMiniGalaxyInput, useMiniGalaxyOpen, type MiniGalaxyInput } from "./miniGalaxy";

const keyOf = (thread: HomeThread) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

function MiniGalaxyFeed() {
  const gt = useGT();
  const { needsYou, working, review } = useOpenThreadSections();
  const colors = useGalaxyColors();
  const status = galaxyStatusColors(colors);
  const planet = (thread: HomeThread, status: GalaxyStatus) => ({
    key: keyOf(thread),
    status,
    title: thread.title,
  });
  const tallies: MiniGalaxyInput["tallies"][number][] = [];
  if (needsYou.length > 0) {
    tallies.push({
      tone: "needsYou",
      text: gt`${plural(
        { count: needsYou.length },
        {
          one: part`${{ count: needsYou.length }} needs you`,
          other: part`${{ count: needsYou.length }} need you`,
        },
      )}`,
    });
  }
  if (working.length > 0) {
    tallies.push({ tone: "working", text: gt`${{ count: working.length }} working` });
  }
  if (review.length > 0) {
    tallies.push({ tone: "review", text: gt`${{ count: review.length }} to review` });
  }
  const input: MiniGalaxyInput = {
    planets: [
      ...needsYou.map((thread) => planet(thread, "needsYou")),
      ...working.map((thread) => planet(thread, "working")),
      ...review.map((thread) => {
        const reason = homeReviewReason(thread);
        return planet(thread, reason === "plan" ? "done" : reason);
      }),
    ],
    tallies,
    idleText: gt`No agent is at work`,
    palette: galaxyPalette(colors),
    ink: {
      attention: status.attention,
      working: status.working,
      done: status.done,
      text: colors.text,
      muted: colors.mutedForeground,
      canvas: colors.canvas,
    },
  };
  const serialized = JSON.stringify(input);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the floating window is drawn outside React.
  useEffect(() => {
    setMiniGalaxyInput(JSON.parse(serialized));
  }, [serialized]);
  return null;
}

/** Feeds the floating galaxy while it is open. Its window and engine live in miniGalaxy.ts. */
export function MiniGalaxyHost() {
  return useMiniGalaxyOpen() ? <MiniGalaxyFeed /> : null;
}
