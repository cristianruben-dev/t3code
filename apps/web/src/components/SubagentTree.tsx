import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  formatSubagentDisplayTitle,
  resolveSubagentMetadata,
  subagentCardPreview,
  summarizeSubagentStatuses,
} from "@t3tools/client-runtime/state/subagent-display";
import { isActiveSubagentStatus, promptTitle } from "@t3tools/client-runtime/state/subagentRuntime";
import {
  deriveThreadSubagentsOverview,
  isSubagentShellActive,
  type ThreadSubagentOverviewRow,
} from "@t3tools/client-runtime/state/thread-subagents";
import { subagentRequest } from "@t3tools/client-runtime/state/threads";
import type {
  OrchestrationV2RemoteTaskChild,
  OrchestrationV2TurnItemStatus,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import { Fragment, useState, type ComponentProps, type ReactNode } from "react";

import { useDeadlinePassed, useNowAfter } from "~/hooks/useDeadline";
import { useSideThreadTrigger } from "~/hooks/useSideThreadTrigger";
import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import {
  useDescendantSubagentShells,
  useHiddenThreadKeys,
  useQuietThreadProjection,
  useReopenedRemoteTasks,
} from "~/state/entities";
import { useEnvironmentProviders } from "~/state/environments";
import { buildThreadRouteParams } from "~/threadRoutes";

import { AgentElapsed } from "./chat/AgentElapsed";
import { toSubagentElapsedInput } from "./chat/threadSubagentsPanel.logic";
import { threadRelationshipStatusLabel } from "./chat/ThreadRelationshipIcon";
import { EnvironmentSubagentAvatar } from "./chat/V2LifecycleRow";
import { listMotion } from "./home/listMotion";
import {
  railContinues,
  SUBAGENT_LINGER_MS,
  subagentLingerDeadline,
  visibleSubagents,
} from "./SubagentTree.logic";

export interface SubagentTreeEntry {
  readonly key: string;
  readonly depth: number;
  readonly title: string;
  readonly status: OrchestrationV2TurnItemStatus;
  readonly active: boolean;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly childThreadId: ThreadId | null;
  readonly request: ReturnType<typeof subagentRequest>;
  readonly detail: string | null;
  /** What it was asked to do. */
  readonly prompt: string | null;
  readonly providerInstanceId: ProviderInstanceId | undefined;
  readonly driver: ProviderDriverKind | undefined;
  readonly remote: OrchestrationV2RemoteTaskChild | undefined;
  readonly model: string | null;
}

/** A subagent, then the members of the workflow it runs. */
function treeEntries(
  row: ThreadSubagentOverviewRow,
  fallbackTitle: string,
): ReadonlyArray<SubagentTreeEntry> {
  const { subagent, childShell, workflowGroup } = row;
  const title =
    workflowGroup?.workflow.workflowName?.trim() ||
    childShell?.title.trim() ||
    subagent?.title?.trim() ||
    subagent?.remoteChild?.title?.trim() ||
    (subagent?.prompt.trim() ? promptTitle(subagent.prompt) : "") ||
    fallbackTitle;
  const members =
    workflowGroup === null
      ? []
      : [
          ...workflowGroup.phases.flatMap((phase) => phase.members),
          ...workflowGroup.unphasedMembers,
        ];
  const selection =
    subagent?.origin === "app_owned" ? childShell?.modelSelection : subagent?.modelSelection;
  const agent = {
    providerInstanceId:
      selection?.instanceId ?? subagent?.providerInstanceId ?? childShell?.providerInstanceId,
    driver: subagent?.driver,
    remote: subagent?.remoteChild,
  };
  return [
    {
      ...toSubagentElapsedInput(row),
      ...agent,
      model: subagent?.model ?? selection?.model ?? null,
      key: row.key,
      depth: row.depth,
      title: formatSubagentDisplayTitle(title),
      active: row.subtreeActive,
      childThreadId: row.childThreadId,
      request: childShell === null ? null : subagentRequest(childShell),
      detail: subagent === null ? null : subagentCardPreview(subagent),
      prompt: subagent?.prompt.trim() || null,
    },
    ...members.map((member) => ({
      ...agent,
      model: member.model,
      key: member.id,
      depth: row.depth + 1,
      title: formatSubagentDisplayTitle(member.title),
      status: member.status,
      active: isActiveSubagentStatus(member.status),
      startedAt: member.startedAt,
      completedAt: member.completedAt,
      childThreadId: member.childThreadId as ThreadId | null,
      request: null,
      detail: subagentCardPreview(member),
      prompt: null,
    })),
  ];
}

/** Reads the thread's detail: a provider's own subagents are not in its shell. */
export function useVisibleSubagents(threadRef: ScopedThreadRef): ReadonlyArray<SubagentTreeEntry> {
  const gt = useGT();
  const messages = useMessages();
  const { environmentId, threadId } = threadRef;
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const shells = useDescendantSubagentShells(threadRef);
  const hiddenKeys = useHiddenThreadKeys();
  const reopenedRemoteTaskIds = useReopenedRemoteTasks(threadRef);
  const entries = deriveThreadSubagentsOverview({
    currentThreadId: threadId,
    projection,
    shells,
    reopenedRemoteTaskIds,
    isThreadHidden: (id) => hiddenKeys.has(threadKey({ environmentId, threadId: id })),
    resolve: messages,
  }).rows.flatMap((row) => treeEntries(row, gt`Subagent`));
  return visibleSubagents(entries, useNowAfter(subagentLingerDeadline(entries)));
}

/** The rail of every ancestor that has more rows below, then this row's elbow. */
function Connectors(props: {
  readonly rows: ReadonlyArray<SubagentTreeEntry>;
  readonly index: number;
}) {
  const depth = props.rows[props.index]!.depth;
  return (
    // One opacity group, so lines that meet do not add up.
    <span
      aria-hidden
      className="pointer-events-none relative shrink-0 self-stretch opacity-25"
      style={{ width: `${depth + 1}rem` }}
    >
      {Array.from({ length: depth + 1 }, (_, level) => (
        <Fragment key={level}>
          {railContinues(props.rows, props.index, level) ? (
            <span
              className="absolute inset-y-0 w-px bg-current"
              style={{ insetInlineStart: `${level}rem` }}
            />
          ) : null}
        </Fragment>
      ))}
      <span
        className="absolute top-0 h-3.5 w-2.5 rounded-es-md border-s border-b border-current"
        style={{ insetInlineStart: `${depth}rem` }}
      />
    </span>
  );
}

function SubagentTreeRow(props: {
  readonly environmentId: EnvironmentId;
  readonly rows: ReadonlyArray<SubagentTreeEntry>;
  readonly index: number;
  readonly current?: boolean;
  readonly className: string;
  /** Null when the subagent has no thread to open. */
  readonly triggerProps: Record<string, unknown> | null;
}) {
  const gt = useGT();
  const row = props.rows[props.index]!;
  const { request, title } = row;
  const attention =
    request === "approval" ? gt`Needs approval` : request === "user_input" ? gt`Needs input` : null;
  const tone =
    attention !== null
      ? "text-warning-foreground"
      : row.active
        ? "text-primary"
        : row.status === "failed"
          ? "text-destructive"
          : row.status === "completed"
            ? "text-success"
            : "text-muted-foreground";
  const body: ReactNode = (
    <>
      <span className="flex min-w-0 flex-1 flex-col justify-center py-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate", tone)}>{title}</span>
          <span className={cn("shrink-0 tabular-nums", attention ? tone : "opacity-70")}>
            {attention ?? (
              <AgentElapsed
                environmentId={row.remote?.environmentId ?? props.environmentId}
                agent={row}
              />
            )}
          </span>
        </span>
      </span>
    </>
  );
  const className = cn(
    "flex min-w-0 flex-1 items-center gap-1 ps-1.5 text-start text-xs",
    props.className,
  );
  return (
    <li className="flex list-none">
      <Connectors rows={props.rows} index={props.index} />
      {props.triggerProps ? (
        // Not a direct child of the item: the sidebar styles those buttons as thread rows.
        <span className="flex min-w-0 flex-1">
          <button
            type="button"
            aria-current={props.current ? "page" : undefined}
            {...props.triggerProps}
            className={cn(
              className,
              "relative cursor-pointer overflow-hidden rounded-md outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            )}
          >
            {body}
          </button>
        </span>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  );
}

interface SidebarSubagentTreeProps {
  readonly threadRef: ScopedThreadRef;
  /** Lines the tree up with a folder row's indented title. */
  readonly inFolder?: boolean;
}

/** Whether a thread runs subagents, or just did: only then is its detail worth reading. */
export function useRunsSubagents(threadRef: ScopedThreadRef, runningCount: number): boolean {
  // The count has the provider's own subagents; the shells have the delegated ones at any depth.
  const delegated = useDescendantSubagentShells(threadRef).some(isSubagentShellActive);
  const running = runningCount > 0 || delegated;
  const [gate, setGate] = useState<{ running: boolean; closesAtMs: number | null }>({
    running,
    closesAtMs: null,
  });
  if (gate.running !== running) {
    // The clock is read in the updater: the compiler caches a bare `Date.now()` in render.
    setGate(() => ({ running, closesAtMs: running ? null : Date.now() + SUBAGENT_LINGER_MS }));
  }
  const closed = useDeadlinePassed(gate.closesAtMs);
  return running || (gate.closesAtMs !== null && !closed);
}

/** The subagents a thread is running, under its sidebar row. */
export function SidebarSubagentTree(
  props: SidebarSubagentTreeProps & { readonly runningCount: number },
) {
  if (!useRunsSubagents(props.threadRef, props.runningCount)) return null;
  return <SidebarSubagentRows threadRef={props.threadRef} inFolder={props.inFolder ?? false} />;
}

function SidebarSubagentRows({ threadRef, inFolder }: SidebarSubagentTreeProps) {
  const gt = useGT();
  const navigate = useNavigate();
  const routeThreadId = useParams({ strict: false }).threadId;
  const rows = useVisibleSubagents(threadRef);
  if (rows.length === 0) return null;
  const open = (threadId: ThreadId) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(threadRef.environmentId, threadId)),
    });
  return (
    <ul
      aria-label={gt`Subagents`}
      className={cn(
        "m-0 flex list-none flex-col pe-1.5 pb-1 text-sidebar-foreground",
        inFolder ? "ps-9" : "ps-4",
      )}
      // The row's list item starts a drag.
      onPointerDown={(event) => event.stopPropagation()}
    >
      {rows.map((row, index) => {
        const { childThreadId } = row;
        const current = childThreadId !== null && childThreadId === routeThreadId;
        return (
          <SubagentTreeRow
            key={row.key}
            environmentId={threadRef.environmentId}
            rows={rows}
            index={index}
            current={current}
            className={cn(
              "pe-2",
              current && "bg-sidebar-row-active",
              childThreadId !== null && "hover:bg-sidebar-row-hover",
            )}
            triggerProps={childThreadId === null ? null : { onClick: () => open(childThreadId) }}
          />
        );
      })}
    </ul>
  );
}

