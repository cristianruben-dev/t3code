import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { part, plural, T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ClapperboardIcon,
  MessageCircleQuestionIcon,
  StarIcon,
  SunDimIcon,
  SunIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { resolveSubagentMetadata } from "@t3tools/client-runtime/state/subagent-display";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useMessages } from "gt-react";

import { isElectron } from "~/env";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useClientSettings } from "~/hooks/useSettings";
import { useNowMinute } from "~/hooks/useNowMinute";
import {
  createAgentGalaxy,
  GALAXY_SUN_KEY,
  type AgentGalaxy,
  type GalaxyMoonTone,
  type GalaxyStatus,
} from "~/lib/agentGalaxy";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { settleAndAdvance } from "~/settleAndAdvance";
import { useAllEnvironmentShellsBootstrapped, useProject } from "~/state/entities";
import {
  useEnvironment,
  useEnvironmentMachines,
  useEnvironmentProviders,
} from "~/state/environments";
import { environmentThreadDetails } from "~/state/threads";
import { threadTriagePermitted } from "~/state/use-orchestration-command";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { buildThreadRouteParams } from "~/threadRoutes";

import { HomeRequest } from "../home/HomeNeedsCard";
import { homeReviewReason, type HomeThread } from "../home/homeSections.logic";
import { ReviewReason, WorkingElapsed } from "../home/homeThreadStatus";
import { AgentElapsed } from "../chat/AgentElapsed";
import { useOpenThreadSections } from "../home/useHomeSections";
import { threadRelationshipStatusLabel } from "../chat/ThreadRelationshipIcon";
import { RelativeTime } from "../RelativeTime";
import {
  DockAvatar,
  SubagentCardRows,
  subagentTone,
  useRunsSubagents,
  useVisibleSubagents,
  type SubagentTreeEntry,
} from "../SubagentTree";
import { sidebarProviderEntriesAtom } from "../Sidebar";
import {
  SidebarProviderStack,
  SidebarThreadTooltip,
  ThreadDetailLines,
  useThreadDetails,
  type SidebarProviderEntry,
} from "../sidebar/SidebarThreadRow";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { FilmBar } from "./FilmBar";
import { filmSceneAt } from "./film.logic";
import { finishedByDay } from "./finishedTasks.logic";
import { galaxyPalette, galaxyThemeStyle, useGalaxyColors } from "./galaxyPalette";
import { GalaxyQualityMenu } from "./GalaxyQualityMenu";
import { useGalaxyQuality } from "./useGalaxyQuality";
import { MiniGalaxyButton } from "./MiniGalaxyButton";
import { PlanetReply } from "./PlanetReply";
import { useContextFill } from "./useContextFill";
import { useDayFilm } from "./useDayFilm";
import { useFinishedTasks } from "./useFinishedTasks";
import { useSharedEdits } from "./useSharedEdits";
import { useUsageSun, type SunUsage, type SunWindow } from "./useUsageSun";

/** More rocks than this only crowd the belt; the newest stay. */
const MAX_IDLE = 48;
// The page header floats over the sky, and the planet's card (left-4, w-80) beside it.
const INSETS = { top: 52, bottom: 56, left: 336 };
const SHOW_IDLE_KEY = "t3code.galaxyShowsIdle";

interface Planet {
  readonly key: string;
  readonly thread: HomeThread;
  readonly status: GalaxyStatus;
  /** Drawn from the film of the day, not from now. */
  readonly past?: boolean;
}

/** The memory of an agent starts to cloud its planet once it is more than this full. */
const HAZE_FROM = 0.55;

const threadRefOf = (thread: HomeThread) => scopeThreadRef(thread.environmentId, thread.id);

function toPlanet(thread: HomeThread, status: GalaxyStatus): Planet {
  return { key: scopedThreadKey(threadRefOf(thread)), thread, status };
}

function reviewStatus(thread: HomeThread): GalaxyStatus {
  const reason = homeReviewReason(thread);
  return reason === "plan" ? "done" : reason;
}

function PastStatus({ status }: { readonly status: GalaxyStatus }) {
  switch (status) {
    case "needsYou":
      return (
        <span className="text-primary">
          <T>Asked for you</T>
        </span>
      );
    case "working":
      return <T>Working</T>;
    case "done":
      return <T>Finished</T>;
    case "failed":
    case "limited":
      return (
        <span className="text-destructive">
          <T>Stopped</T>
        </span>
      );
    case "idle":
      return null;
  }
}

