import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { api, type ManagerSettings, type SystemStatus } from "../lib/api";
import { useI18n, type Lang } from "../lib/i18n";

interface SettingsPanelProps {
  status?: SystemStatus | null;
  onClose: () => void;
  onSaved: (status: SystemStatus) => void;
}

/**
 * In-app settings — replaces hand-editing a .env for the native app.
 * v1 exposes the license key + release channel; the field list is kept flat so
 * future settings drop in as new rows.
 */
export function SettingsPanel({ status, onClose, onSaved }: SettingsPanelProps) {
  const { t, lang, setLang } = useI18n();
  const [current, setCurrent] = useState<ManagerSettings | null>(null);
  const [licenseKey, setLicenseKey] = useState("");
  const [channel, setChannel] = useState<"stable" | "preview">("stable");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setCurrent(s);
        setChannel(s.release_channel === "preview" ? "preview" : "stable");
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : t("Failed to load settings")),
      );
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      // Send license_key only when the user typed something (empty input =
      // leave the existing key untouched, not clear it).
      const payload: { license_key?: string; release_channel: string } = {
        release_channel: channel,
      };
      if (licenseKey.trim()) payload.license_key = licenseKey.trim();
      const status = await api.updateSettings(payload);
      onSaved(status);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Failed to save settings"));
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setError(null);
    try {
      const status = await api.updateSettings({ license_key: "" });
      onSaved(status);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Failed to clear key"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-surface-1 shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">{t("Settings")}</h2>
          <button
            onClick={onClose}
            className="text-ink-muted hover:text-ink-2"
            title={t("Close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <div>
            <label className="label">{t("CloakBrowser license key")}</label>
            <input
              className="input font-mono"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              placeholder={
                current?.license_key_set
                  ? t("Current: {masked} — type to replace", { masked: current.license_key_masked ?? "set" })
                  : t("cb_… (a free key works)")
              }
            />
            <p className="mt-1 text-xs text-ink-muted">
              {t("One key per Manager instance — every profile shares its seat pool.")}{" "}
              <a
                href="https://cloakbrowser.dev/free"
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                {t("Get a free key")}
              </a>
              .
            </p>
          </div>

          <div>
            <label className="label">{t("Release channel")}</label>
            <select
              className="input"
              value={channel}
              onChange={(e) =>
                setChannel(e.target.value === "preview" ? "preview" : "stable")
              }
            >
              <option value="stable">{t("Stable")}</option>
              <option value="preview">{t("Preview (early access)")}</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="settings-language">{t("Language")}</label>
            <select
              id="settings-language"
              data-testid="settings-language"
              className="input"
              value={lang}
              onChange={(e) => setLang(e.target.value === "zh" ? ("zh" as Lang) : ("en" as Lang))}
            >
              <option value="en">{t("English")}</option>
              <option value="zh">{t("简体中文")}</option>
            </select>
          </div>

          {status?.windows_fonts_complete === false && (
            <p className="text-xs text-ink-muted">
              {t("Windows fonts: {present}/{required} detected — affects fingerprint realism only, not launching.", {
                present: status.windows_fonts_present ?? 0,
                required: status.windows_fonts_required ?? 0,
              })}
            </p>
          )}

          {error && <p className="text-xs text-err">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
          {current?.license_key_set ? (
            <button
              onClick={handleClearKey}
              disabled={saving}
              className="text-xs text-ink-muted hover:text-err disabled:opacity-50"
            >
              {t("Remove key")}
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button onClick={onClose} disabled={saving} className="btn-secondary">
              {t("Cancel")}
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="btn-primary flex items-center gap-1.5"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{t(saving ? "Applying…" : "Save")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
