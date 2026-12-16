import { AlertTriangle } from "lucide-react";
import type { SystemStatus } from "../lib/api";
import { useI18n } from "../lib/i18n";

const TIER_LABEL: Record<string, string> = {
  pro: "Pro",
  free: "Free key",
  legacy: "Legacy kernel",
  none: "No key",
};

const TIER_COLOR: Record<string, string> = {
  pro: "text-ok",
  free: "text-info",
  legacy: "text-ok",
  none: "text-warn",
};

/**
 * Small always-visible badge showing whether the browser kernel is actually
 * usable, plus its build version and how it is licensed. License tier alone is
 * not a failure signal: a legacy keyless kernel is just as launchable.
 */
export function SystemStatusBadge({ status }: { status: SystemStatus | null }) {
  const { t } = useI18n();
  if (!status) return null;

  const tier = status.license_tier || "none";
  const ready = status.binary_ready === true;
  const tierLabel = t(TIER_LABEL[tier] ?? tier);

  if (!ready) {
    return (
      <span
        className="flex items-center gap-1.5 text-xs text-warn"
        title={t("No browser kernel found. Add a license key in Settings, or place a legacy browser build in the cache folder.")}
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        {t("Browser unavailable")}
        {status.binary_version && (
          <>
            <span className="text-ink-faint">·</span>
            <span className="font-mono">{status.binary_version}</span>
          </>
        )}
      </span>
    );
  }

  const title =
    tier === "legacy"
      ? t("Legacy browser kernel — no license key needed")
      : t("{tier} license — running {version}", { tier: tierLabel, version: status.binary_version });

  return (
    <span
      className="flex items-center gap-1.5 text-xs text-ink-muted"
      title={title}
    >
      <span className={TIER_COLOR[tier] ?? "text-ink-dim"}>
        {tierLabel}
      </span>
      {status.binary_version && (
        <>
          <span className="text-ink-faint">·</span>
          <span className="font-mono">{status.binary_version}</span>
        </>
      )}
    </span>
  );
}
