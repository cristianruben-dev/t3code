import "culori/css";
import { converter, parse } from "culori/fn";
import { readableThemeColorOn } from "@t3tools/shared/themeColors";
import { useSyncExternalStore } from "react";

import { useTheme } from "~/hooks/useTheme";
import type { GalaxyPalette, Rgb } from "~/lib/agentGalaxy";
import {
  getStandardThemeColors,
  getThemeDefinition,
  getThemeColorsForMode,
  getThemeColorVariable,
  resolveThemeHalf,
  subscribeToCustomThemes,
  THEME_COLOR_ROLES,
  type ThemeColors,
  type ThemeDefinition,
} from "~/themePalette";

const toOklch = converter("oklch");
const toRgb = converter("rgb");

// Status hues the theme has no role for; they only need to read on a dark sky.
const WORKING = "oklch(0.72 0.14 252)";
const DONE = "oklch(0.8 0.15 162)";
const ATTENTION = "oklch(0.8 0.14 70)";

/** Space is dark in every theme, so the galaxy wears the dark half of the theme in use. */
export function galaxyThemeColors(definition: ThemeDefinition | null): ThemeColors {
  const dark = definition === null ? null : getThemeColorsForMode(definition, "dark");
  if (dark) return dark;
  const standard = getStandardThemeColors("dark");
  if (definition === null) return standard;
  // A light-only theme keeps its accent, lifted until it reads on the dark sky.
  const lift = (color: string) => readableThemeColorOn(color, standard.canvas, 4.5);
  const action = lift(definition.colors.messageAction);
  return {
    ...standard,
    accent: lift(definition.colors.accent),
    focus: lift(definition.colors.focus),
    messageAction: action,
    messageActionForeground: readableThemeColorOn(standard.canvas, action, 4.5),
  };
}

function oklchOf(color: string) {
  const parsed = toOklch(parse(color));
  return { l: parsed?.l ?? 0, c: parsed?.c ?? 0, h: parsed?.h ?? 0 };
}

function rgbOf(color: string): Rgb {
  const parsed = toRgb(parse(color));
  const unit = (value: number | undefined) => Math.min(1, Math.max(0, value ?? 0));
  return [unit(parsed?.r), unit(parsed?.g), unit(parsed?.b)];
}

const oklch = (l: number, c: number, h: number) => `oklch(${l} ${c} ${h})`;

function hueGap(a: number, b: number) {
  const gap = Math.abs(a - b) % 360;
  return gap > 180 ? 360 - gap : gap;
}

/** The colors of the space the galaxy draws, following the theme in use. */
export function useGalaxyColors(): ThemeColors {
  const { theme, themeHalves } = useTheme();
  const darkTheme = resolveThemeHalf(theme, themeHalves, "dark");
  const definition = useSyncExternalStore(subscribeToCustomThemes, () =>
    getThemeDefinition(darkTheme),
  );
  return galaxyThemeColors(definition);
}

/** Status colors that stay apart: the agents that wait for the user wear the theme's accent,
 * unless it would pass for working. */
export function galaxyStatusColors(colors: ThemeColors) {
  const accent = oklchOf(colors.messageAction);
  const failed = readableThemeColorOn(colors.error, colors.canvas, 4.5);
  const blends =
    accent.c < 0.06 ||
    hueGap(accent.h, oklchOf(WORKING).h) < 50 ||
    hueGap(accent.h, oklchOf(DONE).h) < 50 ||
    hueGap(accent.h, oklchOf(failed).h) < 20;
  return {
    attention: blends
      ? ATTENTION
      : oklch(Math.min(Math.max(accent.l, 0.72), 0.86), Math.max(accent.c, 0.1), accent.h),
    working: WORKING,
    done: DONE,
    failed,
    limited: readableThemeColorOn(colors.warning, colors.canvas, 4.5),
  };
}

/** The colors as the variables the stage maps its tokens from. */
export function galaxyThemeStyle(colors: ThemeColors): Record<string, string> {
  const status = galaxyStatusColors(colors);
  return {
    ...Object.fromEntries(
      THEME_COLOR_ROLES.map((role) => [getThemeColorVariable(role), colors[role]]),
    ),
    "--galaxy-attention": status.attention,
    "--galaxy-attention-foreground": colors.canvas,
    "--galaxy-working": status.working,
    "--galaxy-done": status.done,
    "--galaxy-failed": status.failed,
    "--galaxy-limited": status.limited,
  };
}

/** What the canvas paints with: the theme's sky and the status colors the cards use. */
export function galaxyPalette(colors: ThemeColors): GalaxyPalette {
  const canvas = oklchOf(colors.canvas);
  const accent = oklchOf(colors.messageAction);
  // A neutral canvas takes its accent's hue, and a neutral accent the night blue the galaxy was drawn in.
  // A borrowed hue stays faint, so the planets that need the user still stand out.
  const tinted = canvas.c > 0.006;
  const borrowed = !tinted && accent.c > 0.06;
  const hue = tinted ? canvas.h : borrowed ? accent.h : 262;
  const chroma = tinted ? Math.min(Math.max(canvas.c, 0.03), 0.06) : borrowed ? 0.022 : 0.035;
  const status = galaxyStatusColors(colors);
  return {
    needsYou: rgbOf(status.attention),
    working: rgbOf(status.working),
    done: rgbOf(status.done),
    failed: rgbOf(status.failed),
    limited: rgbOf(status.limited),
    idle: rgbOf(oklch(0.55, Math.min(chroma, 0.04), hue)),
    star: rgbOf(oklch(0.9, 0.03, hue)),
    skyBase: rgbOf(oklch(0.13, chroma, hue)),
    skyGlow: rgbOf(oklch(0.43, Math.min(chroma * 2.6, 0.14), hue)),
    dust: rgbOf(oklch(0.75, Math.min(chroma * 2.2, 0.11), hue)),
  };
}
