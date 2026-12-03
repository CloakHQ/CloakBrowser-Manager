import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./clipboard";

// jsdom has no execCommand: fire the copy event a browser would, and record what was set.
function stubExecCommand(result: boolean) {
  const copied: string[] = [];
  const execCommand = vi.fn(() => {
    const event = new Event("copy", { cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { setData: (_type: string, value: string) => copied.push(value) },
    });
    document.dispatchEvent(event);
    return result;
  });
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
  return { execCommand, copied };
}

describe("copyText", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });

  afterEach(() => {
    Reflect.deleteProperty(document, "execCommand");
  });

  it("uses the Clipboard API when the page has it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const { execCommand } = stubExecCommand(true);

    await copyText("hello");

    expect(writeText).toHaveBeenCalledWith("hello");
    expect(execCommand).not.toHaveBeenCalled();
  });

  it("falls back to a copy command over plain HTTP", async () => {
    const { execCommand, copied } = stubExecCommand(true);

    await copyText("hello");

    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(copied).toEqual(["hello"]);
  });

  it("rejects when the browser blocks the copy command", async () => {
    stubExecCommand(false);

    await expect(copyText("hello")).rejects.toThrow("blocked");
  });
});
