import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import {
  useAllEnvironmentShellsBootstrapped,
  useProject,
  useServerConfigs,
} from "~/state/entities";
import { useEnvironment } from "~/state/environments";
import { settleAndAdvance } from "~/settleAndAdvance";
import { threadTriagePermitted } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";

import { AgentElapsed } from "../chat/AgentElapsed";
import { ProjectFavicon } from "../ProjectFavicon";
import { RelativeTime } from "../RelativeTime";
import { resolveWorkingStartedAt } from "../Sidebar.logic";
import { SidebarSubagentTree } from "../SubagentTree";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { HomeMachines } from "./HomeMachines";
import { HomeRequest } from "./HomeNeedsCard";
import { HomeProjects } from "./HomeProjects";
import { homeReviewReason, type HomeThread } from "./homeSections.logic";
import { listMotion } from "./listMotion";
import { useHomeSections } from "./useHomeSections";

const CARD = "home-rise overflow-hidden rounded-2xl border border-border bg-card";

const threadRefOf = (thread: HomeThread) => scopeThreadRef(thread.environmentId, thread.id);
const threadKeyOf = (thread: HomeThread) => scopedThreadKey(threadRefOf(thread));
const riseOrder = (index: number) => ({ "--home-rise": Math.min(index, 8) }) as CSSProperties;

/** The link covers its row, so the row's own controls sit above it. */
function ThreadHeading({ thread, end }: { readonly thread: HomeThread; readonly end: ReactNode }) {
  const project = useProject({ environmentId: thread.environmentId, projectId: thread.projectId });
  const environment = useEnvironment(thread.environmentId);
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <Link
          to="/$environmentId/$threadId"
          params={buildThreadRouteParams(threadRefOf(thread))}
          className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          {thread.title}
        </Link>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {project ? (
            <>
              <ProjectFavicon project={project} className="size-3.5 shrink-0" />
              <span className="truncate">{project.title}</span>
            </>
          ) : null}
          {project && environment ? <span aria-hidden>·</span> : null}
          {environment ? <span className="truncate">{environment.label}</span> : null}
        </div>
      </div>
      <div className="relative shrink-0 text-xs text-muted-foreground tabular-nums">
        <div className="transition-transform duration-200 ease-out group-hover/home-row:-translate-x-5 motion-reduce:transition-none">
          {end}
        </div>
        <ChevronRightIcon className="absolute top-0 -right-1 size-4 -translate-x-1 opacity-0 transition-[translate,opacity] duration-200 ease-out group-hover/home-row:translate-x-0 group-hover/home-row:opacity-60 motion-reduce:transition-none" />
      </div>
    </div>
  );
}

function Section(props: {
  readonly id: string;
  readonly title: string;
  readonly count?: number;
  readonly children: ReactNode;
}) {
  return (
    <section data-motion-key={`section:${props.id}`} aria-labelledby={`home-${props.id}`}>
      <h2 id={`home-${props.id}`} className="mb-2.5 flex gap-2 text-sm font-medium">
        {props.title}
        {props.count === undefined ? null : (
          <span className="font-normal text-muted-foreground tabular-nums">{props.count}</span>
        )}
      </h2>
      {props.children}
    </section>
  );
}

