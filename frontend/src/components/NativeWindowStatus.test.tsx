import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NativeWindowStatus } from "./NativeWindowStatus";


describe("NativeWindowStatus", () => {
  const writeText = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
  });

  it("shows that the profile runs in a native window", () => {
    render(<NativeWindowStatus profileName="Work" cdpUrl={null} />);
    expect(screen.getByText("Opened in a native window")).toBeTruthy();
    expect(screen.getByText(/Work is running directly/)).toBeTruthy();
  });

  it("copies the Manager CDP endpoint", async () => {
    render(
      <NativeWindowStatus
        profileName="Work"
        cdpUrl="/api/profiles/profile-1/cdp"
      />,
    );
    fireEvent.click(screen.getByTitle("Copy CDP endpoint URL"));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.protocol}//${window.location.host}/api/profiles/profile-1/cdp`,
      );
    });
  });

  it("copies the Manager CDP endpoint over plain HTTP", async () => {
    // Outside a secure context (HTTP on a LAN address) navigator.clipboard is undefined.
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });

    render(
      <NativeWindowStatus
        profileName="Work"
        cdpUrl="/api/profiles/profile-1/cdp"
      />,
    );
    fireEvent.click(screen.getByTitle("Copy CDP endpoint URL"));

    await waitFor(() => expect(screen.getByTitle("Copied!")).toBeTruthy());
    expect(execCommand).toHaveBeenCalledWith("copy");
    Reflect.deleteProperty(document, "execCommand");
  });
});
