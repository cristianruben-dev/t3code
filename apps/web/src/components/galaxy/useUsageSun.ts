import { useAtomValue } from "@effect/atom-react";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
} from "@t3tools/shared/usageLimits";
import { collectLimitNotices } from "@t3tools/shared/usageLimitsCopy";
import { useMessages } from "gt-react";

import { environmentPresentations } from "~/state/presentation";

import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { providerClients } from "../settings/providerDriverMeta";
import { barColor } from "../usage/UsageLimits";

export interface SunWindow {
  readonly id: string;
  readonly label: string;
  readonly remainingPercent: number;
  readonly usedPercent: number;
  /** The soonest reset among the accounts that share the window, in ms. */
  readonly resetsAt: number | null;
}

export interface SunProvider {
  readonly driver: string;
  readonly name: string;
  readonly color: string;
  readonly windows: ReadonlyArray<SunWindow>;
}

export interface SunLimit {
  readonly provider: SunProvider;
  readonly window: SunWindow;
}

export interface SunUsage {
  readonly providers: ReadonlyArray<SunProvider>;
  /** Accounts whose limits cannot be read, already worded. */
  readonly notices: ReadonlyArray<string>;
  /** The limit with the least left, which the footer names. */
  readonly tightest: SunLimit | null;
}

/** The limit with the least left; on a tie, the one that resets later. */
export function tightestLimit(providers: ReadonlyArray<SunProvider>): SunLimit | null {
  let tightest: SunLimit | null = null;
  for (const provider of providers) {
    for (const window of provider.windows) {
      const before = tightest?.window;
      if (
        before === undefined ||
        window.remainingPercent < before.remainingPercent ||
        (window.remainingPercent === before.remainingPercent &&
          (window.resetsAt ?? Infinity) > (before.resetsAt ?? Infinity))
      ) {
        tightest = { provider, window };
      }
    }
  }
  return tightest;
}

/** The same limits the Usage page shows, pooled by provider across environments. */
export function useUsageSun(now: number): SunUsage {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const m = useMessages();
  const providers = collectLimitPools(collectLimitAccounts(presentations), now).map(
    (pool): SunProvider => ({
      driver: pool.driver,
      name: providerClients.get(pool.driver)?.label ?? String(pool.driver),
      color: normalizeProviderAccentColor(pool.accounts[0]?.accentColor) ?? barColor(pool.driver),
      windows: displayLimitWindows(pool).map((window) => ({
        id: window.id,
        label: window.label,
        remainingPercent: window.remainingPercent,
        usedPercent: window.usedPercent,
        resetsAt:
          window.resets.length === 0 ? null : Math.min(...window.resets.map(({ at }) => at)),
      })),
    }),
  );
  return {
    providers,
    notices: collectLimitNotices(presentations, m),
    tightest: tightestLimit(providers),
  };
}