/** The subagents a thread is running, in its card: each with its provider, model and time. */
export function SubagentCardRows(props: {
  readonly threadRef: ScopedThreadRef;
  readonly runningCount: number;
  readonly limit?: number;
  readonly onOpen?: (threadId: ThreadId) => void;
  /** Takes every row, even one with no thread to open. */
  readonly onPick?: (entry: SubagentTreeEntry) => void;
}) {
  if (!useRunsSubagents(props.threadRef, props.runningCount)) return null;
  return <SubagentCardList {...props} />;
}

function SubagentCardList(props: ComponentProps<typeof SubagentCardRows>) {
  const gt = useGT();
  const { threadRef, limit = Number.POSITIVE_INFINITY, onOpen, onPick } = props;
  const rows = useVisibleSubagents(threadRef);
  if (rows.length === 0) return null;
  const more = rows.length - limit;
  return (
    <ul aria-label={gt`Subagents`} className="m-0 flex list-none flex-col p-0">
      {rows.slice(0, limit).map((entry) => {
        const { childThreadId } = entry;
        return (
          <DockRow
            key={entry.key}
            threadRef={threadRef}
            entry={entry}
            compact
            triggerProps={
              onPick
                ? { onClick: () => onPick(entry) }
                : onOpen && childThreadId !== null
                  ? { onClick: () => onOpen(childThreadId) }
                  : null
            }
          />
        );
      })}
      {more > 0 ? (
        <li className="px-3.5 py-1 text-xs text-muted-foreground">{gt`${{ count: more }} more`}</li>
      ) : null}
    </ul>
  );
}

