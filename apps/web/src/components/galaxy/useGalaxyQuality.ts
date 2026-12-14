import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import {
  resolveGalaxyQuality,
  type GalaxyPower,
  type GalaxyQualitySetting,
} from "~/lib/agentGalaxy.quality";

export const GALAXY_QUALITY_KEY = "t3code:galaxy-quality";

const QualitySetting = Schema.Literals(["auto", "saver", "balanced", "high", "ultra"]);

interface Battery extends EventTarget {
  readonly charging: boolean;
  readonly level: number;
  readonly dischargingTime: number;
}

let power: GalaxyPower | null = null;
let watching = false;
const listeners = new Set<() => void>();

function watchBattery() {
  if (watching) return;
  watching = true;
  const getBattery = (navigator as { getBattery?: () => Promise<Battery> }).getBattery;
  if (typeof getBattery !== "function") return;
  void getBattery
    .call(navigator)
    .then((battery) => {
      const read = () => {
        // A Mac that holds its charge on the adapter reports no charging but no end either.
        power = {
          pluggedIn: battery.charging || battery.dischargingTime === Infinity,
          level: battery.level,
        };
        for (const listener of listeners) listener();
      };
      read();
      for (const event of ["chargingchange", "levelchange", "dischargingtimechange"]) {
        battery.addEventListener(event, read);
      }
    })
    .catch(() => undefined);
}

function subscribePower(listener: () => void) {
  watchBattery();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The quality the user chose for the galaxy, and the one it draws at with the power it has. */
export function useGalaxyQuality() {
  const [setting, setSetting] = useLocalStorage<GalaxyQualitySetting, GalaxyQualitySetting>(
    GALAXY_QUALITY_KEY,
    "auto",
    QualitySetting,
  );
  const current = useSyncExternalStore(subscribePower, () => power);
  return { setting, setSetting, ...resolveGalaxyQuality(setting, current) };
}
