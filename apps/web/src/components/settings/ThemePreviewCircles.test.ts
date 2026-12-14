import { describe, expect, it } from "vite-plus/test";

import { getStandardThemeColors, type ThemeDefinition } from "../../themePalette";
import { getThemeCardDefinition, previewColorsOf } from "./ThemePreviewCircles";

const theme = (css?: string): ThemeDefinition => ({
  id: "sky",
  label: "Sky",
  appearance: "dark",
  colors: { ...getStandardThemeColors("dark"), accent: "#e8ae5a", messageAction: "#e8ae5a" },
  variants: {
    light: { ...getStandardThemeColors("light"), accent: "#8a5a00", messageAction: "#8a5a00" },
  },
  ...(css === undefined ? {} : { css }),
});

describe("getThemeCardDefinition", () => {
  it("shows the accent when the theme names no preview color", () => {
    const dark = previewColorsOf(getThemeCardDefinition(theme()), "dark");
    expect(dark?.accent).toBe("#e8ae5a");
    expect(dark?.messageAction).toBe("#e8ae5a");
  });

  it("leads with the preview color its CSS names and keeps the accent as the spark", () => {
    const card = getThemeCardDefinition(
      theme(":root { --theme-preview: #70a8f5; --theme-preview-light: #3f78c8; }"),
    );
    expect(previewColorsOf(card, "dark")?.accent).toBe("#70a8f5");
    expect(previewColorsOf(card, "dark")?.messageAction).toBe("#e8ae5a");
    expect(previewColorsOf(card, "light")?.accent).toBe("#3f78c8");
    expect(previewColorsOf(card, "light")?.messageAction).toBe("#8a5a00");
  });
});
