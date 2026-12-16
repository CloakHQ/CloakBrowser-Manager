// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCENT_PRESETS,
  INK_PRESETS,
  applyAppearance,
  contrastRatio,
  derivedVars,
  luminance,
  mix,
  normalizeHex,
  readAccent,
  readInk,
  readableOn,
  resolveTheme,
  rgba,
  saveAccent,
  saveInk,
  saveTextSize,
  saveThemeChoice,
  readThemeChoice,
  readTextSize,
  systemPrefersDark,
  ACCENT_KEY,
  INK_KEY,
  TEXT_KEY,
  THEME_KEY,
} from "./theme";

describe("theme resolution", () => {
  it("test_maps_the_four_choices_onto_three_design_languages", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("poster", true)).toBe("poster");
    // "system" follows the OS preference both ways.
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

describe("colour helpers", () => {
  it("test_mixes_and_formats_rgba", () => {
    expect(mix("#FFFFFF", "#000000", 0.5)).toBe("#808080");
    expect(mix("#2546F3", "#000000", 0)).toBe("#2546F3");
    expect(mix("#2546F3", "#FFFFFF", 1)).toBe("#FFFFFF");
    expect(rgba("#2546F3", 0.1)).toBe("rgba(37, 70, 243, 0.1)");
  });

  it("test_normalizes_hex_input", () => {
    expect(normalizeHex("#2546f3")).toBe("#2546F3");
    expect(normalizeHex("2546f3")).toBe("#2546F3");
    expect(normalizeHex("#abc")).toBe("#AABBCC");
    expect(normalizeHex("nope")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
  });

  it("test_picks_a_readable_foreground_for_any_accent", () => {
    expect(readableOn("#111111")).toBe("#FFFFFF");
    expect(readableOn("#E0A458")).toBe("#111111");
    expect(readableOn("#2546F3")).toBe("#FFFFFF");
    expect(contrastRatio("#111111", "#FFFFFF")).toBeGreaterThan(4.5);
    expect(luminance("#FFFFFF")).toBeCloseTo(1, 5);
    expect(luminance("#000000")).toBeCloseTo(0, 5);
  });

  it("test_presets_avoid_pure_red_and_yellow", () => {
    expect(ACCENT_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(ACCENT_PRESETS.length).toBeLessThanOrEqual(8);
    expect(INK_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const hex of ACCENT_PRESETS) {
      expect(hex).toMatch(/^#[0-9A-F]{6}$/i);
      expect(["#FF0000", "#FFFF00", "#E63329"].includes(hex.toUpperCase())).toBe(false);
    }
  });
});

describe("derived theme variables", () => {
  it("test_accent_drives_hover_soft_border_and_foreground", () => {
    const light = derivedVars("light", "#2546F3", null);
    expect(light["--accent"]).toBe("#2546F3");
    expect(light["--accent-2"]).toBe(mix("#2546F3", "#000000", 0.16));
    expect(light["--accent-soft"]).toBe("rgba(37, 70, 243, 0.09)");
    expect(light["--accent-border"]).toBe("rgba(37, 70, 243, 0.18)");
    expect(light["--accent-ink"]).toBe(mix("#2546F3", "#000000", 0.55));
    expect(light["--on-accent"]).toBe("#FFFFFF");

    const dark = derivedVars("dark", "#6D5BD0", null);
    expect(dark["--accent-2"]).toBe(mix("#6D5BD0", "#FFFFFF", 0.16));
    expect(dark["--accent-soft"]).toBe("rgba(109, 91, 208, 0.16)");
    expect(dark["--accent-border"]).toBe("rgba(109, 91, 208, 0.32)");
    expect(dark["--accent-ink"]).toBe(mix("#6D5BD0", "#FFFFFF", 0.55));
  });

  it("test_text_colour_derives_four_lower_levels_towards_the_background", () => {
    const dark = derivedVars("dark", null, "#F2F2EF");
    expect(dark["--text"]).toBe("#F2F2EF");
    expect(dark["--text-2"]).toBe(mix("#F2F2EF", "#0B0B0C", 0.22));
    expect(dark["--text-dim"]).toBe(mix("#F2F2EF", "#0B0B0C", 0.42));
    expect(dark["--text-muted"]).toBe(mix("#F2F2EF", "#0B0B0C", 0.52));
    expect(dark["--text-faint"]).toBe(mix("#F2F2EF", "#0B0B0C", 0.62));

    const light = derivedVars("light", null, "#1F2937");
    expect(light["--text-dim"]).toBe(mix("#1F2937", "#FFFFFF", 0.42));
  });

  it("test_no_overrides_means_no_inline_vars", () => {
    expect(derivedVars("poster", null, null)).toEqual({});
  });
});

describe("persistence and application", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-text");
    document.documentElement.removeAttribute("style");
  });
  afterEach(() => vi.restoreAllMocks());

  it("test_each_preference_has_its_own_key_and_survives_a_theme_switch", () => {
    saveThemeChoice("poster");
    saveTextSize("comfortable");
    saveAccent("#2546f3");
    saveInk("#1f2937");
    expect(localStorage.getItem(THEME_KEY)).toBe("poster");
    expect(localStorage.getItem(TEXT_KEY)).toBe("comfortable");
    expect(localStorage.getItem(ACCENT_KEY)).toBe("#2546F3");
    expect(localStorage.getItem(INK_KEY)).toBe("#1F2937");
    expect(readThemeChoice()).toBe("poster");
    expect(readTextSize()).toBe("comfortable");
    expect(readAccent()).toBe("#2546F3");
    expect(readInk()).toBe("#1F2937");

    // Switching theme alone must not touch the colour overrides.
    saveThemeChoice("light");
    expect(readThemeChoice()).toBe("light");
    expect(readAccent()).toBe("#2546F3");
    expect(readInk()).toBe("#1F2937");
  });

  it("test_rejects_garbage_from_storage", () => {
    localStorage.setItem(THEME_KEY, "neon");
    localStorage.setItem(TEXT_KEY, "huge");
    localStorage.setItem(ACCENT_KEY, "red");
    expect(readThemeChoice()).toBe("dark");
    expect(readTextSize()).toBe("standard");
    expect(readAccent()).toBeNull();
    saveAccent("#123456");
    saveInk("#654321");
    saveAccent(null);
    expect(readAccent()).toBeNull();
    saveInk(null);
    expect(readInk()).toBeNull();
  });

  it("test_apply_appearance_writes_theme_text_and_inline_tokens", () => {
    applyAppearance({ resolved: "poster", textSize: "compact", accent: "#2546F3", ink: "#1F2937" });
    const root = document.documentElement;
    expect(root.getAttribute("data-theme")).toBe("poster");
    expect(root.getAttribute("data-text")).toBe("compact");
    expect(root.style.getPropertyValue("--accent")).toBe("#2546F3");
    expect(root.style.getPropertyValue("--accent-soft")).toBe("rgba(37, 70, 243, 0.09)");
    expect(root.style.getPropertyValue("--on-accent")).toBe("#FFFFFF");
    expect(root.style.getPropertyValue("--text")).toBe("#1F2937");
    expect(root.style.getPropertyValue("--text-dim")).toBe(mix("#1F2937", "#FFFFFF", 0.42));

    // Clearing the overrides removes the inline copies so CSS theme values win again.
    applyAppearance({ resolved: "light", textSize: "standard", accent: null, ink: null });
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(root.style.getPropertyValue("--accent")).toBe("");
    expect(root.style.getPropertyValue("--text-2")).toBe("");
  });

  it("test_system_preference_reads_match_media", () => {
    const listeners: ((e: { matches: boolean }) => void)[] = [];
    const mql = {
      matches: true,
      addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => listeners.push(cb),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue(mql));
    expect(systemPrefersDark()).toBe(true);
    mql.matches = false;
    expect(systemPrefersDark()).toBe(false);
    vi.unstubAllGlobals();
  });
});