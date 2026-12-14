/** How much the galaxy draws, from the lightest on the battery to the richest. */
export type GalaxyQuality = "saver" | "balanced" | "high" | "ultra";
export type GalaxyQualitySetting = "auto" | GalaxyQuality;
export type GalaxyQualityReason = "pluggedIn" | "battery" | "lowBattery" | "unknown" | "chosen";

export interface GalaxyQualityProfile {
  /** False draws the original lighter renderer: no light pass, no baked surfaces. */
  readonly enhanced: boolean;
  readonly pixelRatio: number;
  /** The least time between two frames of motion nobody steers. */
  readonly frameMs: number;
  /** Halvings of the bloom; 0 draws none. */
  readonly bloomLevels: number;
  /** The side of a baked surface, in texels. */
  readonly bake: number;
  /** Clouds, city lights and shadows. */
  readonly details: boolean;
  readonly samples: number;
}

export const GALAXY_QUALITIES: readonly GalaxyQuality[] = ["saver", "balanced", "high", "ultra"];

export const GALAXY_QUALITY: Record<GalaxyQuality, GalaxyQualityProfile> = {
  saver: {
    enhanced: false,
    pixelRatio: 1,
    frameMs: 50,
    bloomLevels: 0,
    bake: 0,
    details: false,
    samples: 0,
  },
  balanced: {
    enhanced: true,
    pixelRatio: 1.25,
    frameMs: 33,
    bloomLevels: 4,
    bake: 256,
    details: true,
    samples: 0,
  },
  high: {
    enhanced: true,
    pixelRatio: 1.5,
    frameMs: 30,
    bloomLevels: 5,
    bake: 384,
    details: true,
    samples: 4,
  },
  // Quality buys detail, not frames: past 60 a second a high-refresh display only burns power.
  ultra: {
    enhanced: true,
    pixelRatio: 2,
    frameMs: 16,
    bloomLevels: 6,
    bake: 512,
    details: true,
    samples: 4,
  },
};

export interface GalaxyPower {
  readonly pluggedIn: boolean;
  /** From 0 to 1. */
  readonly level: number;
}

const LOW_BATTERY = 0.2;

/** Auto draws the best while plugged in and saves the battery as it runs out. */
export function resolveGalaxyQuality(
  setting: GalaxyQualitySetting,
  power: GalaxyPower | null,
): { readonly quality: GalaxyQuality; readonly reason: GalaxyQualityReason } {
  if (setting !== "auto") return { quality: setting, reason: "chosen" };
  if (power === null) return { quality: "balanced", reason: "unknown" };
  if (power.pluggedIn) return { quality: "ultra", reason: "pluggedIn" };
  if (power.level <= LOW_BATTERY) return { quality: "saver", reason: "lowBattery" };
  return { quality: "balanced", reason: "battery" };
}
