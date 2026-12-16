import { AlertTriangle } from "lucide-react";
import type { SystemStatus } from "../lib/api";
import { useI18n } from "../lib/i18n";

const TIER_LABEL: Record<string, string> = {
  pro: "Pro",
  free: "Free key",
  none: "No key",
};

const TIER_COLOR: Record<string, string> = {
  pro: "text-ok",
  free: "text-info",
  none: "text-warn",
};

/** Small always-visible badge showing which binary/tier the Manager is running. */
export function SystemStatusBadge({ status }: { status: SystemStatus | null }) {
  const { t } = useI18n();
  if (!status) return null;

  const tier = status.license_tier || "none";
  const tierLabel = t(TIER_LABEL[tier] ?? tier);
  const title =
    tier === "none"
      ? t("No license key set. Open Settings to add one (a free key works) before launching a profile.")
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
      {status.windows_fonts_complete === false && (
        <span className="flex items-center gap-1 text-warn" title={t("Windows persona fonts incomplete: {present}/{required} found", {
            present: status.windows_fonts_present ?? 0,
            required: status.windows_fonts_required ?? 0,
          })}>
          <AlertTriangle className="h-3.5 w-3.5" /> {t("Fonts incomplete")}
        </span>
      )}
    </span>
  );
}
