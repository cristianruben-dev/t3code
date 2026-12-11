// @effect-diagnostics globalDate:off -- Day grouping follows the user's local calendar.
export const FINISHED_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface FinishedTask {
  readonly key: string;
  readonly title: string;
  readonly finishedAtMs: number;
}

interface SettledShell {
  readonly environmentId: string;
  readonly id: string;
  readonly title: string;
  readonly settledOverride: "settled" | "active" | null;
  readonly settledAt: string | null;
}

/** Settled threads from the last 30 days, oldest first, one per key. */
export function finishedTasks<T extends SettledShell>(
  threads: ReadonlyArray<T>,
  nowMs: number,
  keyOf: (thread: T) => string,
): ReadonlyArray<FinishedTask> {
  const since = nowMs - FINISHED_WINDOW_DAYS * DAY_MS;
  const byKey = new Map<string, FinishedTask>();
  for (const thread of threads) {
    if (thread.settledOverride !== "settled" || thread.settledAt === null) continue;
    const finishedAtMs = Date.parse(thread.settledAt);
    if (!Number.isFinite(finishedAtMs) || finishedAtMs < since || finishedAtMs > nowMs) continue;
    const key = keyOf(thread);
    const known = byKey.get(key);
    if (known === undefined || known.finishedAtMs < finishedAtMs) {
      byKey.set(key, { key, title: thread.title, finishedAtMs });
    }
  }
  return [...byKey.values()].sort(
    (left, right) => left.finishedAtMs - right.finishedAtMs || left.key.localeCompare(right.key),
  );
}

function localDayStart(ms: number): Date {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayLabel(day: Date): string {
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${month}-${date}`;
}

/** Tasks grouped by local calendar day, oldest day first; `daysAgo` is 0 for today. */
export function finishedByDay(
  tasks: ReadonlyArray<FinishedTask>,
  nowMs: number,
): { day: string; daysAgo: number; keys: string[] }[] {
  const today = localDayStart(nowMs);
  const groups = new Map<string, { day: string; daysAgo: number; keys: string[] }>();
  const seen = new Set<string>();
  const ordered = tasks.toSorted((left, right) => left.finishedAtMs - right.finishedAtMs);
  for (const task of ordered) {
    if (seen.has(task.key)) continue;
    seen.add(task.key);
    const day = localDayStart(task.finishedAtMs);
    const label = dayLabel(day);
    const group = groups.get(label);
    if (group !== undefined) {
      group.keys.push(task.key);
      continue;
    }
    const daysAgo = Math.round((today.getTime() - day.getTime()) / DAY_MS);
    groups.set(label, { day: label, daysAgo, keys: [task.key] });
  }
  return [...groups.values()];
}
