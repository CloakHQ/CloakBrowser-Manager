/**
 * Appearance / theming for CloakBrowser Manager.
 *
 * Four user-facing choices map onto three design languages:
 *   light  -> 纯白 (white canvas, ink accent)
 *   dark   -> 墨夜 (near-black canvas, warm accent)
 *   system -> follows prefers-color-scheme live, resolving to light or dark
 *   poster -> 色块 (white canvas, black structural lines, cobalt accent)
 *
 * The resolved theme is written to <html data-theme="light|dark|poster">;
 * every colour in the UI is a CSS custom property defined per theme in
 * styles/globals.css. Custom accent / text colours are derived here and
 * written as inline overrides on :root so switching themes never loses them.
 *
 * The inline bootstrap script in index.html duplicates the storage keys and
 * the system-resolution rule; keep the two in sync.
 */

export type ThemeChoice = "light" | "dark" | "system" | "poster";
export type ResolvedTheme = "light" | "dark" | "poster";
export type TextSize = "compact" | "standard" | "comfortable";

export const THEME_KEY = "cloak.theme";
export const TEXT_KEY = "cloak.text";
export const ACCENT_KEY = "cloak.accent";
export const INK_KEY = "cloak.ink";

export const THEME_CHOICES: ThemeChoice[] = ["light", "dark", "system", "poster"];
export const TEXT_SIZES: { id: TextSize; label: string; px: number }[] = [
  { id: "compact", label: "Compact", px: 13 },
  { id: "standard", label: "Standard", px: 14 },
  { id: "comfortable", label: "Comfortable", px: 15 },
];

/** Low-saturation presets: dark backgrounds amplify saturation, so no pure red/yellow. */
export const ACCENT_PRESETS = [
  "#111111",
  "#2546F3",
  "#E0A458",
  "#1F6E52",
  "#6D5BD0",
  "#B4532A",
  "#0F766E",
  "#475569",
];

/** Text-colour presets: dark inks for light themes, pale inks for dark. */
export const INK_PRESETS = [
  "#111111",
  "#1F2937",
  "#3D3D3D",
  "#0B0B0C",
  "#E6EDF3",
  "#B9C3CF",
  "#F2F2EF",
  "#94A0AD",
];

const RESOLVED: ResolvedTheme[] = ["light", "dark", "poster"];
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidThemeChoice(v: unknown): v is ThemeChoice {
  return v === "light" || v === "dark" || v === "system" || v === "poster";
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === "system") return prefersDark ? "dark" : "light";
  return choice;
}

export function isDarkResolved(theme: ResolvedTheme): boolean {
  return theme === "dark";
}

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private mode / disabled storage: the choice still applies for this tab.
  }
}

export function readThemeChoice(): ThemeChoice {
  const raw = storageGet(THEME_KEY);
  return isValidThemeChoice(raw) ? raw : "dark";
}

export function readTextSize(): TextSize {
  const raw = storageGet(TEXT_KEY);
  return raw === "compact" || raw === "standard" || raw === "comfortable" ? raw : "standard";
}

export function readAccent(): string | null {
  const raw = storageGet(ACCENT_KEY);
  return raw && HEX_RE.test(raw) ? raw.toUpperCase() : null;
}

export function readInk(): string | null {
  const raw = storageGet(INK_KEY);
  return raw && HEX_RE.test(raw) ? raw.toUpperCase() : null;
}

export function saveThemeChoice(choice: ThemeChoice) {
  storageSet(THEME_KEY, choice);
}
export function saveTextSize(size: TextSize) {
  storageSet(TEXT_KEY, size);
}
export function saveAccent(hex: string | null) {
  storageSet(ACCENT_KEY, hex && HEX_RE.test(hex) ? hex.toUpperCase() : null);
}
export function saveInk(hex: string | null) {
  storageSet(INK_KEY, hex && HEX_RE.test(hex) ? hex.toUpperCase() : null);
}

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (HEX_RE.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const h = withHash.slice(1);
    const r = h.charAt(0);
    const g = h.charAt(1);
    const b = h.charAt(2);
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** Mix `hex` towards `other` by `ratio` (0 = hex, 1 = other). */
export function mix(hex: string, other: string, ratio: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(other);
  return toHex(
    a[0] + (b[0] - a[0]) * ratio,
    a[1] + (b[1] - a[1]) * ratio,
    a[2] + (b[2] - a[2]) * ratio,
  );
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** WCAG relative luminance, used to pick a readable foreground for any accent. */
export function luminance(hex: string): number {
  const [rawR, rawG, rawB] = hexToRgb(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rawR) + 0.7152 * lin(rawG) + 0.0722 * lin(rawB);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Button text on top of the accent: white or near-black, whichever reads better. */
export function readableOn(hex: string): string {
  return contrastRatio(hex, "#FFFFFF") >= contrastRatio(hex, "#111111") ? "#FFFFFF" : "#111111";
}

const THEME_BG: Record<ResolvedTheme, string> = {
  light: "#FFFFFF",
  dark: "#0B0B0C",
  poster: "#FFFFFF",
};

/**
 * Derived colour tokens. Only the base accent and text colours are user
 * choices; hover, soft fills, borders and the four lower text levels are
 * always computed here so the page never has to know.
 */
export function derivedVars(
  theme: ResolvedTheme,
  accent: string | null,
  ink: string | null,
): Record<string, string> {
  const vars: Record<string, string> = {};
  const dark = isDarkResolved(theme);
  const bg = THEME_BG[theme];

  if (accent) {
    vars["--accent"] = accent;
    // Hover: a touch darker on light canvases, a touch brighter on dark ones.
    vars["--accent-2"] = dark ? mix(accent, "#FFFFFF", 0.16) : mix(accent, "#000000", 0.16);
    vars["--accent-3"] = dark ? mix(accent, "#FFFFFF", 0.3) : mix(accent, "#FFFFFF", 0.2);
    vars["--accent-soft"] = rgba(accent, dark ? 0.16 : 0.09);
    vars["--accent-border"] = rgba(accent, dark ? 0.32 : 0.18);
    vars["--accent-ink"] = dark ? mix(accent, "#FFFFFF", 0.55) : mix(accent, "#000000", 0.55);
    vars["--on-accent"] = readableOn(accent);
  }
  if (ink) {
    vars["--text"] = ink;
    vars["--text-2"] = mix(ink, bg, 0.22);
    vars["--text-dim"] = mix(ink, bg, 0.42);
    vars["--text-muted"] = mix(ink, bg, 0.52);
    vars["--text-faint"] = mix(ink, bg, 0.62);
  }
  return vars;
}

const MANAGED_VARS = [
  "--accent",
  "--accent-2",
  "--accent-3",
  "--accent-soft",
  "--accent-border",
  "--accent-ink",
  "--on-accent",
  "--text",
  "--text-2",
  "--text-dim",
  "--text-muted",
  "--text-faint",
];

/** Apply the resolved theme, text size and colour overrides to <html>. */
export function applyAppearance(opts: {
  resolved: ResolvedTheme;
  textSize: TextSize;
  accent: string | null;
  ink: string | null;
}) {
  const root = document.documentElement;
  if (RESOLVED.includes(opts.resolved)) root.setAttribute("data-theme", opts.resolved);
  root.setAttribute("data-text", opts.textSize);
  for (const name of MANAGED_VARS) root.style.removeProperty(name);
  const vars = derivedVars(opts.resolved, opts.accent, opts.ink);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
}

export function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}