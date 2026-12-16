// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppearanceMenu } from "./AppearanceMenu";
import { useTheme } from "../hooks/useTheme";

function MenuHost() {
  const appearance = useTheme();
  return <AppearanceMenu appearance={appearance} />;
}

function installMatchMedia(initialDark: boolean) {
  let matches = initialDark;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const mql = {
    get matches() {
      return matches;
    },
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => mql),
  );
  return {
    flip(dark: boolean) {
      matches = dark;
      for (const cb of listeners) cb({ matches: dark } as MediaQueryListEvent);
    },
  };
}

describe("AppearanceMenu", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-text");
    document.documentElement.removeAttribute("style");
    vi.restoreAllMocks();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("test_entry_is_a_single_icon_button_and_panel_opens_on_click", () => {
    render(<MenuHost />);
    const trigger = screen.getByTestId("appearance-trigger");
    expect(trigger.tagName).toBe("BUTTON");
    expect(screen.queryByTestId("appearance-panel")).toBeNull();
    fireEvent.click(trigger);
    expect(screen.getByTestId("appearance-panel")).toBeTruthy();
    // 2×2 theme preview cards + three text steps
    for (const id of ["theme-light", "theme-dark", "theme-system", "theme-poster"]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    for (const id of ["text-compact", "text-standard", "text-comfortable"]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    // Escape closes it again
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("appearance-panel")).toBeNull();
  });

  it("test_choosing_poster_updates_html_theme_and_persists", () => {
    installMatchMedia(true);
    render(<MenuHost />);
    fireEvent.click(screen.getByTestId("appearance-trigger"));
    fireEvent.click(screen.getByTestId("theme-poster"));
    expect(document.documentElement.getAttribute("data-theme")).toBe("poster");
    expect(localStorage.getItem("cloak.theme")).toBe("poster");
    expect(screen.getByTestId("theme-poster").getAttribute("aria-pressed")).toBe("true");
  });

  it("test_system_follows_os_changes_live", () => {
    const media = installMatchMedia(true);
    const { result } = renderHook(() => useTheme());
    act(() => result.current.setChoice("system"));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    act(() => media.flip(false));
    expect(result.current.resolved).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    act(() => media.flip(true));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("test_text_size_sets_data_text_and_persists", () => {
    render(<MenuHost />);
    fireEvent.click(screen.getByTestId("appearance-trigger"));
    fireEvent.click(screen.getByTestId("text-comfortable"));
    expect(document.documentElement.getAttribute("data-text")).toBe("comfortable");
    expect(localStorage.getItem("cloak.text")).toBe("comfortable");
  });

  it("test_accent_preset_and_custom_hex_apply_derived_variables", () => {
    render(<MenuHost />);
    fireEvent.click(screen.getByTestId("appearance-trigger"));

    fireEvent.click(screen.getByTestId("accent-#2546F3"));
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--accent")).toBe("#2546F3");
    expect(root.style.getPropertyValue("--accent-soft")).toContain("rgba(37, 70, 243");
    expect(root.style.getPropertyValue("--on-accent")).toBe("#FFFFFF");
    expect(localStorage.getItem("cloak.accent")).toBe("#2546F3");

    // custom HEX: Enter commits, invalid value shows an error and changes nothing
    const hex = screen.getByTestId("accent-hex");
    fireEvent.change(hex, { target: { value: "ff8800" } });
    fireEvent.keyDown(hex, { key: "Enter" });
    expect(root.style.getPropertyValue("--accent")).toBe("#FF8800");
    expect(localStorage.getItem("cloak.accent")).toBe("#FF8800");

    fireEvent.change(hex, { target: { value: "zzz" } });
    fireEvent.blur(hex);
    expect(screen.getByText(/Use a HEX value/)).toBeTruthy();
    expect(root.style.getPropertyValue("--accent")).toBe("#FF8800");
  });

  it("test_text_colour_preset_and_reset_colours", () => {
    render(<MenuHost />);
    fireEvent.click(screen.getByTestId("appearance-trigger"));

    fireEvent.click(screen.getByTestId("ink-#1F2937"));
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--text")).toBe("#1F2937");
    expect(root.style.getPropertyValue("--text-2")).toBeTruthy();
    expect(root.style.getPropertyValue("--text-faint")).toBeTruthy();

    fireEvent.click(screen.getByTestId("accent-#2546F3"));
    expect(localStorage.getItem("cloak.accent")).toBe("#2546F3");
    expect(localStorage.getItem("cloak.ink")).toBe("#1F2937");

    fireEvent.click(screen.getByTestId("reset-colors"));
    expect(localStorage.getItem("cloak.accent")).toBeNull();
    expect(localStorage.getItem("cloak.ink")).toBeNull();
    expect(root.style.getPropertyValue("--accent")).toBe("");
    expect(root.style.getPropertyValue("--text")).toBe("");
  });
});