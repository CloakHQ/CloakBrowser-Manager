import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ClipboardCopy, Ellipsis, Keyboard, Languages, Loader2, Maximize2, Minimize2, SlidersHorizontal, X } from "lucide-react";
import { api, profileState } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { CdpEndpointButton } from "./CdpEndpointButton";
import { ProfileFilesButton, useProfileFiles } from "./ProfileFiles";
import { useI18n } from "../lib/i18n";
import { MobileKeyboard } from "./MobileKeyboard";
import {
  VNC_CLIENT_PRESETS,
  loadVncClientSettings,
  matchVncClientPreset,
  normalizeVncClientSettings,
  saveVncClientSettings,
} from "../lib/vnc";

interface ProfileViewerProps {
  profileId: string;
  cdpUrl: string | null;
  clipboardSync: boolean;
  profileName: string;
  onClipboardSyncChange: (enabled: boolean) => Promise<void>;
  onDisconnect: () => void;
}

// X11 keysym for V key (Ctrl is already held in VNC by the time we intercept)
const XK_v = 0x0076;


// When data-URI CSS cursors are unavailable (touch devices, some webviews)
// noVNC draws the remote cursor on a position:fixed canvas appended to
// document.body. A fullscreen element only paints its own subtree, so that
// cursor disappears in fullscreen. These helpers move the cursor canvas into
// the fullscreen stage while it is active, and put it back before noVNC
// detaches it (detach() removes it from document.body specifically).
const VNC_CURSOR_ATTR = "data-cloak-vnc-cursor";

function restoreVncCursor() {
  document.querySelectorAll(`[${VNC_CURSOR_ATTR}]`).forEach((el) => {
    el.removeAttribute(VNC_CURSOR_ATTR);
    if (el.parentElement !== document.body) document.body.appendChild(el);
  });
}

function adoptVncCursor(target: HTMLElement) {
  for (const el of Array.from(document.body.children)) {
    if (
      el instanceof HTMLCanvasElement &&
      el.style.position === "fixed" &&
      el.style.pointerEvents === "none" &&
      el.style.zIndex === "65535"
    ) {
      el.setAttribute(VNC_CURSOR_ATTR, "1");
      target.appendChild(el);
    }
  }
}

