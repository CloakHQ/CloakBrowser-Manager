// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  I18nProvider,
  LANG_KEY,
  ZH,
  detectLang,
  saveLang,
  translate,
  useI18n,
} from "./i18n";

function Probe() {
  const { lang, t, setLang } = useI18n();
  return (
    <div>
      <span data-testid="lang">{lang}</span>
      <span data-testid="out">{t("New Profile")}</span>
      <span data-testid="vars">{t("{n} running", { n: 3 })}</span>
      <button onClick={() => setLang("zh")}>to-zh</button>
    </div>
  );
}

describe("i18n", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.lang = "";
  });

  it("test_detect_lang_prefers_stored_then_browser_language", () => {
    expect(detectLang()).toBe("en");
    localStorage.setItem(LANG_KEY, "zh");
    expect(detectLang()).toBe("zh");
    localStorage.setItem(LANG_KEY, "fr");
    const spy = vi.spyOn(navigator, "language", "get").mockReturnValue("zh-CN");
    expect(detectLang()).toBe("zh");
    spy.mockReturnValue("en-US");
    expect(detectLang()).toBe("en");
    spy.mockRestore();
  });

  it("test_translate_falls_back_to_english_and_fills_placeholders", () => {
    expect(translate("en", "New Profile")).toBe("New Profile");
    expect(translate("zh", "New Profile")).toBe("新建环境");
    expect(translate("zh", "Unknown key stays")).toBe("Unknown key stays");
    expect(translate("en", "{n} running", { n: 4 })).toBe("4 running");
    expect(translate("zh", "{n} running", { n: 4 })).toBe("4 个运行中");
  });

  it("test_chinese_dictionary_has_no_empty_or_untranslated_identical_values", () => {
    // Brand names and language names intentionally stay the same.
    const allowedSame = new Set(["English", "简体中文", "Pro"]);
    for (const [key, value] of Object.entries(ZH)) {
      expect(value.trim().length, key).toBeGreaterThan(0);
      if (!allowedSame.has(key)) expect(value, key).not.toBe(key);
    }
    // every placeholder in a key survives in its translation
    for (const [key, value] of Object.entries(ZH)) {
      const inKey = key.match(/\{\w+\}/g) ?? [];
      const inVal = value.match(/\{\w+\}/g) ?? [];
      expect(inVal.sort(), key).toEqual(inKey.sort());
    }
  });

  it("test_switching_language_updates_consumers_html_lang_and_storage", () => {
    localStorage.setItem(LANG_KEY, "en");
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("out").textContent).toBe("New Profile");
    expect(document.documentElement.lang).toBe("en");

    act(() => saveLang("zh"));
    // saveLang alone does not re-render; the provider setter does:
    act(() => {
      screen.getByText("to-zh").click();
    });
    expect(screen.getByTestId("lang").textContent).toBe("zh");
    expect(screen.getByTestId("out").textContent).toBe("新建环境");
    expect(screen.getByTestId("vars").textContent).toBe("3 个运行中");
    expect(localStorage.getItem(LANG_KEY)).toBe("zh");
    expect(document.documentElement.lang).toBe("zh-CN");
  });
});