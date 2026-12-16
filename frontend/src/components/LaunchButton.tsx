import { Play, Square, Loader2 } from "lucide-react";
import { useState } from "react";

import type { ProfileLifecycleState } from "../lib/api";
import { useI18n } from "../lib/i18n";

interface LaunchButtonProps {
  /** Lifecycle state from the server. Deriving the button from it (instead of a
   *  local loading flag alone) means a page reload mid-launch still shows
   *  "Starting…" rather than offering Launch again. */
  state: ProfileLifecycleState | "running" | "stopped";
  onLaunch: () => Promise<void>;
  onStop: () => Promise<void>;
}

export function LaunchButton({ state, onLaunch, onStop }: LaunchButtonProps) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);

  // "stopping" still owns the browser, so the action to offer is Stop's
  // inverse — but it is not clickable until the close finishes.
  const busy = loading || state === "starting" || state === "stopping";
  const isUp = state === "running";

  const handleClick = async () => {
    setLoading(true);
    try {
      if (isUp) {
        await onStop();
      } else {
        await onLaunch();
      }
    } catch (err) {
      // Launch/license errors are surfaced by the top LaunchErrorBanner (set in
      // App.handleLaunch); nothing to render here.
      console.error("Action failed:", err);
    } finally {
      setLoading(false);
    }
  };

  if (busy) {
    const label =
      t(
        state === "stopping"
          ? "Stopping..."
          : state === "starting"
            ? "Starting..."
            : isUp
              ? "Stopping..."
              : "Launching...",
      );
    return (
      <button
        disabled
        className="btn-secondary opacity-60 cursor-not-allowed flex items-center gap-1.5"
        aria-busy="true"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>{label}</span>
      </button>
    );
  }

  if (isUp) {
    return (
      <button onClick={handleClick} className="btn-danger flex items-center gap-1.5">
        <Square className="h-3.5 w-3.5" />
        <span>{t("Stop")}</span>
      </button>
    );
  }

  return (
    <button onClick={handleClick} className="btn-primary flex items-center gap-1.5">
      <Play className="h-3.5 w-3.5" />
      <span>{t("Launch")}</span>
    </button>
  );
}
