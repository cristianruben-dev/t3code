import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { T, useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useSidebarProjectGroups } from "~/hooks/useSidebarProjectGroups";
import { buildSidebarProjectPickerEntries } from "~/sidebarProjectGrouping";

import { ProjectFavicon } from "../ProjectFavicon";
import type { HomeSections, HomeThread } from "./homeSections.logic";

const SHOWN_PROJECTS = 6;

/** Each project with what its threads are up to; picking one starts a thread in it. */
export function HomeProjects({ needsYou, working, review }: HomeSections) {
  const gt = useGT();
  const startThread = useNewThreadHandler();
  const groups = useSidebarProjectGroups()
    .filter((group) => !group.archived)
    .slice(0, SHOWN_PROJECTS);
  if (groups.length === 0) return null;
  return (
    <section
      data-home-card
      aria-labelledby="home-projects"
      className="home-rise overflow-hidden rounded-2xl border border-border bg-card"
    >
      <h2 id="home-projects" className="px-4 pt-3 pb-1 text-sm font-medium">
        <T>Projects</T>
      </h2>
      <ul className="m-0 list-none p-0 pb-1.5">
        {groups.map((group) => {
          const members = new Set(group.memberProjectRefs.map(scopedProjectKey));
          const countOf = (threads: ReadonlyArray<HomeThread>) =>
            threads.filter((thread) =>
              members.has(
                scopedProjectKey(scopeProjectRef(thread.environmentId, thread.projectId)),
              ),
            ).length;
          const waitingCount = countOf(needsYou);
          const workingCount = countOf(working);
          const reviewCount = countOf(review);
          const states: ReactNode[] = [];
          if (waitingCount > 0) {
            states.push(
              <span key="waiting" className="text-primary">
                {gt`${{ count: waitingCount }} waiting`}
              </span>,
            );
          }
          if (workingCount > 0) {
            states.push(<span key="working">{gt`${{ count: workingCount }} working`}</span>);
          }
          if (reviewCount > 0) {
            states.push(<span key="review">{gt`${{ count: reviewCount }} to review`}</span>);
          }
          return (
            <li key={group.projectKey}>
              <button
                type="button"
                className="group/home-project flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-start text-sm outline-none transition-colors duration-200 hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => {
                  const [entry] = buildSidebarProjectPickerEntries({
                    groups: [group],
                    preferredProjectRef: null,
                  });
                  const target = entry?.targetProject ?? group;
                  void startThread(scopeProjectRef(target.environmentId, target.id));
                }}
              >
                <ProjectFavicon
                  project={group}
                  fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
                  className="size-4 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{group.displayName}</span>
                  {states.length > 0 ? (
                    <span className="flex flex-wrap gap-x-2.5 text-xs text-muted-foreground tabular-nums">
                      {states}
                    </span>
                  ) : null}
                </span>
                <span className="sr-only">
                  {gt`New thread in ${{ project: group.displayName }}`}
                </span>
                <PlusIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover/home-project:text-foreground"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
