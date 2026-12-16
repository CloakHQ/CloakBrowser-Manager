import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Palette, RotateCcw, Sun } from "lucide-react";
import type { Appearance } from "../hooks/useTheme";
import { useI18n } from "../lib/i18n";
import {
  ACCENT_PRESETS,
  INK_PRESETS,
  TEXT_SIZES,
  normalizeHex,
  type ResolvedTheme,
  type TextSize,
  type ThemeChoice,
} from "../lib/theme";

interface AppearanceMenuProps {
  appearance: Appearance;
}

/** Miniature of each design language shown in the 2×2 picker. */
const PREVIEWS: { id: ThemeChoice; label: string; bg: string; side: string; ink: string; line: string; accent: string }[] = [
  { id: "light", label: "Light", bg: "#FFFFFF", side: "#FAFAFA", ink: "#111111", line: "#E8E8E8", accent: "#111111" },
  { id: "dark", label: "Dark", bg: "#0B0B0C", side: "#0F0F11", ink: "#E6EDF3", line: "#26262B", accent: "#E0A458" },
  { id: "system", label: "System", bg: "#0B0B0C", side: "#0F0F11", ink: "#E6EDF3", line: "#26262B", accent: "#E0A458" },
  { id: "poster", label: "Poster", bg: "#FFFFFF", side: "#FFD600", ink: "#101010", line: "#111111", accent: "#2546F3" },
];

const CHOICE_ICON: Record<ThemeChoice, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
  poster: Palette,
};

const CHOICE_LABEL: Record<ThemeChoice, string> = {
  light: "Light theme — open appearance",
  dark: "Dark theme — open appearance",
  system: "System theme — open appearance",
  poster: "Poster theme — open appearance",
};

const RESOLVED_TEXT: Record<ResolvedTheme, string> = {
  light: "Light",
  dark: "Dark",
  poster: "Poster",
};

