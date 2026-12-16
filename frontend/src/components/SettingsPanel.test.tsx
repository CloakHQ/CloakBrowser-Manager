// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";
import { I18nProvider } from "../lib/i18n";

vi.mock("../lib/api", () => ({
  api: {
    getSettings: vi.fn().mockResolvedValue({
      license_key_set: false,
      license_key_masked: null,
      release_channel: "stable",
    }),
    updateSettings: vi.fn().mockResolvedValue({
      license_key_set: true,
      license_key_masked: "cb_…1234",
      release_channel: "stable",
    }),
  },
}));

describe("SettingsPanel language", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("cloak.lang", "en");
    document.documentElement.lang = "en";
  });
  afterEach(cleanup);

  it("test_language_select_switches_the_ui_between_english_and_chinese", async () => {
    render(
      <I18nProvider>
        <SettingsPanel onClose={vi.fn()} onSaved={vi.fn()} />
      </I18nProvider>,
    );
    await waitFor(() => expect(screen.getByText("Settings")).toBeTruthy());
    const select = screen.getByTestId("settings-language") as HTMLSelectElement;
    expect(select.value).toBe("en");
    // options are always readable in their own language
    expect(screen.getByText("English")).toBeTruthy();
    expect(screen.getByText("简体中文")).toBeTruthy();
    expect(screen.getByText("CloakBrowser license key")).toBeTruthy();

    fireEvent.change(select, { target: { value: "zh" } });

    expect(localStorage.getItem("cloak.lang")).toBe("zh");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(screen.getByText("设置")).toBeTruthy();
    expect(screen.getByText("CloakBrowser 许可证密钥")).toBeTruthy();
    expect(screen.getByText("更新通道")).toBeTruthy();
    expect(screen.getByText("保存")).toBeTruthy();
    expect((screen.getByTestId("settings-language") as HTMLSelectElement).value).toBe("zh");

    fireEvent.change(screen.getByTestId("settings-language"), { target: { value: "en" } });
    expect(screen.getByText("Settings")).toBeTruthy();
    expect(localStorage.getItem("cloak.lang")).toBe("en");
  });
});