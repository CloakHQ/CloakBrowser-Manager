import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileViewer } from "./ProfileViewer";
import { api } from "../lib/api";
import { VNC_CLIENT_SETTINGS_KEY } from "../lib/vnc";

const { created, disconnect, showDotCursor, sendKey } = vi.hoisted(() => ({
  created: vi.fn(),
  disconnect: vi.fn(),
  showDotCursor: vi.fn(),
  sendKey: vi.fn(),
}));

vi.mock("@novnc/novnc", () => ({
  default: class extends EventTarget {
    scaleViewport = false;
    resizeSession = true;
    disconnect = disconnect;
    sendKey = sendKey;

    constructor(target: HTMLElement, url: string, options: object) {
      super();
      created(this, target, url, options);
    }

    set showDotCursor(value: boolean) {
      showDotCursor(value);
    }
  },
}));

vi.mock("./ProfileFiles", () => ({
  ProfileFilesButton: () => null,
  useProfileFiles: () => ({
    files: [],
    transfers: [],
    uploading: false,
    error: null,
  }),
}));

function renderViewer(clipboardSync = false, onDisconnect = vi.fn()) {
  const view = render(
    <ProfileViewer
      profileId="profile-1"
      profileName="Work"
      cdpUrl={null}
      clipboardSync={clipboardSync}
      onClipboardSyncChange={vi.fn().mockResolvedValue(undefined)}
      onDisconnect={onDisconnect}
    />,
  );
  return { ...view, onDisconnect };
}

