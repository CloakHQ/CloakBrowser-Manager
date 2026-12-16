import type { ProfileLifecycleState } from "../lib/api";
import { useI18n } from "../lib/i18n";

interface StatusIndicatorProps {
  /** Five-value lifecycle. `status` ("running" | "stopped") is still accepted so
   *  callers holding an older profile shape keep working. */
  status: ProfileLifecycleState | "running" | "stopped";
  size?: "sm" | "md";
}

interface Look {
  color: string;
  title: string;
  /** Breathe (transitional) or ping (live) — both signal "not settled". */
  effect: "none" | "pulse" | "ping";
}

// starting / stopping are transitional: the browser is neither up nor idle yet,
// which is exactly the distinction the two-value API used to hide.
const IDLE: Look = { color: "bg-ink-muted", title: "stopped", effect: "none" };

const LOOKS: Record<string, Look> = {
  running: { color: "bg-ok", title: "running", effect: "ping" },
  starting: { color: "bg-warn", title: "starting", effect: "pulse" },
  stopping: { color: "bg-info", title: "stopping", effect: "pulse" },
  stopped: IDLE,
  error: { color: "bg-err", title: "error — see the launch message", effect: "none" },
};

export function StatusIndicator({ status, size = "sm" }: StatusIndicatorProps) {
  const { t } = useI18n();
  const sizeClass = size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5";
  const look: Look = LOOKS[status] ?? IDLE;

  return (
    <span className="relative inline-flex" title={t(look.title)} aria-label={t(look.title)}>
      {look.effect !== "none" && (
        <span
          className={`absolute inline-flex ${sizeClass} rounded-full ${look.color} opacity-75 ${
            look.effect === "ping" ? "animate-ping" : "animate-pulse"
          }`}
        />
      )}
      <span className={`relative inline-flex ${sizeClass} rounded-full ${look.color}`} />
    </span>
  );
}