function PlanetStatus({ planet }: { readonly planet: Planet }) {
  const { thread, status } = planet;
  if (planet.past) return <PastStatus status={status} />;
  switch (status) {
    case "needsYou":
      return (
        <span className="inline-flex items-center gap-1 text-primary">
          <MessageCircleQuestionIcon aria-hidden className="size-3.5" />
          <T>Needs you</T>
        </span>
      );
    case "working":
      return <WorkingElapsed thread={thread} />;
    case "idle":
      return <RelativeTime timestamp={thread.updatedAt} />;
    case "failed":
    case "limited":
    case "done":
      return <ReviewReason thread={thread} />;
  }
}

const MOON_TEXT: Record<GalaxyMoonTone, string> = {
  attention: "text-primary",
  active: "text-info",
  done: "text-success",
  failed: "text-destructive",
  stopped: "text-muted-foreground",
};

/** The subagents of a planet as moons; near the planet the user looks at, each can be picked. */
function MoonsOf(props: {
  readonly galaxy: AgentGalaxy;
  readonly planetKey: string;
  readonly thread: HomeThread;
  readonly near: boolean;
  readonly onPick: (key: string) => void;
}) {
  const { galaxy, planetKey } = props;
  const rows = useVisibleSubagents(threadRefOf(props.thread));
  const moons = JSON.stringify(
    rows.map((entry) => ({ key: entry.key, tone: subagentTone(entry) })),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the moons are drawn on a canvas.
  useEffect(() => {
    galaxy.setMoons(planetKey, JSON.parse(moons));
  }, [galaxy, planetKey, moons]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the canvas keeps moons until told.
  useEffect(() => () => galaxy.setMoons(planetKey, []), [galaxy, planetKey]);
  if (!props.near) return null;
  return rows.map((entry) => (
    <MoonItem
      key={entry.key}
      environmentId={props.thread.environmentId}
      galaxy={galaxy}
      planetKey={planetKey}
      entry={entry}
      onPick={props.onPick}
    />
  ));
}

function MoonItem(props: {
  readonly environmentId: EnvironmentId;
  readonly galaxy: AgentGalaxy;
  readonly planetKey: string;
  readonly entry: SubagentTreeEntry;
  readonly onPick: (key: string) => void;
}) {
  const { galaxy, planetKey, entry } = props;
  const follow = (item: HTMLSpanElement | null) => {
    const [hit, label] = item?.children ?? [];
    if (!(hit instanceof HTMLElement) || !(label instanceof HTMLElement)) return;
    return galaxy.attachMoon(planetKey, entry.key, { hit, label });
  };
  return (
    <span ref={follow}>
      <button
        type="button"
        data-galaxy-planet
        aria-label={entry.title}
        onClick={() => props.onPick(entry.key)}
        className="invisible absolute -top-[50px] -left-[50px] z-500 size-[100px] cursor-pointer rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <span className="galaxy-label pointer-events-none absolute top-0 left-0 z-500 max-w-40 text-center text-xs opacity-0 transition-opacity duration-200">
        <span className="block truncate font-medium">{entry.title}</span>
        <span className={cn("block tabular-nums", MOON_TEXT[subagentTone(entry)])}>
          <AgentElapsed
            environmentId={entry.remote?.environmentId ?? props.environmentId}
            agent={entry}
          />
        </span>
      </span>
    </span>
  );
}

/** Clouds the planet of an agent whose memory fills up. */
function HazeOf(props: {
  readonly galaxy: AgentGalaxy;
  readonly planetKey: string;
  readonly thread: HomeThread;
}) {
  const { galaxy, planetKey } = props;
  const fill = useContextFill(threadRefOf(props.thread)) ?? 0;
  const haze = Math.round(Math.max(0, (fill - HAZE_FROM) / (1 - HAZE_FROM)) * 20) / 20;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the planets are drawn on a canvas.
  useEffect(() => {
    galaxy.setHaze(planetKey, haze * 0.85);
  }, [galaxy, planetKey, haze]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the canvas keeps the haze until told.
  useEffect(() => () => galaxy.setHaze(planetKey, 0), [galaxy, planetKey]);
  return null;
}

function PlanetItem(props: {
  readonly galaxy: AgentGalaxy;
  readonly planet: Planet;
  readonly near: boolean;
  readonly onPick: (key: string) => void;
  readonly onPickMoon: (key: string) => void;
}) {
  const { galaxy, planet, onPick } = props;
  const { key, thread } = planet;
  const runsSubagents = useRunsSubagents(threadRefOf(thread), thread.runningSubagentCount ?? 0);
  const follow = (item: HTMLLIElement | null) => {
    const [hit, label] = item?.children ?? [];
    if (!(hit instanceof HTMLElement) || !(label instanceof HTMLElement)) return;
    return galaxy.attach(key, { hit, label });
  };
  return (
    <li ref={follow}>
      <button
        type="button"
        data-galaxy-planet
        data-agent-star={key}
        aria-label={thread.title}
        onClick={() => onPick(key)}
        className="invisible absolute -top-[50px] -left-[50px] size-[100px] cursor-pointer rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <span className="galaxy-label pointer-events-none absolute top-0 left-0 z-500 max-w-48 text-center opacity-0 transition-opacity duration-200">
        <span className="block truncate text-sm font-medium">{thread.title}</span>
        <span className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          <SidebarProviderStack
            thread={thread}
            providerEntryByInstanceId={useProviderEntries(thread)}
          />
          <PlanetStatus planet={planet} />
        </span>
      </span>
      {runsSubagents && !planet.past ? (
        <MoonsOf
          galaxy={galaxy}
          planetKey={key}
          thread={thread}
          near={props.near}
          onPick={props.onPickMoon}
        />
      ) : null}
      {planet.status === "working" && !planet.past ? (
        <HazeOf galaxy={galaxy} planetKey={key} thread={thread} />
      ) : null}
    </li>
  );
}

function HoverQuestion({ thread }: { readonly thread: HomeThread }) {
  const pending = useAtomValue(environmentThreadDetails.pendingRequestsAtom(threadRefOf(thread)));
  const question = pending?.userInputs[0]?.questions[0]?.question;
  return question ? <p className="line-clamp-3 text-sm">{question}</p> : null;
}

const NO_ENTRIES: ReadonlyMap<string, SidebarProviderEntry> = new Map();

function useProviderEntries(thread: HomeThread) {
  return useAtomValue(sidebarProviderEntriesAtom).get(thread.environmentId) ?? NO_ENTRIES;
}

/** What the thread's sidebar card shows. */
function usePlanetDetails(thread: HomeThread, followCheckout: boolean) {
  const project = useProject({ environmentId: thread.environmentId, projectId: thread.projectId });
  const environment = useEnvironment(thread.environmentId);
  const machines = useEnvironmentMachines();
  const details = useThreadDetails({
    thread,
    project,
    providerEntryByInstanceId: useProviderEntries(thread),
    followCheckout,
  });
  return {
    ...details,
    projectIconFallbacks: [],
    projectDisplayName: project?.title ?? null,
    environmentLabel: environment?.label ?? null,
    environmentMachine: machines.get(thread.environmentId) ?? ("server" as const),
  };
}

/** What the planet under the pointer is, beside it. The planet itself takes the clicks. */
/** What the sun knows: how much of the plan is left. */
interface SunReport {
  readonly usage: SunUsage;
  readonly now: number;
}

function HoverCard(props: {
  readonly galaxy: AgentGalaxy;
  readonly planets: ReadonlyArray<Planet>;
  readonly pickedKey: string | null;
  readonly sun: SunReport;
}) {
  const { galaxy } = props;
  const key = useSyncExternalStore(galaxy.subscribeHover, galaxy.hoveredKey);
  if (key === GALAXY_SUN_KEY) return <SunCardBody galaxy={galaxy} report={props.sun} />;
  const planet = props.planets.find((option) => option.key === key);
  if (planet === undefined || key === props.pickedKey) return null;
  return <HoverCardBody key={key} galaxy={galaxy} planet={planet} />;
}

function HoverCardBody(props: { readonly galaxy: AgentGalaxy; readonly planet: Planet }) {
  const { galaxy, planet } = props;
  const { thread, status } = planet;
  const details = usePlanetDetails(thread, false);
  const place = (element: HTMLElement | null) =>
    element === null ? undefined : galaxy.attachCard(element);
  return (
    <div
      ref={place}
      aria-hidden
      data-galaxy-card
      className="pointer-events-none absolute top-0 left-0 z-600 w-72"
    >
      <span className="galaxy-card-tie absolute h-px w-4 bg-foreground/40" />
      <div className="galaxy-card-rise dropdown-glass rounded-md px-2 py-1 text-xs text-popover-foreground shadow-xl shadow-black/25">
        <SidebarThreadTooltip {...details} />
        <div className="px-1.5 pb-2 empty:hidden">
          {status === "needsYou" ? <HoverQuestion thread={thread} /> : null}
        </div>
        <div className="-mx-2 empty:hidden">
          <SubagentCardRows
            threadRef={threadRefOf(thread)}
            runningCount={thread.runningSubagentCount ?? 0}
            limit={3}
          />
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-border/60 px-1.5 py-2 text-muted-foreground tabular-nums">
          <span>
            <PlanetStatus planet={planet} />
          </span>
          <span className="shrink-0">
            <T>Click to get closer</T>
          </span>
        </div>
      </div>
    </div>
  );
}

/** What is left of a limit, worded as the app's setting asks. */
function limitAmount(window: SunWindow, showUsed: boolean, gt: ReturnType<typeof useGT>) {
  return showUsed
    ? gt`${{ percent: Math.round(window.usedPercent) }}% used`
    : gt`${{ percent: Math.round(window.remainingPercent) }}% left`;
}

function SunCardBody(props: { readonly galaxy: AgentGalaxy; readonly report: SunReport }) {
  const { galaxy, report } = props;
  const { usage } = report;
  const gt = useGT();
  const m = useMessages();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const place = (element: HTMLElement | null) =>
    element === null ? undefined : galaxy.attachCard(element);
  return (
    <div
      ref={place}
      aria-hidden
      data-galaxy-card
      className="pointer-events-none absolute top-0 left-0 z-600 w-72"
    >
      <span className="galaxy-card-tie absolute h-px w-4 bg-foreground/40" />
      <div className="galaxy-card-rise dropdown-glass grid gap-2.5 rounded-md p-2.5 text-xs text-popover-foreground shadow-xl shadow-black/25">
        <div className="flex items-center gap-1.5 px-1.5">
          <SunIcon aria-hidden className="size-3.5 text-primary" />
          <span className="font-medium">
            <T>Plan limits</T>
          </span>
          <span className="ms-auto text-2xs text-muted-foreground">
            <T>Click to recenter</T>
          </span>
        </div>
        {usage.providers.map((provider) => (
          <div key={provider.driver} className="grid gap-0.5">
            <span className="flex items-center gap-1.5 px-1.5 text-2xs text-muted-foreground">
              <span
                aria-hidden
                className="size-1.5 rounded-full"
                style={{ backgroundColor: provider.color }}
              />
              {provider.name}
            </span>
            {provider.windows.map((window) => {
              const shown = showUsed ? window.usedPercent : window.remainingPercent;
              const untilReset =
                window.resetsAt === null || window.resetsAt <= report.now
                  ? null
                  : formatDuration(window.resetsAt - report.now, m);
              return (
                <div key={window.id} className="grid gap-1 px-1.5 py-1">
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="shrink-0 font-medium">{window.label}</span>
                    {untilReset ? (
                      <span className="min-w-0 truncate text-2xs text-muted-foreground">
                        {gt`resets in ${{ duration: untilReset }}`}
                      </span>
                    ) : null}
                    <span className="ms-auto shrink-0 font-medium">
                      {limitAmount(window, showUsed, gt)}
                    </span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, shown))}%`,
                        backgroundColor: provider.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {usage.providers.length === 0 ? (
          <p className="m-0 px-1.5 text-muted-foreground">
            <T>No agent reports plan limits.</T>
          </p>
        ) : null}
        {usage.notices.map((notice) => (
          <p key={notice} className="m-0 px-1.5 text-2xs text-muted-foreground">
            {notice}
          </p>
        ))}
      </div>
    </div>
  );
}

/** The planet the user looks at: what it waits for, what it runs, and the way into it. */
function PlanetCard(props: {
  readonly planet: Planet;
  readonly moonKey: string | null;
  readonly onClose: () => void;
  readonly onEnter: (childThreadId?: ThreadId) => void;
  readonly onPickMoon: (key: string | null) => void;
}) {
  const { planet, onClose, onEnter } = props;
  const { thread } = planet;
  const gt = useGT();
  const threadRef = threadRefOf(thread);
  const details = usePlanetDetails(thread, true);
  const moons = useVisibleSubagents(threadRef);
  const moon = moons.find((entry) => entry.key === props.moonKey);
  if (moon) {
    return (
      <MoonCard
        planet={planet}
        entry={moon}
        onBack={() => props.onPickMoon(null)}
        onClose={onClose}
        onEnter={onEnter}
      />
    );
  }
  const settles =
    planet.status !== "working" &&
    planet.status !== "needsYou" &&
    threadTriagePermitted(thread.environmentId);
  return (
    <section
      aria-label={thread.title}
      tabIndex={-1}
      ref={focusOnMount}
      className="absolute top-[calc(var(--workspace-topbar-height)+0.25rem)] left-4 z-600 flex max-h-[calc(100%-var(--workspace-topbar-height)-4rem)] w-80 max-w-[calc(100%-2rem)] flex-col gap-3 rounded-2xl border border-border bg-card/92 p-4 outline-none transition-opacity duration-300 starting:opacity-0"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 font-medium">{thread.title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            <PlanetStatus planet={planet} />
          </p>
        </div>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Whole galaxy`}
          title={gt`Whole galaxy`}
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      <div className="edge-scroll-fade -mx-4 flex min-h-0 flex-col gap-3 overflow-y-auto px-4">
        <div className="grid shrink-0 gap-1.5 text-xs text-muted-foreground">
          <ThreadDetailLines {...details} />
        </div>
        <div className="shrink-0 empty:hidden">
          {planet.status === "needsYou" ? <HomeRequest thread={thread} /> : null}
        </div>
        <div className="-mx-4 shrink-0 empty:hidden">
          <SubagentCardRows
            threadRef={threadRef}
            runningCount={thread.runningSubagentCount ?? 0}
            onPick={(entry) => props.onPickMoon(entry.key)}
          />
        </div>
        {planet.status === "needsYou" ? null : (
          <div className="shrink-0">
            <PlanetReply thread={thread} />
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          render={
            <Link
              to="/$environmentId/$threadId"
              params={buildThreadRouteParams(threadRef)}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onEnter();
              }}
            />
          }
        >
          <T context="button that opens the thread behind a planet">Open thread</T>
          <ArrowUpRightIcon aria-hidden />
        </Button>
        {settles ? (
          <Button size="sm" variant="outline" onClick={() => settleAndAdvance(threadRef)}>
            <CheckIcon aria-hidden />
            <T>Settle thread</T>
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/** A subagent the user picked: what it was asked, how it goes, and its own thread. */
function MoonCard(props: {
  readonly planet: Planet;
  readonly entry: SubagentTreeEntry;
  readonly onBack: () => void;
  readonly onClose: () => void;
  readonly onEnter: (childThreadId?: ThreadId) => void;
}) {
  const { planet, entry, onBack } = props;
  const gt = useGT();
  const messages = useMessages();
  const threadRef = threadRefOf(planet.thread);
  const provider = useEnvironmentProviders()
    .get(entry.remote?.environmentId ?? threadRef.environmentId)
    ?.find((candidate) => candidate.instanceId === entry.providerInstanceId);
  const model =
    entry.model === null
      ? null
      : resolveSubagentMetadata({ model: entry.model, provider }, messages).modelLabel;
  const tone = subagentTone(entry);
  const state =
    entry.request === "approval"
      ? gt`Needs approval`
      : entry.request === "user_input"
        ? gt`Needs input`
        : threadRelationshipStatusLabel(entry.status, messages);
  const { childThreadId } = entry;
  return (
    <section
      aria-label={entry.title}
      tabIndex={-1}
      ref={focusOnMount}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onBack();
      }}
      className="absolute top-[calc(var(--workspace-topbar-height)+0.25rem)] left-4 z-600 flex max-h-[calc(100%-var(--workspace-topbar-height)-4rem)] w-80 max-w-[calc(100%-2rem)] flex-col gap-3 rounded-2xl border border-border bg-card/92 p-4 outline-none transition-opacity duration-300 starting:opacity-0"
    >
      <div className="flex items-start gap-2">
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Back to ${{ title: planet.thread.title }}`}
          title={gt`Back to ${{ title: planet.thread.title }}`}
          onClick={onBack}
        >
          <ArrowLeftIcon aria-hidden />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">{planet.thread.title}</p>
          <h2 className="line-clamp-2 font-medium">{entry.title}</h2>
        </div>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Whole galaxy`}
          title={gt`Whole galaxy`}
          onClick={props.onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <DockAvatar threadRef={threadRef} entry={entry} status={entry.status} />
        <span className={cn("min-w-0 truncate", MOON_TEXT[tone])}>{state}</span>
        {model === null ? null : (
          <span className="min-w-0 truncate text-muted-foreground">{model}</span>
        )}
        <span className="ms-auto shrink-0 text-muted-foreground tabular-nums">
          <AgentElapsed
            environmentId={entry.remote?.environmentId ?? threadRef.environmentId}
            agent={entry}
          />
        </span>
      </div>
      <div className="edge-scroll-fade -mx-4 flex min-h-0 flex-col gap-3 overflow-y-auto px-4 text-sm">
        {entry.request === null ? null : <HomeRequest thread={planet.thread} />}
        {entry.prompt === null ? null : (
          <div className="grid gap-1">
            <h3 className="text-xs text-muted-foreground">
              <T>Asked to</T>
            </h3>
            <p className="line-clamp-6 whitespace-pre-line">{entry.prompt}</p>
          </div>
        )}
        {entry.detail === null ? null : (
          <div className="grid gap-1">
            <h3 className="text-xs text-muted-foreground">
              <T>Latest</T>
            </h3>
            <p className="line-clamp-6">{entry.detail}</p>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {childThreadId === null ? null : (
          <Button
            size="sm"
            render={
              <Link
                to="/$environmentId/$threadId"
                params={buildThreadRouteParams(
                  scopeThreadRef(threadRef.environmentId, childThreadId),
                )}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  props.onEnter(childThreadId);
                }}
              />
            }
          >
            <T context="button that opens the thread of a subagent">Open its thread</T>
            <ArrowUpRightIcon aria-hidden />
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onBack}>
          <T>Back to the planet</T>
        </Button>
      </div>
    </section>
  );
}

const focusOnMount = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

function Tally(props: { readonly dot: string; readonly children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={`size-2 rounded-full ${props.dot}`} />
      {props.children}
    </li>
  );
}

/** Starts the moment the film has what it needs. */
interface FilmState {
  readonly ms: number;
  readonly playing: boolean;
  readonly started: boolean;
}

/** Every open thread as a planet; the closest to the sun are those that wait for the user. */
export function GalaxyPage() {
  const gt = useGT();
  const linked = useSearch({ from: "/_chat/galaxy" }).planet ?? null;
  const { needsYou, working, review, recent } = useOpenThreadSections();
  const loaded = useAllEnvironmentShellsBootstrapped();
  const [galaxy, setGalaxy] = useState<AgentGalaxy | null | undefined>(undefined);
  const [picked, setPicked] = useState<string | null>(linked);
  const [pickedMoon, setPickedMoon] = useState<{ planet: string; key: string } | null>(null);
  const [showIdle, setShowIdle] = useLocalStorage(SHOW_IDLE_KEY, true, Schema.Boolean);
  const [entering, setEntering] = useState(false);
  const [filmState, setFilmState] = useState<FilmState | null>(null);
  const day = useDayFilm(filmState !== null);
  const navigate = useNavigate();
  const edits = useSharedEdits(working);
  const finished = useFinishedTasks();
  const nowMinute = useNowMinute();
  const usage = useUsageSun(Date.parse(`${nowMinute}:00Z`));
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const spaceColors = useGalaxyColors();
  const { quality } = useGalaxyQuality();
  const palette = JSON.stringify(galaxyPalette(spaceColors));
  const mount = (canvas: HTMLCanvasElement | null) => {
    if (canvas === null) return;
    const made = createAgentGalaxy(canvas, { insets: INSETS });
    setGalaxy(made);
    return () => made?.destroy();
  };

  if (filmState !== null && !filmState.started && day.film !== null) {
    setFilmState({ ms: day.film.startMs, playing: true, started: true });
  }
  const film = filmState === null ? null : day.film;
  const busy = [
    ...needsYou.map((thread) => toPlanet(thread, "needsYou")),
    ...working.map((thread) => toPlanet(thread, "working")),
    ...review.map((thread) => toPlanet(thread, reviewStatus(thread))),
  ];
  const idleThreads = showIdle
    ? recent.slice(0, MAX_IDLE)
    : recent.filter((thread) => scopedThreadKey(threadRefOf(thread)) === linked);
  const idle = idleThreads.map((thread) => toPlanet(thread, "idle"));
  const planets: Planet[] =
    film && filmState
      ? filmSceneAt(film, Math.max(filmState.ms, film.startMs)).flatMap(({ key, status }) => {
          const thread = day.threads.get(key);
          return thread ? [{ key, thread, status, past: true }] : [];
        })
      : [...busy, ...idle];
  const pickedPlanet = planets.find((planet) => planet.key === picked);
  const focusKey = pickedPlanet?.key ?? null;
  const moonKey = pickedMoon?.planet === focusKey ? pickedMoon.key : null;
  const scene = JSON.stringify({
    planets: planets.map(({ key, status }) => ({ key, status })),
    links: film ? [] : edits.map(({ from, to }) => ({ from, to })),
  });
  const finishedDays = finishedByDay(finished.tasks, Date.parse(`${nowMinute}:00Z`));
  const days = new Map(
    finishedDays.flatMap(({ daysAgo, keys }) => keys.map((key) => [key, daysAgo] as const)),
  );
  const trophies = JSON.stringify(
    finished.tasks.map(({ key }) => ({ key, daysAgo: days.get(key) ?? 0 })),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the planets are drawn on a canvas.
  useEffect(() => {
    galaxy?.setScene(JSON.parse(scene));
  }, [galaxy, scene]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the camera belongs to the canvas.
  useEffect(() => {
    galaxy?.focus(focusKey, moonKey);
  }, [galaxy, focusKey, moonKey]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the quality sets how a canvas draws.
  useEffect(() => {
    galaxy?.setQuality(quality);
  }, [galaxy, quality]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the theme's colors paint a canvas.
  useEffect(() => {
    galaxy?.setPalette(JSON.parse(palette));
  }, [galaxy, palette]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the stars are drawn on a canvas.
  useEffect(() => {
    galaxy?.setTrophies(JSON.parse(trophies));
  }, [galaxy, trophies]);

  const enter = async (childThreadId?: ThreadId) => {
    if (!galaxy || !pickedPlanet || entering) return;
    setEntering(true);
    await galaxy.dive();
    const { environmentId, id } = pickedPlanet.thread;
    await navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, childThreadId ?? id)),
    });
    setEntering(false);
  };
  const pick = (key: string) => {
    if (key === focusKey) void enter();
    else setPicked(key);
  };
  const pickMoon = (key: string | null) =>
    setPickedMoon(key === null || focusKey === null ? null : { planet: focusKey, key });

  const title = gt({ context: "the page that shows agents as planets" })`Galaxy`;
  const replay = gt`Replay the last 24 hours`;
  return (
    <SidebarInset
      {...workspaceAreaProps("galaxy", 1, title)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div
        className="dark galaxy-stage relative isolate flex min-h-0 min-w-0 flex-1 bg-background text-foreground"
        style={galaxyThemeStyle(spaceColors)}
      >
        <WorkspacePageHeader
          electron={isElectron}
          className="galaxy-label absolute inset-x-0 top-0 z-650 bg-linear-to-b from-background/80 via-background/40 to-transparent"
        >
          <WorkspaceBreadcrumb ariaLabel={title}>
            <WorkspaceBreadcrumbItem current>
              <h1 className="truncate">{title}</h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          <div className="ms-auto flex items-center gap-1">
            <SharedTooltipTrigger
              label={replay}
              render={
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={replay}
                  aria-pressed={filmState !== null}
                  onClick={() =>
                    setFilmState(
                      filmState === null ? { ms: 0, playing: false, started: false } : null,
                    )
                  }
                />
              }
            >
              <ClapperboardIcon aria-hidden />
            </SharedTooltipTrigger>
            <GalaxyQualityMenu />
            <MiniGalaxyButton />
          </div>
        </WorkspacePageHeader>
        <div
          className="absolute inset-0 touch-none overflow-clip select-none"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || focusKey === null) return;
            event.stopPropagation();
            if (moonKey !== null) setPickedMoon(null);
            else setPicked(null);
          }}
        >
          <canvas
            ref={mount}
            aria-hidden
            className="absolute inset-0 size-full cursor-grab active:cursor-grabbing"
            onClick={(event) => {
              // The second press of a double click lands where the planet was.
              if (event.detail > 1) void enter();
              else if (moonKey !== null) setPickedMoon(null);
              else setPicked(null);
            }}
          />
          {galaxy ? (
            <ul className="m-0 list-none p-0">
              {planets.map((planet) => (
                <PlanetItem
                  key={planet.key}
                  galaxy={galaxy}
                  planet={planet}
                  near={planet.key === focusKey}
                  onPick={pick}
                  onPickMoon={pickMoon}
                />
              ))}
            </ul>
          ) : null}
          {galaxy === null ? (
            <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground">
              <T>This window cannot draw the galaxy. Your threads are in Home.</T>
            </p>
          ) : null}
          {galaxy ? (
            <HoverCard
              galaxy={galaxy}
              planets={planets}
              pickedKey={focusKey}
              sun={{
                usage,
                now: Date.parse(`${nowMinute}:00Z`),
              }}
            />
          ) : null}
          {pickedPlanet ? (
            <PlanetCard
              key={pickedPlanet.key}
              planet={pickedPlanet}
              moonKey={moonKey}
              onClose={() => setPicked(null)}
              onEnter={(childThreadId) => void enter(childThreadId)}
              onPickMoon={pickMoon}
            />
          ) : null}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 z-700 bg-background transition-opacity duration-400 ease-in motion-reduce:transition-none ${entering ? "opacity-100" : "opacity-0"}`}
          />
          {filmState === null ? (
            <div className="galaxy-label pointer-events-none absolute inset-x-4 bottom-3 z-550 flex min-h-8 items-center gap-4 text-xs text-muted-foreground tabular-nums">
              <ul className="m-0 flex min-w-0 flex-1 list-none flex-wrap gap-x-4 gap-y-1 p-0">
                {needsYou.length > 0 ? (
                  <Tally dot="bg-primary">
                    {gt`${plural(
                      { count: needsYou.length },
                      {
                        one: part`${{ count: needsYou.length }} needs you`,
                        other: part`${{ count: needsYou.length }} need you`,
                      },
                    )}`}
                  </Tally>
                ) : null}
                {working.length > 0 ? (
                  <Tally dot="bg-info">{gt`${{ count: working.length }} working`}</Tally>
                ) : null}
                {review.length > 0 ? (
                  <Tally dot="bg-success">{gt`${{ count: review.length }} to review`}</Tally>
                ) : null}
                {loaded && busy.length === 0 ? (
                  <li>
                    <T>No agent is at work</T>
                  </li>
                ) : null}
                {finished.tasks.length > 0 ? (
                  <li className="flex items-center gap-1.5">
                    <StarIcon aria-hidden className="size-3 text-primary" />
                    {gt`${{ count: finished.tasks.length }} settled in 30 days`}
                  </li>
                ) : null}
                {usage.tightest ? (
                  <li
                    className={cn(
                      "flex items-center gap-1.5",
                      usage.tightest.window.remainingPercent <= 20 && "text-warning",
                    )}
                  >
                    <SunDimIcon aria-hidden className="size-3.5" />
                    {gt`${{ limit: `${usage.tightest.provider.name} · ${usage.tightest.window.label}` }}: ${{ amount: limitAmount(usage.tightest.window, showUsed, gt) }}`}
                  </li>
                ) : null}
              </ul>
              {recent.length > 0 ? (
                <span className="pointer-events-auto">
                  <Button size="xs" variant="outline" onClick={() => setShowIdle(!showIdle)}>
                    {showIdle
                      ? gt`Hide ${{ count: recent.length }} inactive`
                      : gt`Show ${{ count: recent.length }} inactive`}
                  </Button>
                </span>
              ) : null}
            </div>
          ) : (
            <div className="absolute inset-x-4 bottom-3 z-550">
              <FilmBar
                film={day.film}
                loading={day.loading}
                failed={day.failed}
                ms={filmState.ms}
                playing={filmState.playing}
                onSeek={(ms) => setFilmState((state) => state && { ...state, ms })}
                onPlayingChange={(playing) =>
                  setFilmState((state) => state && { ...state, playing })
                }
                onClose={() => setFilmState(null)}
              />
            </div>
          )}
        </div>
      </div>
    </SidebarInset>
  );
}