/** Small colour swatch grid + HEX entry shared by the accent and text pickers. */
function ColorPicker({
  title,
  value,
  fallback,
  presets,
  onChange,
  testIdPrefix,
}: {
  title: string;
  value: string | null;
  fallback: string;
  presets: string[];
  onChange: (hex: string | null) => void;
  testIdPrefix: string;
}) {
  const { t } = useI18n();
  const current = (value ?? fallback).toUpperCase();
  const [draft, setDraft] = useState(current);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(current);
    setInvalid(false);
  }, [current]);

  const commit = () => {
    const hex = normalizeHex(draft);
    if (!hex) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onChange(hex === fallback.toUpperCase() ? null : hex);
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-ink-2">{title}</span>
        <label className="flex items-center gap-1 text-[11px] text-ink-muted">
          <span className="sr-only">{t(title)} custom HEX</span>
          <input
            type="color"
            aria-label={`${t(title)} colour picker`}
            value={/^#[0-9a-fA-F]{6}$/.test(current) ? current : fallback}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="h-4 w-4 cursor-pointer border border-border bg-transparent p-0"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((hex) => {
          const active = current === hex.toUpperCase();
          return (
            <button
              key={hex}
              type="button"
              data-testid={`${testIdPrefix}-${hex}`}
              title={hex}
              aria-label={`${t(title)} ${hex}`}
              aria-pressed={active}
              onClick={() => onChange(hex.toUpperCase() === fallback.toUpperCase() ? null : hex)}
              className={`h-5 w-5 border ${active ? "border-accent ring-1 ring-accent ring-offset-1 ring-offset-surface-2" : "border-border hover:border-border-hover"}`}
              style={{ backgroundColor: hex }}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <input
          type="text"
          data-testid={`${testIdPrefix}-hex`}
          aria-label={`${t(title)} HEX`}
          value={draft}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
          onBlur={commit}
          className={`h-7 w-full border bg-surface-2 px-2 font-mono text-xs text-ink focus:border-accent focus:outline-hidden ${invalid ? "border-err" : "border-border"}`}
        />
      </div>
      {invalid && <p className="mt-1 text-[11px] text-err">{t("Use a HEX value like #2546F3")}</p>}
    </div>
  );
}

/**
 * Single-icon appearance entry with a popover: theme (2×2 preview cards),
 * text size (three steps) and colour (accent + text, presets, HEX, reset).
 */
export function AppearanceMenu({ appearance }: AppearanceMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { choice, resolved, textSize, accent, ink, setChoice, setTextSize, setAccent, setInk, resetColors } = appearance;
  const Icon = CHOICE_ICON[choice];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Default accent / ink per resolved theme, used to decide whether the
  // current value is still the theme default when rendering swatch states.
  const fallbackAccent = resolved === "dark" ? "#E0A458" : resolved === "poster" ? "#2546F3" : "#111111";
  const fallbackInk = resolved === "dark" ? "#E6EDF3" : "#111111";

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        data-testid="appearance-trigger"
        onClick={() => setOpen((v) => !v)}
        className="p-1 text-ink-muted transition-colors hover:text-ink"
        title={t(CHOICE_LABEL[choice])}
        aria-label={t(CHOICE_LABEL[choice])}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Icon className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("Appearance")}
          data-testid="appearance-panel"
          className="absolute right-0 top-full z-50 mt-2 w-[292px] border border-border bg-surface-2 p-3 text-left shadow-none"
        >
          {/* Theme: 2×2 preview cards */}
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-ink-2">{t("Theme")}</span>
            <span className="text-[11px] text-ink-muted">{t(RESOLVED_TEXT[resolved])}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PREVIEWS.map((p) => {
              const active = choice === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`theme-${p.id}`}
                  aria-pressed={active}
                  onClick={() => setChoice(p.id)}
                  className={`group relative border p-1 text-left transition-colors ${active ? "border-accent ring-1 ring-accent" : "border-border hover:border-border-hover"}`}
                >
                  <div className="relative h-11 w-full overflow-hidden border border-border" style={{ background: p.bg }}>
                    {p.id === "system" && (
                      <>
                        <div className="absolute bottom-0 left-0 top-0 w-1/2 bg-white" />
                        <div className="absolute bottom-0 left-0 top-0 w-1/2 border-r border-border" />
                        <div className="absolute left-5 top-2 h-1.5 w-6 bg-[#111111]" />
                        <div className="absolute left-5 top-4.5 h-1 w-7 bg-[#E8E8E8]" />
                        <div className="absolute bottom-2 left-5 h-2 w-5 bg-[#111111]" />
                      </>
                    )}
                    {p.id !== "system" && (
                      <>
                    <div className="absolute bottom-0 left-0 top-0 w-3" style={{ background: p.side, borderRight: `1px solid ${p.line}` }} />
                    <div className="absolute left-5 top-2 h-1.5 w-8" style={{ background: p.ink }} />
                    <div className="absolute left-5 top-4.5 h-1 w-10" style={{ background: p.line }} />
                    <div className="absolute bottom-2 left-5 h-2 w-6" style={{ background: p.accent }} />
                      </>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between px-0.5">
                    <span className="text-[11px] font-medium text-ink-2">
                      {t(p.label)}
                    </span>
                    {active && <Check className="h-3 w-3 text-accent" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Text size: three steps */}
          <div className="mt-3 border-t border-border-soft pt-2.5">
            <span className="mb-1.5 block text-xs font-medium text-ink-2">{t("Text")}</span>
            <div className="grid grid-cols-3 gap-1">
              {TEXT_SIZES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`text-${s.id}`}
                  aria-pressed={textSize === s.id}
                  onClick={() => setTextSize(s.id)}
                  className={`border px-1 py-1.5 text-[11px] transition-colors ${textSize === s.id ? "border-accent bg-accent-soft text-accent" : "border-border text-ink-dim hover:text-ink"}`}
                >
                  {t(s.label)}
                  <span className="ml-1 font-mono text-ink-muted">{s.px}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Colour: accent + text, presets, HEX, reset */}
          <div className="mt-3 space-y-3 border-t border-border-soft pt-2.5">
            <ColorPicker
              title={t("Accent")}
              value={accent}
              fallback={fallbackAccent}
              presets={ACCENT_PRESETS}
              onChange={setAccent}
              testIdPrefix="accent"
            />
            <ColorPicker
              title={t("Text color")}
              value={ink}
              fallback={fallbackInk}
              presets={INK_PRESETS}
              onChange={setInk}
              testIdPrefix="ink"
            />
            <button
              type="button"
              data-testid="reset-colors"
              onClick={resetColors}
              disabled={!accent && !ink}
              className="flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              {t("Reset colours")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export type { TextSize };