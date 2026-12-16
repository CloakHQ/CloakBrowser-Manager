import { useCallback, useEffect, useMemo, useState } from "react";
import {
  applyAppearance,
  readAccent,
  readInk,
  readTextSize,
  readThemeChoice,
  resolveTheme,
  saveAccent,
  saveInk,
  saveTextSize,
  saveThemeChoice,
  systemPrefersDark,
  type ResolvedTheme,
  type TextSize,
  type ThemeChoice,
} from "../lib/theme";

export interface Appearance {
  /** What the user picked: light / dark / system / poster. */
  choice: ThemeChoice;
  /** What is actually painted: light / dark / poster. */
  resolved: ResolvedTheme;
  textSize: TextSize;
  accent: string | null;
  ink: string | null;
  setChoice: (choice: ThemeChoice) => void;
  setTextSize: (size: TextSize) => void;
  setAccent: (hex: string | null) => void;
  setInk: (hex: string | null) => void;
  resetColors: () => void;
}

/**
 * Owns the appearance state, persists every change under its own key and
 * keeps <html data-theme>, data-text and the derived CSS variables in sync.
 * In "system" mode a matchMedia listener repaints live when the OS flips.
 */
export function useTheme(): Appearance {
  const [choice, setChoiceState] = useState<ThemeChoice>(() => readThemeChoice());
  const [textSize, setTextSizeState] = useState<TextSize>(() => readTextSize());
  const [accent, setAccentState] = useState<string | null>(() => readAccent());
  const [ink, setInkState] = useState<string | null>(() => readInk());
  const [prefersDark, setPrefersDark] = useState<boolean>(() => systemPrefersDark());

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolved = useMemo(() => resolveTheme(choice, prefersDark), [choice, prefersDark]);

  useEffect(() => {
    applyAppearance({ resolved, textSize, accent, ink });
  }, [resolved, textSize, accent, ink]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    saveThemeChoice(next);
  }, []);

  const setTextSize = useCallback((next: TextSize) => {
    setTextSizeState(next);
    saveTextSize(next);
  }, []);

  const setAccent = useCallback((next: string | null) => {
    setAccentState(next);
    saveAccent(next);
  }, []);

  const setInk = useCallback((next: string | null) => {
    setInkState(next);
    saveInk(next);
  }, []);

  const resetColors = useCallback(() => {
    setAccentState(null);
    saveAccent(null);
    setInkState(null);
    saveInk(null);
  }, []);

  return {
    choice,
    resolved,
    textSize,
    accent,
    ink,
    setChoice,
    setTextSize,
    setAccent,
    setInk,
    resetColors,
  };
}