function ThreadRows(props: {
  readonly threads: ReadonlyArray<HomeThread>;
  readonly riseFrom: number;
  readonly kind: "working" | "review" | "recent";
}) {
  return (
    <ul data-home-card className={`${CARD} m-0 list-none p-0`} style={riseOrder(props.riseFrom)}>
      {props.threads.map((thread) => (
        <li
          key={threadKeyOf(thread)}
          data-motion-key={threadKeyOf(thread)}
          className="group/home-row border-border not-first:border-t"
        >
          <div className="relative px-4 py-3 transition-colors duration-200 hover:bg-foreground/[0.04]">
            <ThreadHeading thread={thread} end={<RowEnd thread={thread} kind={props.kind} />} />
          </div>
          {props.kind === "working" ? (
            <SidebarSubagentTree
              threadRef={threadRefOf(thread)}
              runningCount={thread.runningSubagentCount ?? 0}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function WorkingElapsed({ thread }: { readonly thread: HomeThread }) {
  const startedAt = resolveWorkingStartedAt(thread);
  return startedAt === null ? null : (
    <AgentElapsed agent={{ status: "running", startedAt, completedAt: null }} />
  );
}

function ReviewReason({ thread }: { readonly thread: HomeThread }) {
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

/** Files a looked-at thread away without opening it. */
function SettleButton({ thread }: { readonly thread: HomeThread }) {
  const gt = useGT();
  const loaded = useServerConfigs().has(thread.environmentId);
  if (!loaded || !threadTriagePermitted(thread.environmentId)) return null;
  return (
    <Button
      size="icon-xs"
      variant="ghost-muted"
      className="relative z-10 -my-1"
      aria-label={gt`Settle thread`}
      title={gt`Settle thread`}
      onClick={() => settleAndAdvance(threadRefOf(thread))}
    >
      <CheckIcon aria-hidden />
    </Button>
  );
}

function RowEnd(props: {
  readonly thread: HomeThread;
  readonly kind: "working" | "review" | "recent";
}) {
  switch (props.kind) {
    case "working":
      return <WorkingElapsed thread={props.thread} />;
    case "review":
      return (
        <span className="flex items-center gap-2">
          <span className="opacity-0 transition-opacity group-hover/home-row:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
            <SettleButton thread={props.thread} />
          </span>
          <ReviewReason thread={props.thread} />
        </span>
      );
    case "recent":
      return <RelativeTime timestamp={props.thread.updatedAt} />;
  }
}

/** What waits on the user, what runs, and what finished, over every project and machine. */
export function HomePage() {
  const gt = useGT();
  const sections = useHomeSections();
  const { needsYou, working, review, recent } = sections;
  const loaded = useAllEnvironmentShellsBootstrapped();
  const calm = loaded && needsYou.length + working.length + review.length === 0;
  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, gt({ context: "the home screen" })`Home`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="@container/home flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron}>
          <WorkspaceBreadcrumb ariaLabel={gt({ context: "the home screen" })`Home`}>
            <WorkspaceBreadcrumbItem current>
              <h1 className="truncate">
                <T context="the home screen">Home</T>
              </h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
        </WorkspacePageHeader>
        <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <WorkspacePageContainer
            width="expanded"
            className="gap-8 @3xl/home:flex-row @3xl/home:items-start"
          >
            <div ref={listMotion} className="relative flex min-w-0 flex-1 flex-col gap-7">
              {calm ? (
                <div data-motion-key="calm" className="home-rise py-6">
                  <p className="text-xl font-medium">
                    <T>Nothing needs you</T>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <T>Threads that ask, run, or finish show up here.</T>
                  </p>
                </div>
              ) : null}
              {needsYou.length > 0 ? (
                <Section id="needs-you" title={gt`Needs you`} count={needsYou.length}>
                  <div className="flex flex-col gap-2.5">
                    {needsYou.map((thread, index) => (
                      <article
                        key={threadKeyOf(thread)}
                        data-home-card
                        data-motion-key={threadKeyOf(thread)}
                        className={`${CARD} group/home-row relative px-4 py-3.5`}
                        style={riseOrder(index)}
                      >
                        <ThreadHeading
                          thread={thread}
                          end={
                            thread.pendingUserInputAt ? (
                              <RelativeTime timestamp={thread.pendingUserInputAt} />
                            ) : null
                          }
                        />
                        <div className="relative z-10 empty:hidden">
                          <HomeRequest thread={thread} />
                        </div>
                      </article>
                    ))}
                  </div>
                </Section>
              ) : null}
              {working.length > 0 ? (
                <Section
                  id="working"
                  title={gt({ context: "section of threads that are running" })`Working`}
                  count={working.length}
                >
                  <ThreadRows threads={working} riseFrom={needsYou.length} kind="working" />
                </Section>
              ) : null}
              {review.length > 0 ? (
                <Section id="review" title={gt`Ready to review`} count={review.length}>
                  <ThreadRows threads={review} riseFrom={needsYou.length + 1} kind="review" />
                </Section>
              ) : null}
              {recent.length > 0 ? (
                <Section
                  id="recent"
                  title={gt({ context: "section of recently used threads" })`Recent`}
                >
                  <ThreadRows threads={recent} riseFrom={needsYou.length + 2} kind="recent" />
                </Section>
              ) : null}
            </div>
            <div className="flex w-full flex-col gap-4 @3xl/home:w-68 @3xl/home:shrink-0 @3xl/home:pt-7.5">
              <HomeProjects {...sections} />
              <HomeMachines />
            </div>
          </WorkspacePageContainer>
        </div>
      </div>
    </SidebarInset>
  );
}
