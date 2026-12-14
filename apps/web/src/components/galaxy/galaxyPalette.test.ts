import { converter, parse } from "culori/fn";
import { describe, expect, it } from "vite-plus/test";

import { getStandardThemeColors, getThemeDefinition } from "~/themePalette";

import { galaxyPalette, galaxyStatusColors, galaxyThemeColors } from "./galaxyPalette";

const hueOf = (color: string) => converter("oklch")(parse(color))?.h ?? Number.NaN;
const ATTENTION = "oklch(0.8 0.14 70)";

describe("galaxyStatusColors", () => {
  it("keeps the theme's accent for agents that need the user when it stands apart", () => {
    const iris = galaxyThemeColors(getThemeDefinition("iris"));
    const attention = galaxyStatusColors(iris).attention;
    expect(attention).not.toBe(ATTENTION);
    expect(Math.abs(hueOf(attention) - hueOf(iris.messageAction))).toBeLessThan(1);
  });

  it("falls back to amber when the accent would pass for working or done", () => {
    expect(galaxyStatusColors(getStandardThemeColors("dark")).attention).toBe(ATTENTION);
    expect(galaxyStatusColors(galaxyThemeColors(getThemeDefinition("ocean"))).attention).toBe(
      ATTENTION,
    );
  });
});

describe("galaxyThemeColors", () => {
  it("wears the dark half of a theme that has one", () => {
    const grove = getThemeDefinition("grove");
    expect(galaxyThemeColors(grove).canvas).toBe(grove?.variants?.dark?.canvas);
  });

  it("uses the standard dark colors without a theme", () => {
    expect(galaxyThemeColors(null)).toEqual(getStandardThemeColors("dark"));
  });
});

describe("galaxyPalette", () => {
  const sky = (colors: ReturnType<typeof galaxyThemeColors>) => galaxyPalette(colors).skyGlow;

  it("tints the sky with the theme's canvas", () => {
    const grove = sky(galaxyThemeColors(getThemeDefinition("grove")));
    expect(grove[1]).toBeGreaterThan(grove[2]);
  });

  it("tints a neutral canvas with its accent, and a neutral accent with night blue", () => {
    const dark = getStandardThemeColors("dark");
    const amber = sky({ ...dark, canvas: "#191919", messageAction: "#e8ae5a" });
    const plain = sky({ ...dark, canvas: "#191919", messageAction: "#d4d4d4" });
    expect(amber[0]).toBeGreaterThan(amber[2]);
    expect(plain[2]).toBeGreaterThan(plain[0]);
  });
});
