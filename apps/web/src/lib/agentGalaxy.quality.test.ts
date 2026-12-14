import { describe, expect, it } from "vite-plus/test";

import { GALAXY_QUALITY, resolveGalaxyQuality } from "./agentGalaxy.quality";

describe("resolveGalaxyQuality", () => {
  it("runs at the best quality while the computer is plugged in", () => {
    expect(resolveGalaxyQuality("auto", { pluggedIn: true, level: 0.8 })).toEqual({
      quality: "ultra",
      reason: "pluggedIn",
    });
  });

  it("balances on battery and saves when the battery runs low", () => {
    expect(resolveGalaxyQuality("auto", { pluggedIn: false, level: 0.6 }).quality).toBe("balanced");
    expect(resolveGalaxyQuality("auto", { pluggedIn: false, level: 0.2 })).toEqual({
      quality: "saver",
      reason: "lowBattery",
    });
  });

  it("balances when the browser cannot tell the power source", () => {
    expect(resolveGalaxyQuality("auto", null)).toEqual({ quality: "balanced", reason: "unknown" });
  });

  it("keeps a quality the user chose, whatever the power", () => {
    expect(resolveGalaxyQuality("saver", { pluggedIn: true, level: 1 })).toEqual({
      quality: "saver",
      reason: "chosen",
    });
  });
});

describe("GALAXY_QUALITY", () => {
  it("draws Saver with today's renderer and never runs faster than 60 frames a second", () => {
    expect(GALAXY_QUALITY.saver.enhanced).toBe(false);
    for (const profile of Object.values(GALAXY_QUALITY)) {
      expect(profile.frameMs).toBeGreaterThanOrEqual(16);
    }
  });
});
