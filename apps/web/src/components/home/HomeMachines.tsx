import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useSyncExternalStore } from "react";

import { isPageInView, subscribePageInView } from "~/lib/documentActivity";
import { formatBytes } from "~/lib/formatBytes";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { useEnvironments } from "~/state/environments";
import { serverEnvironment } from "~/state/server";

import { percentOf } from "@t3tools/client-runtime/host-storage";

function Meter(props: {
  readonly label: string;
  readonly value: string;
  readonly percent: number;
}) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1.5 py-1.5 text-xs">
      <span className="text-muted-foreground">{props.label}</span>
      <span className="font-medium tabular-nums">{props.value}</span>
      <span className="col-span-2 h-[3px] overflow-hidden rounded-full bg-muted-foreground/20">
        <span
          className="block h-full origin-left rounded-full bg-foreground/80 transition-transform duration-700 ease-out motion-reduce:transition-none starting:scale-x-0"
          style={{ transform: `scaleX(${props.percent / 100})` }}
        />
      </span>
    </div>
  );
}

function Machine(props: { readonly environmentId: EnvironmentId; readonly label: string }) {
  const gt = useGT();
  const result = useAtomValue(
    serverEnvironment.liveHostResources({ environmentId: props.environmentId, input: {} }),
  );
  if (result._tag !== "Success") return null;
  const { cpuUtilization, totalMemoryBytes, availableMemoryBytes } = result.value;
  const usedMemory = totalMemoryBytes - availableMemoryBytes;
  return (
    <section className="border-border px-4 py-3 not-first:border-t">
      <h2 className="mb-1 truncate text-sm font-medium">{props.label}</h2>
      {cpuUtilization === null ? null : (
        <Meter
          label={gt({ context: "machine load row label" })`CPU`}
          value={`${percentOf(cpuUtilization)}%`}
          percent={percentOf(cpuUtilization)}
        />
      )}
      {totalMemoryBytes > 0 ? (
        <Meter
          label={gt({ context: "machine load row label" })`Memory`}
          value={`${formatBytes(usedMemory)} / ${formatBytes(totalMemoryBytes)}`}
          percent={percentOf(usedMemory / totalMemoryBytes)}
        />
      ) : null}
    </section>
  );
}

/** How busy each connected machine is. */
export function HomeMachines() {
  const { environments } = useEnvironments();
  // A hidden window must not keep polling every machine.
  const view = useOwnerWindow();
  const visible = useSyncExternalStore(
    (listener) => subscribePageInView(listener, view),
    () => isPageInView(view),
  );
  if (!visible) return null;
  return (
    <aside
      data-home-card
      className="home-rise overflow-hidden rounded-2xl border border-border bg-card empty:hidden"
    >
      {environments
        .filter((environment) => environment.connection.phase === "connected")
        .map((environment) => (
          <Machine
            key={environment.environmentId}
            environmentId={environment.environmentId}
            label={environment.label}
          />
        ))}
    </aside>
  );
}
