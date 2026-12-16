import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LAYOUT_LANDSCAPE,
  LAYOUT_PORTRAIT,
  MobileKeyboard,
  parseLayout,
} from "./MobileKeyboard";

function renderKb() {
  const sendKey = vi.fn();
  const onSwitchToIme = vi.fn();
  const onClose = vi.fn();
  render(<MobileKeyboard sendKey={sendKey} onSwitchToIme={onSwitchToIme} onClose={onClose} />);
  return { sendKey, onSwitchToIme, onClose };
}

describe("MobileKeyboard", () => {
  afterEach(cleanup);

  it("uses 84 keys in both orientations with 15-unit portrait and 16-unit landscape rows", () => {
    const sum = (rows: string[]) => rows.map((r) => parseLayout([r])[0].reduce((a, c) => a + c.units, 0));
    expect(sum(LAYOUT_PORTRAIT)).toEqual(Array(7).fill(15));
    expect(sum(LAYOUT_LANDSCAPE)).toEqual(Array(6).fill(16));
    const count = (rows: string[]) => rows.reduce((n, r) => n + parseLayout([r])[0].filter((c) => !c.gap).length, 0);
    expect(count(LAYOUT_PORTRAIT)).toBe(84);
    expect(count(LAYOUT_LANDSCAPE)).toBe(84);
    expect(parseLayout(["BKSP*2 HOME"])[0][0]).toMatchObject({ token: "BKSP", units: 2 });
    expect(parseLayout(["\\ x"])[0][0]).toMatchObject({ token: "\\", units: 1 });
  });

  it("sends shifted symbols and uppercase letters using the sticky Shift layer", () => {
    const { sendKey } = renderKb();
    fireEvent.click(screen.getAllByRole("button", { name: "SHIFT" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "a" }));
    expect(sendKey).toHaveBeenNthCalledWith(1, 0xffe1, "ShiftLeft", true);
    expect(sendKey).toHaveBeenNthCalledWith(2, 0x41, "KeyA", true);
    expect(sendKey).toHaveBeenNthCalledWith(4, 0xffe1, "ShiftLeft", false);

    sendKey.mockClear();
    fireEvent.click(screen.getAllByRole("button", { name: "SHIFT" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    expect(sendKey).toHaveBeenCalledWith(0x21, "Digit1", true);
  });

  it("Caps locks letters, Ctrl is one-shot, and the 中 key opens the IME panel", () => {
    const { sendKey, onSwitchToIme } = renderKb();
    fireEvent.click(screen.getByRole("button", { name: "CAPS" }));
    fireEvent.click(screen.getByRole("button", { name: "q" }));
    expect(sendKey).toHaveBeenCalledWith(0x51, "KeyQ", true);
    expect(screen.getByRole("button", { name: "CAPS" }).getAttribute("aria-pressed")).toBe("true");

    sendKey.mockClear();
    fireEvent.click(screen.getAllByRole("button", { name: "CTRL" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "c" }));
    expect(sendKey).toHaveBeenNthCalledWith(1, 0xffe3, "ControlLeft", true);
    expect(sendKey).toHaveBeenNthCalledWith(2, 0x43, "KeyC", true);
    expect(sendKey).toHaveBeenNthCalledWith(4, 0xffe3, "ControlLeft", false);

    fireEvent.click(screen.getByRole("button", { name: "IME" }));
    expect(onSwitchToIme).toHaveBeenCalledOnce();
  });
});