export function ProfileViewer({
  profileId,
  cdpUrl,
  clipboardSync: initialClipboardSync,
  profileName,
  onClipboardSyncChange,
  onDisconnect,
}: ProfileViewerProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  // The canvas plus the drop overlay and transfer feedback; fullscreening the bare canvas
  // would hide every sign that a file is being uploaded.
  const stageRef = useRef<HTMLDivElement>(null);
  const rfbRef = useRef<any>(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [builtInKeyboardOpen, setBuiltInKeyboardOpen] = useState(false);
  const [floatingDockPos, setFloatingDockPos] = useState<{ x: number; y: number } | null>(null);
  const [floatingDockSide, setFloatingDockSide] = useState<"left" | "right">("right");
  const [floatingDockExpanded, setFloatingDockExpanded] = useState(false);
  const floatingDockRef = useRef<HTMLDivElement>(null);
  const dockDrag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const ballDragMoved = useRef(false);
  const [clipboardSync, setClipboardSync] = useState(initialClipboardSync);
  const [dragging, setDragging] = useState(false);
  const [textInputOpen, setTextInputOpen] = useState(false);
  const [qualityPanelOpen, setQualityPanelOpen] = useState(false);
  const [clientSettings, setClientSettings] = useState(() => loadVncClientSettings(profileId));
  const [imeText, setImeText] = useState("");
  const [imeSending, setImeSending] = useState(false);
  const [imeSent, setImeSent] = useState(false);
  const [imeError, setImeError] = useState<string | null>(null);
  const imeComposing = useRef(false);
  const dragDepth = useRef(0);
  const files = useProfileFiles(profileId);

  // A drop onto the canvas is caught HERE, in the Manager's own page — the VNC protocol
  // carries no files. The bytes go up over HTTP and land in this profile's file store.
  const hasFiles = (e: React.DragEvent) => e.dataTransfer?.types?.includes("Files");
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (hasFiles(e)) e.preventDefault();
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = async (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    // Every dropped file, not just the first: silently keeping one and discarding the rest
    // looks identical to success.
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length) await files.uploadFiles(dropped);
  };

  useEffect(() => setClipboardSync(initialClipboardSync), [initialClipboardSync]);

  // Client-side noVNC quality/compression apply live; store them on this device
  // so a user switching between "fast response" and "high quality" keeps it.
  useEffect(() => {
    saveVncClientSettings(clientSettings, profileId);
    const rfb = rfbRef.current;
    if (!rfb) return;
    try {
      rfb.qualityLevel = clientSettings.quality;
      rfb.compressionLevel = clientSettings.compression;
    } catch (err) {
      console.debug("[vnc] apply client quality failed:", err);
    }
  }, [clientSettings, profileId]);

  useEffect(() => {
    let rfb: any = null;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function releaseCanvas(callDisconnect: boolean) {
      restoreVncCursor();
      if (rfb && callDisconnect) {
        try {
          rfb.disconnect();
        } catch (err) {
          console.debug("[vnc] disconnect cleanup failed:", err);
        }
      }
      rfb = null;
      rfbRef.current = null;
      // noVNC appends its canvas to the container and leaves it there after a
      // disconnect; a reconnect must start from an empty container.
      containerRef.current?.replaceChildren();
    }

    async function connect() {
      if (cancelled) return;
      try {
        // Import noVNC dynamically
        const { default: RFB } = await import("@novnc/novnc");

        if (cancelled) return;

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/api/profiles/${profileId}/vnc`;

        rfb = new RFB(containerRef.current!, wsUrl, {
          wsProtocols: ["binary"],
        });
        rfbRef.current = rfb;

        rfb.scaleViewport = true;
        rfb.resizeSession = false;
        rfb.showDotCursor = true;
        // Apply the user's saved live settings (defaults: quality 5, compression 1).
        const initialClientSettings = loadVncClientSettings(profileId);
        rfb.qualityLevel = initialClientSettings.quality;
        rfb.compressionLevel = initialClientSettings.compression;

        rfb.addEventListener("connect", () => {
          if (cancelled) return;
          attempt = 0;
          setConnected(true);
          setReconnecting(false);
        });

        rfb.addEventListener("disconnect", () => {
          if (cancelled) return;
          setConnected(false);
          void connectionLost();
        });

        rfb.addEventListener("securityfailure", (e: any) => {
          setError(`Security failure: ${e.detail.reason}`);
        });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t("Failed to connect"));
        }
      }
    }

    // A dropped socket used to bounce the user straight back to the edit view,
    // even when the browser was still running. Only leave the viewer when the
    // profile really stopped; otherwise reconnect behind an overlay with
    // exponential backoff (1s, 2s, 4s, then every 8s).
    async function connectionLost() {
      releaseCanvas(false);
      if (cancelled) return;
      let running = true;
      try {
        running = profileState(await api.getProfile(profileId)) === "running";
      } catch {
        // Could not ask the server (restarting, network blip): keep trying.
      }
      if (cancelled) return;
      if (!running) {
        onDisconnect();
        return;
      }
      setReconnecting(true);
      const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt, 3));
      attempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void connect();
      }, delay);
    }

    void connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      releaseCanvas(true);
    };
  }, [profileId, onDisconnect]);

  // Host→VNC: intercept Ctrl+V/Cmd+V at keydown (capture phase)
  // Must fire BEFORE noVNC's canvas listener to prevent the race condition
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !clipboardSync || !connected) return;

    const handleKeyDown = async (e: KeyboardEvent) => {
      console.log("[clipboard] keydown:", e.key, "ctrl:", e.ctrlKey, "meta:", e.metaKey, "clipboardSync:", true);

      const isPaste =
        e.key === "v" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if (!isPaste) return;

      console.log("[clipboard] intercepted Ctrl+V");

      // Block noVNC from sending the keystroke before clipboard is updated
      e.stopPropagation();
      e.preventDefault();

      const rfb = rfbRef.current;
      if (!rfb) {
        console.log("[clipboard] no rfb ref, aborting");
        return;
      }

      try {
        const text = await navigator.clipboard.readText();
        console.log("[clipboard] host clipboard text:", text?.substring(0, 50), "len:", text?.length);
        if (text) {
          console.log("[clipboard] calling setClipboard API...");
          await api.setClipboard(profileId, text);
          console.log("[clipboard] setClipboard API success");
        }
      } catch (err) {
        console.warn("[clipboard] error:", err);
        setClipboardSync(false);
        return;
      }

      // Send full Ctrl+V sequence to VNC. We can't rely on Ctrl still being
      // held because the user may have released it during the async API call.
      console.log("[clipboard] sending Ctrl+V to VNC");
      rfb.sendKey(0xffe3, "ControlLeft", true);   // Ctrl press
      rfb.sendKey(XK_v, "KeyV", true);             // V press
      rfb.sendKey(XK_v, "KeyV", false);            // V release
      rfb.sendKey(0xffe3, "ControlLeft", false);   // Ctrl release
    };

    // capture: true ensures we fire before noVNC's canvas listener
    container.addEventListener("keydown", handleKeyDown, true);
    return () => container.removeEventListener("keydown", handleKeyDown, true);
  }, [profileId, clipboardSync, connected]);

  // VNC→Host: listen for noVNC "clipboard" event (fired when proxy converts
  // KasmVNC BinaryClipboard type 180 → standard ServerCutText type 3)
  useEffect(() => {
    const rfb = rfbRef.current;
    console.log("[clipboard] VNC→Host effect: rfb=", !!rfb, "sync=", clipboardSync, "connected=", connected);
    if (!rfb || !clipboardSync || !connected) return;

    const handleClipboard = (e: any) => {
      const text = e.detail?.text;
      console.log("[clipboard] VNC→Host event fired, text:", text?.substring(0, 50), "len:", text?.length);
      if (text) {
        copyText(text).then(() => {
          console.log("[clipboard] writeText success");
        }).catch((err) => {
          console.warn("[clipboard] writeText failed:", err);
        });
      }
    };

    console.log("[clipboard] registering clipboard event listener on rfb");
    rfb.addEventListener("clipboard", handleClipboard);
    return () => {
      console.log("[clipboard] removing clipboard event listener");
      rfb.removeEventListener("clipboard", handleClipboard);
    };
  }, [clipboardSync, connected]);

  // VNC→Host polling: Chrome doesn't write to X11 clipboard under KasmVNC,
  // so type 180 events won't fire for Chrome copies. Poll via Playwright CDP.
  useEffect(() => {
    if (!clipboardSync || !connected) return;

    let cancelled = false;
    let lastText = "";

    const poll = async () => {
      if (cancelled) return;
      try {
        const { text } = await api.getClipboard(profileId);
        if (text && text !== lastText) {
          lastText = text;
          console.log("[clipboard] poll: new VNC clipboard:", text.substring(0, 50), "len:", text.length);
          await copyText(text).catch((err) =>
            console.warn("[clipboard] poll writeText failed:", err)
          );
        }
      } catch (err) {
        console.warn("[clipboard] poll error, stopping:", err);
        cancelled = true;
        return;
      }
      if (!cancelled) {
        setTimeout(poll, 2000);
      }
    };

    // Start polling after a short delay
    const timer = setTimeout(poll, 2000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [profileId, clipboardSync, connected]);

  const toggleClipboardSync = async () => {
    const previous = clipboardSync;
    const next = !previous;
    setClipboardSync(next);
    try {
      await onClipboardSyncChange(next);
    } catch (err) {
      console.warn("[clipboard] failed to persist preference:", err);
      setClipboardSync(previous);
    }
  };

  const submitImeText = async () => {
    const text = imeText;
    if (!text || imeSending) return;
    setImeSending(true);
    setImeError(null);
    try {
      await api.insertText(profileId, text);
      setImeText("");
      setImeSent(true);
      window.setTimeout(() => setImeSent(false), 1500);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setImeError(
        message.includes("No focused input field")
          ? t("Click the text field in the browser view first, then send again.")
          : message || t("Could not insert text"),
      );
    } finally {
      setImeSending(false);
    }
  };

  // The ball is the only anchor: it always stays in place while the control
  // panel opens beside it, on the side facing the screen centre. After a drag
  // the ball snaps to the nearest left/right edge.
  const EDGE = 8;
  const clampBall = (x: number, y: number) => {
    const stage = stageRef.current;
    if (!stage) return { x, y };
    const stageRect = stage.getBoundingClientRect();
    const maxX = Math.max(EDGE, stageRect.width - 36 - EDGE);
    const maxY = Math.max(EDGE, stageRect.height - 48 - EDGE);
    return { x: Math.min(Math.max(EDGE, x), maxX), y: Math.min(Math.max(EDGE, y), maxY) };
  };

  const edgeX = (side: "left" | "right") => {
    const stage = stageRef.current;
    const width = stage ? stage.getBoundingClientRect().width : 0;
    return side === "left" ? EDGE : Math.max(EDGE, width - 36 - EDGE);
  };

  const snapBallToEdge = (x: number): { x: number; side: "left" | "right" } => {
    const stage = stageRef.current;
    const width = stage ? stage.getBoundingClientRect().width : 0;
    const side: "left" | "right" = x + 18 < width / 2 ? "left" : "right";
    return { x: edgeX(side), side };
  };

  const startDockDrag = (e: React.PointerEvent<HTMLElement>) => {
    const anchor = floatingDockRef.current;
    const stage = stageRef.current;
    if (!anchor || !stage) return;
    e.preventDefault();
    ballDragMoved.current = false;
    const stageRect = stage.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const originX = floatingDockPos?.x ?? anchorRect.left - stageRect.left;
    const originY = floatingDockPos?.y ?? anchorRect.top - stageRect.top;
    if (!floatingDockPos) setFloatingDockPos({ x: originX, y: originY });
    dockDrag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX,
      originY,
      moved: false,
    };
    const target = e.currentTarget as HTMLElement;
    if (typeof target.setPointerCapture === "function") {
      try {
        target.setPointerCapture(e.pointerId);
      } catch (err) {
        console.debug("[fullscreen] pointer capture unavailable:", err);
      }
    }
  };

  const moveDockDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dockDrag.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      ballDragMoved.current = true;
    }
    if (drag.moved) setFloatingDockPos(clampBall(drag.originX + dx, drag.originY + dy));
  };

  const endDockDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dockDrag.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dockDrag.current = null;
    const target = e.currentTarget as HTMLElement;
    if (typeof target.releasePointerCapture === "function") {
      try {
        target.releasePointerCapture(e.pointerId);
      } catch (err) {
        console.debug("[fullscreen] pointer release unavailable:", err);
      }
    }
    if (drag.moved) {
      const final = clampBall(drag.originX + (e.clientX - drag.startX), drag.originY + (e.clientY - drag.startY));
      const snapped = snapBallToEdge(final.x);
      setFloatingDockPos({ x: snapped.x, y: final.y });
      setFloatingDockSide(snapped.side);
      ballDragMoved.current = true;
    } else {
      // A tap on the ball toggles the panel in place. The synthetic click
      // that follows is ignored via ballDragMoved so it does not toggle twice.
      ballDragMoved.current = true;
      setFloatingDockExpanded((v) => !v);
    }
  };

  // Entering/leaving fullscreen always starts with the ball collapsed.
  useEffect(() => {
    setFloatingDockExpanded(false);
  }, [fullscreen, pseudoFullscreen]);

  // Keep the ball glued to its chosen left/right edge whenever the stage is
  // resized (orientation change, window resize, mobile keyboard, etc.).
  // Use the stored side instead of re-deriving it from the old x: after
  // widening the screen an old right-edge x would look like it is left of
  // centre and wrongly snap to the left edge / stay mid-screen.
  useEffect(() => {
    const reflow = () => {
      setFloatingDockPos((prev) => {
        if (!prev) return prev;
        const clamped = clampBall(prev.x, prev.y);
        return { x: edgeX(floatingDockSide), y: clamped.y };
      });
    };
    reflow();
    window.addEventListener("resize", reflow);
    window.addEventListener("orientationchange", reflow);
    const stage = stageRef.current;
    let observer: ResizeObserver | undefined;
    if (stage && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(reflow);
      observer.observe(stage);
    }
    return () => {
      window.removeEventListener("resize", reflow);
      window.removeEventListener("orientationchange", reflow);
      observer?.disconnect();
    };
  }, [fullscreen, pseudoFullscreen, floatingDockExpanded, floatingDockSide]);

  const toggleFullscreen = () => {
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      if (typeof stageRef.current.requestFullscreen === "function") {
        stageRef.current
          .requestFullscreen()
          .catch(() => {
            setFullscreen(false);
            setPseudoFullscreen(true);
          });
        setFullscreen(true);
      } else {
        // iOS Safari has no element fullscreen: fill the viewport with CSS.
        setPseudoFullscreen(true);
      }
    } else {
      document.exitFullscreen();
      setFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      const fsEl = document.fullscreenElement as HTMLElement | null;
      setFullscreen(!!fsEl);
      if (fsEl && fsEl === stageRef.current) adoptVncCursor(fsEl);
      else restoreVncCursor();
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      restoreVncCursor();
    };
  }, []);

  // The docked keyboard changes the stage height without a window resize;
  // noVNC only re-fits its viewport when it hears one, so nudge it.
  useEffect(() => {
    const notify = () => window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    notify();
    window.addEventListener("orientationchange", notify);
    return () => window.removeEventListener("orientationchange", notify);
  }, [builtInKeyboardOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, []);

  if (error) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <p className="text-err text-sm mb-2">{t("Connection failed")}</p>
          <p className="text-ink-muted text-xs">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-surface-1 border-b border-border">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${connected ? "bg-ok" : reconnecting ? "bg-warn animate-pulse" : "bg-warn animate-pulse"}`} />
          <span className="text-xs text-ink-dim">
            {t(connected ? "Connected" : reconnecting ? "Reconnecting..." : "Connecting...")}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <CdpEndpointButton cdpUrl={cdpUrl} />
          <ProfileFilesButton
            profileId={profileId}
            profileName={profileName}
            files={files.files}
            uploading={files.uploading}
            error={files.error}
            onUpload={files.uploadFiles}
            onRemove={files.remove}
            onRefresh={files.refresh}
            onClearError={files.clearError}
          />
          <button
            data-testid="toggle-builtin-keyboard"
            onClick={() => setBuiltInKeyboardOpen((v) => !v)}
            className={`p-1 ${builtInKeyboardOpen ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
            title={t("Built-in keyboard")}
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => { setTextInputOpen((v) => !v); setImeError(null); }}
            className={`p-1 ${textInputOpen ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
            title={t("Open text input")}
          >
            <Languages className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={toggleClipboardSync}
            className={`p-1 ${clipboardSync ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
            title={t(clipboardSync ? "Disable clipboard sync" : "Enable clipboard sync")}
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
          </button>
          <button
            data-testid="toggle-stream-quality"
            onClick={() => setQualityPanelOpen((v) => !v)}
            className={`p-1 ${qualityPanelOpen ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
            title={t("Stream quality")}
            aria-label={t("Stream quality")}
            aria-pressed={qualityPanelOpen}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={toggleFullscreen}
            className="text-ink-muted hover:text-ink-2 p-2 sm:p-1"
            title={t(fullscreen || pseudoFullscreen ? "Exit fullscreen" : "Fullscreen")}
          >
            {fullscreen || pseudoFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>


      {/* VNC canvas container, doubling as a drop target for file uploads */}
      <div
        ref={stageRef}
        className={`${pseudoFullscreen ? "fixed inset-0 z-50" : "relative flex-1"} bg-[var(--canvas)]`}
        style={{ minHeight: 0 }}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <div ref={containerRef} className="vnc-touch absolute inset-0 bg-[var(--canvas)] overflow-hidden" />
        {qualityPanelOpen && (
          <div
            data-testid="stream-quality-panel"
            className={`absolute ${fullscreen || pseudoFullscreen ? "top-14" : "top-3"} right-2 z-40 w-72 max-w-[calc(100%-1rem)] rounded-md border border-border bg-surface-2/95 p-3 shadow-none`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-2">{t("Stream quality")}</span>
              <button
                type="button"
                onClick={() => setQualityPanelOpen(false)}
                className="p-0.5 text-ink-muted hover:text-ink-2"
                title={t("Close")}
                aria-label={t("Close")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mb-2 text-[11px] leading-snug text-ink-muted">
              {t("Applies immediately to this viewer and is remembered on this device.")}
            </p>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {VNC_CLIENT_PRESETS.map((preset) => {
                const active = matchVncClientPreset(clientSettings) === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    data-testid={`vnc-client-preset-${preset.key}`}
                    aria-pressed={active}
                    className={`rounded border px-2 py-1 text-[11px] ${
                      active
                        ? "border-accent text-accent"
                        : "border-border text-ink-muted hover:text-ink-2"
                    }`}
                    onClick={() => setClientSettings({ ...preset.settings })}
                  >
                    {t(preset.label)}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2">
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="vnc-client-quality">{t("Picture quality")}</label>
                  <span className="text-[11px] tabular-nums text-ink-dim">{clientSettings.quality}</span>
                </div>
                <input
                  id="vnc-client-quality"
                  data-testid="vnc-client-quality"
                  type="range"
                  min={0}
                  max={9}
                  step={1}
                  value={clientSettings.quality}
                  onChange={(e) =>
                    setClientSettings((prev) =>
                      normalizeVncClientSettings({ ...prev, quality: Number(e.target.value) }),
                    )
                  }
                  className="w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="vnc-client-compression">{t("Compression effort")}</label>
                  <span className="text-[11px] tabular-nums text-ink-dim">{clientSettings.compression}</span>
                </div>
                <input
                  id="vnc-client-compression"
                  data-testid="vnc-client-compression"
                  type="range"
                  min={0}
                  max={9}
                  step={1}
                  value={clientSettings.compression}
                  onChange={(e) =>
                    setClientSettings((prev) =>
                      normalizeVncClientSettings({ ...prev, compression: Number(e.target.value) }),
                    )
                  }
                  className="w-full"
                />
                <p className="mt-1 text-[11px] leading-snug text-ink-muted">
                  {t("Lower compression is faster but uses more bandwidth.")}
                </p>
              </div>
            </div>
            <p className="mt-2 border-t border-border pt-2 text-[11px] leading-snug text-ink-muted">
              {t("Server frame rate and dynamic quality can be changed in profile settings; restart the browser to apply.")}
            </p>
          </div>
        )}
        {textInputOpen && (
          <div
            data-testid="ime-input-panel"
            className={`absolute left-1/2 ${fullscreen || pseudoFullscreen ? "top-14" : "top-3"} z-30 flex w-[min(32rem,calc(100%-1.5rem))] -translate-x-1/2 flex-col gap-1.5 rounded-md border border-border bg-surface-2/95 p-2.5 shadow-none`}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1.5">
              <input
                data-testid="ime-input"
                className="input flex-1 text-sm"
                value={imeText}
                onChange={(e) => { setImeText(e.target.value); setImeError(null); }}
                onCompositionStart={() => { imeComposing.current = true; }}
                onCompositionEnd={() => { imeComposing.current = false; }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && !imeComposing.current) {
                    e.preventDefault();
                    void submitImeText();
                  }
                }}
                placeholder={t("Text input")}
                autoFocus
              />
              <button
                data-testid="ime-send"
                className="btn-primary shrink-0 px-3 py-1.5 text-xs"
                disabled={!imeText || imeSending}
                onClick={() => void submitImeText()}
              >
                {imeSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("Send to page")}
              </button>
              <button
                className="text-ink-muted hover:text-ink-2 p-1"
                title={t("Close")}
                onClick={() => { setTextInputOpen(false); setImeText(""); setImeError(null); }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[11px] leading-snug text-ink-muted">
              {imeSent ? t("Text inserted") : imeError ?? t("Type here with your input method, then press Enter or Send — the text goes into the focused field in the remote page.")}
            </p>
          </div>
        )}
        {reconnecting && (
          <div
            role="status"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[var(--overlay)] text-center"
          >
            <Loader2 className="h-5 w-5 animate-spin text-accent" />
            <p className="text-sm text-ink">{t("Connection lost — reconnecting...")}</p>
            <p className="text-xs text-ink-muted">
              {t("The browser is still running. The view resumes on its own.")}
            </p>
          </div>
        )}
        {/* Transfer feedback lives here, not in the panel: a drop must not look like it
            reached the web page just because the panel happens to be closed. */}
        {files.transfers.length > 0 && (
          <div className="absolute bottom-3 left-3 z-20 w-80 space-y-1.5">
            {files.transfers.map((transfer) => (
              <div
                key={transfer.id}
                role={transfer.state === "failed" ? "alert" : "status"}
                className="flex items-start gap-2 rounded-md border border-border bg-surface-2/95 px-3 py-2 shadow-none"
              >
                {transfer.state === "uploading" ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                ) : transfer.state === "done" ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-err" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink" title={transfer.name}>
                    {transfer.name}
                  </div>
                  <div className="text-xs text-ink-dim">
                    {transfer.state === "uploading"
                      ? t("Uploading to this profile...")
                      : transfer.state === "done"
                        ? t("In profile files — pick it from Uploads — {name} in the page's file dialog", { name: profileName })
                        : transfer.error}
                  </div>
                  {transfer.state === "failed" && (
                    <button
                      type="button"
                      onClick={() => void files.retryTransfer(transfer.id)}
                      className="mt-1 text-xs text-accent hover:underline"
                    >
                      {t("Retry")}
                    </button>
                  )}
                </div>
                {transfer.state !== "uploading" && (
                  <button
                    type="button"
                    onClick={() => files.dismissTransfer(transfer.id)}
                    className="p-0.5 text-ink-muted hover:text-ink-2"
                    aria-label={`${t("Dismiss")} ${transfer.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 m-2 flex items-center justify-center rounded-md border-2 border-dashed border-accent bg-[var(--overlay)]">
            <div className="text-center">
              <p className="text-sm font-medium text-ink">{t("Drop to upload to this profile")}</p>
              <p className="mt-1 text-xs text-ink-dim">
                {t("Then pick it from Uploads — {name} in the page's file dialog", { name: profileName })}
              </p>
            </div>
          </div>
        )}

        {/* Fullscreen needs its own controls: the toolbar above is outside the
            fullscreen element and disappears. This floating pill lives inside
            the stage so it stays reachable in real fullscreen and iOS pseudo
            fullscreen alike. */}
        {(fullscreen || pseudoFullscreen) && (
          <div
            ref={floatingDockRef}
            data-testid="fullscreen-floating-bar"
            data-side={floatingDockSide}
            style={floatingDockPos ? { left: floatingDockPos.x, top: floatingDockPos.y } : { top: 8 }}
            className={`absolute z-40 ${floatingDockPos ? "" : floatingDockSide === "left" ? "left-2" : "right-2"}`}
          >
            {floatingDockExpanded && (
              <div
                data-testid="floating-panel"
                className={`absolute top-0 flex items-center gap-1 rounded-full border border-border bg-surface-2/90 p-1 shadow-none ${
                  floatingDockSide === "left" ? "left-[calc(100%+4px)]" : "right-[calc(100%+4px)]"
                }`}
              >
                <button
                  type="button"
                  data-testid="floating-keyboard-toggle"
                  className={`rounded-full p-1.5 ${builtInKeyboardOpen ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
                  title={t("Built-in keyboard")}
                  aria-label={t("Built-in keyboard")}
                  aria-pressed={builtInKeyboardOpen}
                  onClick={() => setBuiltInKeyboardOpen((v) => !v)}
                >
                  <Keyboard className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-testid="floating-ime-toggle"
                  className={`rounded-full p-1.5 ${textInputOpen ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
                  title={t("Open text input")}
                  aria-label={t("Open text input")}
                  aria-pressed={textInputOpen}
                  onClick={() => {
                    setTextInputOpen((v) => !v);
                    setImeError(null);
                  }}
                >
                  <Languages className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-testid="floating-quality-toggle"
                  className={`rounded-full p-1.5 ${qualityPanelOpen ? "text-accent" : "text-ink-muted hover:text-ink-2"}`}
                  title={t("Stream quality")}
                  aria-label={t("Stream quality")}
                  aria-pressed={qualityPanelOpen}
                  onClick={() => setQualityPanelOpen((v) => !v)}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-testid="floating-exit-fullscreen"
                  className="rounded-full p-1.5 text-ink-muted hover:text-ink-2"
                  title={t("Exit fullscreen")}
                  aria-label={t("Exit fullscreen")}
                  onClick={toggleFullscreen}
                >
                  <Minimize2 className="h-4 w-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              data-testid="floating-bar-ball"
              className="relative z-10 flex h-9 w-9 cursor-grab touch-none select-none items-center justify-center rounded-full border border-border bg-surface-2/90 text-ink-muted hover:text-ink-2 active:cursor-grabbing"
              title={t(floatingDockExpanded ? "Collapse controls" : "Show controls")}
              aria-label={t(floatingDockExpanded ? "Collapse controls" : "Show controls")}
              aria-expanded={floatingDockExpanded}
              onPointerDown={startDockDrag}
              onPointerMove={moveDockDrag}
              onPointerUp={endDockDrag}
              onPointerCancel={endDockDrag}
              onClick={() => {
                // Pointer taps/drags already handled in endDockDrag; ignore the
                // click that follows them. Keyboard / programmatic clicks toggle.
                if (ballDragMoved.current) {
                  ballDragMoved.current = false;
                  return;
                }
                setFloatingDockExpanded((v) => !v);
              }}
            >
              {floatingDockExpanded ? <X className="h-4 w-4" /> : <Ellipsis className="h-4 w-4" />}
            </button>
          </div>
        )}

        {/* Keyboard floats over the bottom of the VNC stage instead of sitting
            outside it, so it remains visible inside the fullscreen element. */}
        {builtInKeyboardOpen && (
          <div className="absolute inset-x-0 bottom-0 z-40" data-testid="mobile-keyboard-overlay">
            <MobileKeyboard
              sendKey={(keysym, code, down) => {
                try {
                  rfbRef.current?.sendKey(keysym, code, down);
                } catch (err) {
                  console.debug("[vnc] sendKey failed:", err);
                }
              }}
              onSwitchToIme={() => {
                setBuiltInKeyboardOpen(false);
                setTextInputOpen(true);
                setImeError(null);
              }}
              onClose={() => setBuiltInKeyboardOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
