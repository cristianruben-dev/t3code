import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import { providersWithLimits } from "@t3tools/shared/usageLimits";
import { limitsNotice } from "@t3tools/shared/usageLimitsCopy";

import { useNowMinute } from "~/hooks/useNowMinute";
import { useServerConfigs } from "~/state/entities";
import { useEnvironmentProviders } from "~/state/environments";

import { providerClients } from "../settings/providerDriverMeta";

export interface UsageSun {
  readonly usedPercent: number;
  readonly label: string;
  readonly resetsAt: string | null;
}

function busiestWindow(
  providersByEnvironment: ReadonlyMap<EnvironmentId, ReadonlyArray<ServerProvider>>,
  enabledEnvironments: ReadonlyMap<EnvironmentId, unknown>,
  now: number,
): UsageSun | null {
  let busiest: UsageSun | null = null;
  for (const [environmentId, providers] of providersByEnvironment) {
    if (!enabledEnvironments.has(environmentId)) continue;
    for (const provider of providersWithLimits(providers)) {
      const limits = provider.usageLimits;
      if (limits === undefined || limitsNotice(limits) !== null) continue;
      for (const window of limits.windows) {
        if (window.kind !== "session" && window.kind !== "weekly") continue;
        if (window.resetsAt !== undefined && Date.parse(window.resetsAt) <= now) continue;
        if (busiest !== null && window.usedPercent <= busiest.usedPercent) continue;
        const name =
          provider.displayName ?? providerClients.get(provider.driver)?.label ?? provider.driver;
        busiest = {
          usedPercent: window.usedPercent,
          label: `${name} · ${window.label}`,
          resetsAt: window.resetsAt ?? null,
        };
      }
    }
  }
  return busiest;
}

/** The fullest session or weekly limit window among enabled environments, or null when none is known. */
export function useUsageSun(): UsageSun | null {
  const providersByEnvironment = useEnvironmentProviders();
  const enabledEnvironments = useServerConfigs();
  const now = Date.parse(`${useNowMinute()}:00Z`);
  return busiestWindow(providersByEnvironment, enabledEnvironments, now);
}
