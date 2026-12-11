/** How long a finished subagent stays listed, so its result is seen before it goes. */
export const SUBAGENT_LINGER_MS = 8_000;

interface TimedEntry {
  /** It runs, or a subagent of its own does. */
  readonly active: boolean;
  readonly completedAt: string | null;
}

function lingerEndMs(entry: TimedEntry): number {
  return entry.completedAt === null ? 0 : Date.parse(entry.completedAt) + SUBAGENT_LINGER_MS;
}

/** When the last finished subagent leaves the list, or null when none finished. */
export function subagentLingerDeadline(entries: ReadonlyArray<TimedEntry>): number | null {
  const latest = entries.reduce(
    (max, entry) => (entry.active ? max : Math.max(max, lingerEndMs(entry))),
    0,
  );
  return latest === 0 ? null : latest;
}

/** Running subagents, the ancestors of one, and those that just finished. */
export function visibleSubagents<Entry extends TimedEntry>(
  entries: ReadonlyArray<Entry>,
  nowMs: number,
): ReadonlyArray<Entry> {
  return entries.filter((entry) => entry.active || lingerEndMs(entry) > nowMs);
}

/** Whether the rail at `level` runs on below entry `index`, to a later entry of that level. */
export function railContinues(
  entries: ReadonlyArray<{ readonly depth: number }>,
  index: number,
  level: number,
): boolean {
  for (let next = index + 1; next < entries.length; next += 1) {
    const { depth } = entries[next]!;
    if (depth === level) return true;
    if (depth < level) return false;
  }
  return false;
}
