import { useNowMinute } from "~/hooks/useNowMinute";
import { useDelegatedUnderParent, useQuietThreadShells, useServerConfigs } from "~/state/entities";

import { countNeedsYou, homeSections, openThreadSections } from "./homeSections.logic";

function useHomeInput() {
  const minute = useNowMinute();
  return {
    threads: useQuietThreadShells(),
    delegatedUnderParent: useDelegatedUnderParent(),
    serverConfigs: useServerConfigs(),
    now: `${minute}:00Z`,
  };
}

export function useHomeSections() {
  return homeSections(useHomeInput());
}

export function useOpenThreadSections() {
  return openThreadSections(useHomeInput());
}

export function useNeedsYouCount() {
  return countNeedsYou(useHomeInput());
}
