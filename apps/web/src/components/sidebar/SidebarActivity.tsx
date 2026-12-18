import { minuteTick } from "@t3tools/client-runtime/clock";
import {
  enumerateDays,
  formatDayShort,
  formatTokens,
  formatUsd,
  makeWindow,
} from "@t3tools/shared/usageFormat";
import { Link } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { T, useGT, useLocale } from "gt-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import {
  mergeAnsweredUsage,
  type EnvironmentUsageStatus,
} from "@t3tools/client-runtime/state/usage-selection";
import { useUsage } from "~/state/usage";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { ThreadHoverCard, ThreadHoverCardTrigger } from "../ThreadHoverCard";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { useSidebarMobile } from "../ui/sidebar";
import { sortModelsByTokens } from "../usage/usageBreakdown";
import { PROVIDER_PRESENTATION } from "../usage/usageProviders";

const STORAGE_KEY = "t3code:sidebar-activity-open:v1";
const WEEKS = 18;
const CARD_MODELS = 5;
const LEVEL_CLASS_NAMES = [
  "bg-sidebar-foreground/8",
  "bg-info/30",
  "bg-info/50",
  "bg-info/75",
  "bg-info",
] as const;

const readToday = (): string => makeWindow(1).untilDay;

/** Full weeks, Sunday first, up to and including the week of `today`. */
function activityWindow(today: string) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return makeWindow((WEEKS - 1) * 7 + weekday + 1);
}

/** A day's shade is its quarter among the active days, so one huge day does not fade the rest. */
function activityLevels(tokens: readonly number[]): readonly number[] {
  const active = tokens.filter((count) => count > 0).sort((left, right) => left - right);
  return tokens.map((count) =>
    count <= 0 ? 0 : Math.ceil(((active.lastIndexOf(count) + 1) / active.length) * 4),
  );
}

/** Tokens per day over the last weeks, as a grid of shaded days. */
export function SidebarActivity() {
  const [open, setOpen] = useLocalStorage(STORAGE_KEY, true, Schema.Boolean);
  const today = useSyncExternalStore(minuteTick.subscribe, readToday, readToday);
  if (open) return <ActivityGrid key={today} today={today} onClose={() => setOpen(false)} />;
  return <ActivityHeading open={false} detail={null} onToggle={() => setOpen(true)} />;
}

function ActivityHeading(props: {
  readonly open: boolean;
  readonly detail: string | null;
  readonly onToggle: () => void;
}) {
  return (
    <div className="-mt-1 mx-0.5">
      <CollapsibleSectionHeader
        expanded={props.open}
        onClick={props.onToggle}
        accessory={
          props.detail === null ? null : (
            <span className="shrink-0 font-normal tabular-nums">{props.detail}</span>
          )
        }
      >
        <T context="sidebar grid of daily agent usage">Activity</T>
      </CollapsibleSectionHeader>
    </div>
  );
}

function ActivityGrid(props: { readonly today: string; readonly onClose: () => void }) {
  const gt = useGT();
  const locale = useLocale();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [window] = useState(() => activityWindow(props.today));
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const { shown, environments } = useUsage(window);
  if (!environments.some((environment) => environment.canReadDiagnostics)) return null;

  const days = enumerateDays(window.sinceDay, window.untilDay);
  const tokensByDay = new Map(
    (shown?.merged.daily ?? []).map((entry) => [entry.day, entry.totalTokens] as const),
  );
  const tokens = days.map((day) => tokensByDay.get(day) ?? 0);
  const levels = activityLevels(tokens);
  const detailDay = hoveredDay ?? props.today;
  const detailTokens = formatTokens(tokensByDay.get(detailDay) ?? 0, locale);
  return (
    <div data-sidebar-activity className="mb-1.5">
      <ActivityHeading
        open
        detail={
          shown === null
            ? null
            : gt`${{ day: formatDayShort(detailDay, locale) }}: ${{ tokens: detailTokens }} tokens`
        }
        onToggle={props.onClose}
      />
      {/* One card beside the sidebar for the whole grid, so it stays put while the pointer crosses days. */}
      <ThreadHoverCardTrigger
        align="end"
        sideOffset={12}
        card={<ActivityDayCard day={detailDay} environments={environments} />}
        render={
          <Link
            to="/usage"
            aria-label={gt`Usage`}
            className="grid grid-flow-col grid-rows-7 gap-0.5 rounded-md px-2.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}
            onClick={() => {
              if (isMobile) setOpenMobile(false);
            }}
            onPointerOver={(event) => {
              const day =
                event.target instanceof HTMLElement ? event.target.dataset.day : undefined;
              if (day !== undefined) setHoveredDay(day);
            }}
            onPointerLeave={() => setHoveredDay(null)}
          />
        }
      >
        {days.map((day, index) => (
          <span
            key={day}
            data-day={day}
            className={cn(
              "h-2.75 rounded-xs",
              LEVEL_CLASS_NAMES[levels[index] ?? 0],
              day === hoveredDay && "ring-1 ring-sidebar-foreground/60 ring-inset",
            )}
          />
        ))}
        {/* The days left in this week, so the grid ends in a full column. */}
        {Array.from({ length: WEEKS * 7 - days.length }, (_, index) => (
          <span key={index} aria-hidden className="h-2.75 rounded-xs bg-sidebar-foreground/4" />
        ))}
      </ThreadHoverCardTrigger>
    </div>
  );
}

/** What each model used that day. */
function ActivityDayCard(props: {
  readonly day: string;
  readonly environments: readonly EnvironmentUsageStatus[];
}): ReactNode {
  const gt = useGT();
  const locale = useLocale();
  const usage = mergeAnsweredUsage(props.environments, (bucket) => bucket.day === props.day);
  const models = sortModelsByTokens(usage.models).filter((model) => model.totalTokens > 0);
  const hiddenModels = models.length - CARD_MODELS;
  const peak = models[0]?.totalTokens ?? 0;
  return (
    <ThreadHoverCard
      title={formatDayShort(props.day, locale)}
      footer={
        models.length === 0 ? undefined : (
          <div className="flex items-baseline justify-between gap-4 border-t border-border/60 pt-2 pl-0.5 text-xs text-muted-foreground tabular-nums">
            <span>{gt`${{ tokens: formatTokens(usage.totalTokens, locale) }} tokens`}</span>
            {usage.costUsd > 0 ? <span>{formatUsd(usage.costUsd, locale)}</span> : null}
          </div>
        )
      }
    >
      {models.length === 0 ? <T>No activity</T> : null}
      {models.slice(0, CARD_MODELS).map((model) => {
        const presentation = PROVIDER_PRESENTATION[model.provider];
        return (
          <div key={`${model.provider}:${model.model}`} className="grid min-w-52 gap-1">
            <div className="flex items-center gap-2">
              <ProviderInstanceIcon
                driverKind={presentation.driverKind}
                displayName={presentation.label}
                iconClassName="size-3.5"
              />
              <span className="min-w-0 flex-1 truncate text-foreground">{model.model}</span>
              <span className="shrink-0 tabular-nums">
                {formatTokens(model.totalTokens, locale)}
              </span>
            </div>
            <div aria-hidden className="h-1 overflow-hidden rounded-full bg-foreground/8">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${(model.totalTokens / peak) * 100}%`,
                  backgroundColor: presentation.color,
                }}
              />
            </div>
          </div>
        );
      })}
      {hiddenModels > 0 ? <span>{gt`and ${{ count: hiddenModels }} more`}</span> : null}
    </ThreadHoverCard>
  );
}