describe("ProfileViewer noVNC integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });
  afterEach(cleanup);

  it("test_connects_using_the_public_novnc_export", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    const [rfb, target, url, options] = created.mock.calls[0];
    expect(target).toBeInstanceOf(HTMLElement);
    expect(url).toBe(`ws://${window.location.host}/api/profiles/profile-1/vnc`);
    expect(options).toEqual({ wsProtocols: ["binary"] });
    expect(rfb.scaleViewport).toBe(true);
    expect(rfb.resizeSession).toBe(false);
    expect(rfb.qualityLevel).toBe(5);
    expect(rfb.compressionLevel).toBe(1);
    expect(showDotCursor).toHaveBeenCalledWith(true);
  });

  it("applies stream quality presets live and remembers them", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    const rfb = created.mock.calls[0][0];

    fireEvent.click(screen.getByTestId("toggle-stream-quality"));
    fireEvent.click(screen.getByTestId("vnc-client-preset-quality"));

    expect(rfb.qualityLevel).toBe(8);
    expect(rfb.compressionLevel).toBe(3);
    expect(JSON.parse(window.localStorage.getItem(`${VNC_CLIENT_SETTINGS_KEY}.profile-1`) || "{}")).toEqual({
      quality: 8,
      compression: 3,
    });

    fireEvent.click(screen.getByTestId("vnc-client-preset-responsive"));
    expect(rfb.qualityLevel).toBe(3);
    expect(rfb.compressionLevel).toBe(0);
  });

  it("restores saved client quality when the viewer is opened again", async () => {
    window.localStorage.setItem(
      `${VNC_CLIENT_SETTINGS_KEY}.profile-1`,
      JSON.stringify({ quality: 8, compression: 3 }),
    );
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    const rfb = created.mock.calls[0][0];
    expect(rfb.qualityLevel).toBe(8);
    expect(rfb.compressionLevel).toBe(3);
  });

  it("test_displays_the_connection_event", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    act(() => created.mock.calls[0][0].dispatchEvent(new Event("connect")));
    expect(screen.getByText("Connected")).toBeTruthy();
  });

  it("test_disconnects_on_unmount", async () => {
    const view = renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    view.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("test_copies_browser_clipboard_to_host_over_plain_http", async () => {
    // Outside a secure context (HTTP on a LAN address) navigator.clipboard is undefined.
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });

    renderViewer(true);
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    const rfb = created.mock.calls[0][0];
    act(() => rfb.dispatchEvent(new Event("connect")));
    act(() => rfb.dispatchEvent(new CustomEvent("clipboard", { detail: { text: "copied in VNC" } })));

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith("copy"));
    Reflect.deleteProperty(document, "execCommand");
  });

  it("test_reconnects_instead_of_leaving_when_browser_still_running", async () => {
    vi.useFakeTimers();
    const getProfile = vi
      .spyOn(api, "getProfile")
      .mockResolvedValue({ id: "profile-1", status: "running", state: "running" } as any);
    try {
      const { onDisconnect } = renderViewer();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(created).toHaveBeenCalledOnce();

      const firstRfb = created.mock.calls[0][0];
      act(() => firstRfb.dispatchEvent(new Event("disconnect")));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      expect(getProfile).toHaveBeenCalledWith("profile-1");
      expect(onDisconnect).not.toHaveBeenCalled();
      expect(screen.getByRole("status").textContent).toContain("reconnecting");

      // First retry fires after ~1s and creates a fresh noVNC connection.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
      });
      expect(created).toHaveBeenCalledTimes(2);
      expect(created.mock.calls[1][2]).toBe(`ws://${window.location.host}/api/profiles/profile-1/vnc`);

      const secondRfb = created.mock.calls[1][0];
      act(() => secondRfb.dispatchEvent(new Event("connect")));
      expect(screen.getByText("Connected")).toBeTruthy();
      expect(screen.queryByRole("status")).toBeNull();
      expect(onDisconnect).not.toHaveBeenCalled();
    } finally {
      getProfile.mockRestore();
      vi.useRealTimers();
    }
  });

  it("test_leaves_viewer_when_profile_really_stopped", async () => {
    const getProfile = vi
      .spyOn(api, "getProfile")
      .mockResolvedValue({ id: "profile-1", status: "stopped", state: "stopped" } as any);
    try {
      const { onDisconnect } = renderViewer();
      await waitFor(() => expect(created).toHaveBeenCalledOnce());
      act(() => created.mock.calls[0][0].dispatchEvent(new Event("disconnect")));
      await waitFor(() => expect(onDisconnect).toHaveBeenCalledOnce());
      expect(created).toHaveBeenCalledOnce();
      expect(screen.queryByRole("status")).toBeNull();
    } finally {
      getProfile.mockRestore();
    }
  });
  it("test_fullscreen_keeps_the_novnc_fallback_cursor_visible", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    // noVNC's fallback cursor: a fixed, click-through canvas appended to <body>.
    const cursor = document.createElement("canvas");
    cursor.style.position = "fixed";
    cursor.style.pointerEvents = "none";
    cursor.style.zIndex = "65535";
    document.body.appendChild(cursor);

    const container = document.querySelector('div[class*="overflow-hidden"][class*="bg-[var(--canvas)]"]') as HTMLElement;
    expect(container).toBeTruthy();
    const stage = container.parentElement as HTMLElement;

    let fsEl: HTMLElement | null = stage;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fsEl,
    });

    // Enter fullscreen: only descendants of the fullscreen element are painted,
    // so the cursor canvas must be adopted into the stage.
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(cursor.parentElement).toBe(stage);

    // Leave fullscreen: back under <body> so noVNC can detach it normally.
    fsEl = null;
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(cursor.parentElement).toBe(document.body);

    cursor.remove();
    Reflect.deleteProperty(document, "fullscreenElement");
  });
  it("sends IME text to the focused remote field over the insert-text API", async () => {
    const spy = vi.spyOn(api, "insertText").mockResolvedValue({ ok: true });
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    fireEvent.click(screen.getByTitle("Open text input"));
    const input = screen.getByTestId("ime-input");
    fireEvent.change(input, { target: { value: "你好，世界" } });
    fireEvent.click(screen.getByTestId("ime-send"));

    await waitFor(() => expect(spy).toHaveBeenCalledWith("profile-1", "你好，世界"));
    expect((input as HTMLInputElement).value).toBe("");
    spy.mockRestore();
  });

  it("Enter submits the IME text but composition Enter does not", async () => {
    const spy = vi.spyOn(api, "insertText").mockResolvedValue({ ok: true });
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    fireEvent.click(screen.getByTitle("Open text input"));
    const input = screen.getByTestId("ime-input");
    fireEvent.change(input, { target: { value: "中文" } });

    // Enter while the IME is composing confirms the candidate, not a submit.
    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(spy).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(spy).toHaveBeenCalledWith("profile-1", "中文"));
    spy.mockRestore();
  });
  it("built-in mobile keyboard opens from the toolbar and sends special keys with a sticky modifier", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    const rfb = created.mock.calls[0][0];

    expect(screen.queryByTestId("mobile-keyboard")).toBeNull();
    fireEvent.click(screen.getByTestId("toggle-builtin-keyboard"));
    expect(screen.getByTestId("mobile-keyboard")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "ESC" }));
    expect(rfb.sendKey).toHaveBeenCalledWith(0xff1b, "Escape", true);
    expect(rfb.sendKey).toHaveBeenCalledWith(0xff1b, "Escape", false);

    rfb.sendKey.mockClear();
    fireEvent.click(screen.getAllByRole("button", { name: "CTRL" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "RIGHT" }));
    expect(rfb.sendKey).toHaveBeenNthCalledWith(1, 0xffe3, "ControlLeft", true);
    expect(rfb.sendKey).toHaveBeenNthCalledWith(4, 0xffe3, "ControlLeft", false);
    expect(screen.getAllByRole("button", { name: "CTRL" })[0].getAttribute("aria-pressed")).toBe("false");
  });

  it("fullscreen shows one edge-snapped ball that toggles the floating panel in place", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());

    expect(screen.queryByTestId("fullscreen-floating-bar")).toBeNull();
    // jsdom has no requestFullscreen: this exercises the CSS pseudo-fullscreen path.
    fireEvent.click(screen.getByTitle("Fullscreen"));
    const bar = screen.getByTestId("fullscreen-floating-bar");
    const stage = bar.parentElement as HTMLElement;
    expect(stage.className).toContain("fixed inset-0");
    expect(bar.getAttribute("data-side")).toBe("right");

    // Collapsed by default: only the ball is shown.
    const ball = screen.getByTestId("floating-bar-ball");
    expect(screen.queryByTestId("floating-panel")).toBeNull();
    expect(ball.getAttribute("aria-expanded")).toBe("false");

    // Tap the ball: the panel opens beside it, on the screen-centre side (left of a right-edge ball).
    fireEvent.click(ball);
    const panel = screen.getByTestId("floating-panel");
    expect(stage.contains(panel)).toBe(true);
    expect(panel.className).toContain("right-[calc(100%+4px)]");
    expect(ball.getAttribute("aria-expanded")).toBe("true");
    // The same ball stays mounted at the same place.
    expect(screen.getByTestId("floating-bar-ball")).toBe(ball);

    fireEvent.click(screen.getByTestId("floating-keyboard-toggle"));
    const keyboard = screen.getByTestId("mobile-keyboard");
    expect(stage.contains(keyboard)).toBe(true);
    expect(stage.contains(screen.getByTestId("mobile-keyboard-overlay"))).toBe(true);

    fireEvent.click(screen.getByTestId("floating-ime-toggle"));
    const imePanel = screen.getByTestId("ime-input-panel");
    expect(stage.contains(imePanel)).toBe(true);
    // Panel drops below the floating controls so the two do not overlap.
    expect(imePanel.className).toContain("top-14");

    // Tap the same ball again to collapse the panel; the ball stays put.
    fireEvent.pointerDown(ball, { pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(ball, { pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.click(ball);
    expect(screen.queryByTestId("floating-panel")).toBeNull();
    expect(screen.getByTestId("floating-bar-ball")).toBe(ball);

    // Expand again, then leave fullscreen.
    fireEvent.click(ball);
    fireEvent.click(screen.getByTestId("floating-exit-fullscreen"));
    expect(screen.queryByTestId("fullscreen-floating-bar")).toBeNull();
    expect(stage.className).not.toContain("fixed inset-0");
  });

  it("drag-snaps the ball to the left edge and opens the panel to its right", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByTitle("Fullscreen"));
    const bar = screen.getByTestId("fullscreen-floating-bar");
    const stage = bar.parentElement as HTMLElement;
    stage.getBoundingClientRect = () => ({
      left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}),
    }) as DOMRect;

    const ball = screen.getByTestId("floating-bar-ball");
    fireEvent.pointerDown(ball, { pointerId: 1, clientX: 700, clientY: 100 });
    fireEvent.pointerMove(ball, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(ball, { pointerId: 1, clientX: 100, clientY: 100 });
    // The click fired after a drag is ignored (does not toggle).
    fireEvent.click(ball);
    expect(bar.getAttribute("data-side")).toBe("left");
    expect(screen.queryByTestId("floating-panel")).toBeNull();

    fireEvent.click(ball);
    const panel = screen.getByTestId("floating-panel");
    expect(panel.className).toContain("left-[calc(100%+4px)]");
  });

  it("keeps a right-edge ball glued to the right on resize and re-enters fullscreen collapsed", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByTitle("Fullscreen"));
    const bar = screen.getByTestId("fullscreen-floating-bar");
    const stage = bar.parentElement as HTMLElement;
    let width = 800;
    stage.getBoundingClientRect = () => ({
      left: 0, top: 0, right: width, bottom: 600, width, height: 600, x: 0, y: 0, toJSON: () => ({}),
    }) as DOMRect;

    const ball = screen.getByTestId("floating-bar-ball");
    fireEvent.pointerDown(ball, { pointerId: 3, clientX: 10, clientY: 100 });
    fireEvent.pointerMove(ball, { pointerId: 3, clientX: 700, clientY: 100 });
    fireEvent.pointerUp(ball, { pointerId: 3, clientX: 700, clientY: 100 });
    fireEvent.click(ball); // click after drag is ignored
    expect(bar.getAttribute("data-side")).toBe("right");
    expect(bar.style.left).toBe("756px");

    // Screen gets wider (e.g. device rotate / window enlarge): stay glued to the right edge.
    width = 1200;
    fireEvent(window, new Event("resize"));
    expect(bar.style.left).toBe("1156px");

    // Screen shrinks again: still on the right edge.
    width = 400;
    fireEvent(window, new Event("resize"));
    expect(bar.style.left).toBe("356px");

    // Expanded panel must not persist into the next fullscreen session.
    fireEvent.click(ball);
    expect(screen.getByTestId("floating-panel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("floating-exit-fullscreen"));
    expect(screen.queryByTestId("fullscreen-floating-bar")).toBeNull();
    fireEvent.click(screen.getByTitle("Fullscreen"));
    expect(screen.queryByTestId("floating-panel")).toBeNull();
    expect(screen.getByTestId("floating-bar-ball").getAttribute("aria-expanded")).toBe("false");
  });

  it("shows a clear hint when the remote page has no focused input field", async () => {
    renderViewer();
    await waitFor(() => expect(created).toHaveBeenCalledOnce());
    const errSpy = vi.spyOn(api, "insertText").mockRejectedValue(
      new Error("No focused input field in the remote page — click the field in the browser view first."),
    );
    fireEvent.click(screen.getByTitle("Open text input"));
    fireEvent.change(screen.getByTestId("ime-input"), { target: { value: "你好" } });
    fireEvent.click(screen.getByTestId("ime-send"));
    await waitFor(() =>
      expect(screen.getByText("Click the text field in the browser view first, then send again.")).toBeTruthy(),
    );
    errSpy.mockRestore();
  });
});