export function subagentTone(entry: SubagentTreeEntry) {
  if (entry.request === "approval" || entry.request === "user_input") return "attention";
  if (entry.active) return "active";
  if (entry.status === "completed") return "done";
  return entry.status === "failed" ? "failed" : "stopped";
}

const SEGMENT_CLASS = {
  attention: "bg-warning",
  active: "bg-primary",
  done: "bg-success",
  failed: "bg-destructive",
  stopped: "bg-muted-foreground/50",
};
const TRAILING_CLASS = {
  attention: "text-warning-foreground",
  active: "text-primary",
  done: "text-muted-foreground",
  failed: "text-destructive",
  stopped: "text-muted-foreground",
};

export function DockAvatar(props: {
  readonly threadRef: ScopedThreadRef;
  readonly entry: SubagentTreeEntry;
  readonly status?: OrchestrationV2TurnItemStatus;
}) {
  const { entry } = props;
  return entry.providerInstanceId === undefined ? null : (
    <EnvironmentSubagentAvatar
      environmentId={props.threadRef.environmentId}
      providerInstanceId={entry.providerInstanceId}
      driver={entry.driver}
      remote={entry.remote}
      status={props.status}
    />
  );
}

function DockRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly entry: SubagentTreeEntry;
  /** Null when the subagent has no thread to open. */
  readonly triggerProps: Record<string, unknown> | null;
  /** For a narrow card: the model goes before the detail, so the title has the first line. */
  readonly compact?: boolean;
}) {
  const { entry, triggerProps, compact = false } = props;
  const gt = useGT();
  const messages = useMessages();
  const provider = useEnvironmentProviders()
    .get(entry.remote?.environmentId ?? props.threadRef.environmentId)
    ?.find((candidate) => candidate.instanceId === entry.providerInstanceId);
  const model =
    entry.model === null
      ? null
      : resolveSubagentMetadata({ model: entry.model, provider }, messages).modelLabel;
  const tone = subagentTone(entry);
  const body = (
    <>
      <DockAvatar threadRef={props.threadRef} entry={entry} status={entry.status} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-sm font-medium text-foreground">{entry.title}</span>
          {model === null || compact ? null : (
            <span className="shrink-0 text-2xs text-muted-foreground">{model}</span>
          )}
        </span>
        <span
          className={cn(
            "block truncate",
            tone === "attention" ? "text-warning-foreground" : "text-muted-foreground",
          )}
        >
          {compact && model !== null ? (
            <span className="text-muted-foreground">{`${model} · `}</span>
          ) : null}
          {entry.request === "approval"
            ? gt`Needs approval`
            : entry.request === "user_input"
              ? gt`Needs input`
              : (entry.detail ?? threadRelationshipStatusLabel(entry.status, messages))}
        </span>
      </span>
      <span className={cn("shrink-0 tabular-nums", TRAILING_CLASS[tone])}>
        <AgentElapsed
          environmentId={entry.remote?.environmentId ?? props.threadRef.environmentId}
          agent={entry}
        />
      </span>
      <ArrowUpRightIcon
        aria-hidden
        className={cn(
          compact && "hidden",
          "-ms-1 size-3.5 shrink-0 text-muted-foreground opacity-40 transition-[opacity,translate] duration-200 ease-out group-hover/dock-row:translate-x-0.5 group-hover/dock-row:-translate-y-0.5 group-hover/dock-row:opacity-100 motion-reduce:transition-none",
          triggerProps === null && "invisible",
        )}
      />
    </>
  );
  const className = "flex w-full min-w-0 items-center gap-3 px-3.5 py-1.5 text-start text-xs";
  const indent = { paddingInlineStart: `${0.875 + Math.min(entry.depth, 3) * 1.25}rem` };
  return (
    <li data-motion-key={entry.key} className="home-rise list-none border-t border-border/50">
      {triggerProps ? (
        <button
          type="button"
          {...triggerProps}
          style={indent}
          className={cn(
            className,
            "group/dock-row cursor-pointer outline-none transition-colors duration-200 hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          )}
        >
          {body}
        </button>
      ) : (
        <div className={className} style={indent}>
          {body}
        </div>
      )}
    </li>
  );
}

/** The subagents the open thread is running, above its composer. */
export function ComposerSubagentTree({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();
  const trigger = useSideThreadTrigger();
  const rows = useVisibleSubagents(threadRef);
  const [open, setOpen] = useState(true);
  if (rows.length === 0) return null;
  const openThread = (childThreadId: ThreadId) =>
    trigger((intent) => {
      if (intent === "main" || intent === "alternate") {
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(threadRef.environmentId, childThreadId)),
        });
        return;
      }
      useRightPanelStore.getState().openThread(threadRef, childThreadId);
    });
  /** Nothing to press where side threads cannot open: the trigger has no handlers. */
  const rowTrigger = (childThreadId: ThreadId | null) => {
    const triggerProps = childThreadId === null ? {} : openThread(childThreadId);
    return Object.keys(triggerProps).length === 0 ? null : triggerProps;
  };
  return (
    <section
      data-subagent-dock
      aria-label={gt`Subagents`}
      className="@container/dock home-rise mb-2 overflow-hidden rounded-2xl border border-border bg-card text-xs"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="group/dock flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-start outline-none transition-colors duration-200 hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {open ? null : (
          <span className="flex -space-x-2">
            {rows.slice(0, 3).map((entry) => (
              <DockAvatar key={entry.key} threadRef={threadRef} entry={entry} />
            ))}
          </span>
        )}
        <span className="shrink-0 text-sm font-medium">{gt`Subagents`}</span>
        <span className="min-w-0 truncate text-muted-foreground">
          {summarizeSubagentStatuses(
            rows.map((entry) => entry.status),
            messages,
          )}
        </span>
        <span aria-hidden className="ms-auto flex shrink-0 gap-1">
          {rows.slice(0, 12).map((entry) => (
            <span
              key={entry.key}
              className={cn(
                "h-1 w-5 rounded-full transition-colors duration-500 @max-md/dock:w-2 motion-reduce:transition-none",
                SEGMENT_CLASS[subagentTone(entry)],
              )}
            />
          ))}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-out motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      <div
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="max-h-64 min-h-0 overflow-y-auto">
          <ul ref={listMotion} className="relative m-0 flex list-none flex-col p-0">
            {rows.map((entry) => (
              <DockRow
                key={entry.key}
                threadRef={threadRef}
                entry={entry}
                triggerProps={rowTrigger(entry.childThreadId)}
              />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
