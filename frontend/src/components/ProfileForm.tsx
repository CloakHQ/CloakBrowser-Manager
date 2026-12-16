import { Check, ChevronDown, Copy, Loader2, RotateCcw, Save, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type {
  HostOS,
  Profile,
  ProfileCreateData,
  ProxyTestResult,
  ViewerMode,
} from "../lib/api";

interface ProfileFormProps {
  profile: Profile | null; // null = create mode
  hostOs: HostOS | null;
  viewerMode: ViewerMode | null;
  onSave: (data: ProfileCreateData) => Promise<void>;
  onDelete?: () => Promise<void>;
  onReset?: () => Promise<void>;
  onDuplicate?: (includeBrowserState: boolean) => Promise<void>;
  onCancel: () => void;
}

const RESOLUTION_PRESETS: Record<string, { width: number; height: number }> = {
  "1920 × 1080 (Full HD)": { width: 1920, height: 1080 },
  "2560 × 1440 (QHD)": { width: 2560, height: 1440 },
  "1366 × 768 (HD)": { width: 1366, height: 768 },
  "1440 × 900": { width: 1440, height: 900 },
  "1536 × 864": { width: 1536, height: 864 },
  "1280 × 720 (720p)": { width: 1280, height: 720 },
};

const VNC_SERVER_PRESETS = [
  { key: "responsive", label: "Responsive", fps: 20, min: 1, max: 4 },
  { key: "balanced", label: "Balanced", fps: 30, min: 3, max: 6 },
  { key: "quality", label: "High quality", fps: 60, min: 6, max: 9 },
] as const;

const TAG_COLORS = [
  "#6366f1", // indigo
  "#22c55e", // green
  "#f59e0b", // amber
  "#ef4444", // red
  "#06b6d4", // cyan
  "#a855f7", // purple
  "#f97316", // orange
  "#ec4899", // pink
];

export function ProfileForm({ profile, hostOs, viewerMode, onSave, onDelete, onReset, onDuplicate, onCancel }: ProfileFormProps) {
  const { t } = useI18n();
  const isEdit = profile !== null;

  const [form, setForm] = useState<ProfileCreateData>({
    name: "",
    screen_width: 1920,
    screen_height: 1080,
    vnc_fps: 30,
    vnc_quality_min: 3,
    vnc_quality_max: 6,
    gpu_family: "auto",
    humanize: false,
    human_preset: "default",
    geoip: true,
    clipboard_sync: true,
    auto_launch: false,
    allow_3p_cookies: true,
    search_engine: "google",
    capture_preview: true,
    restore_session: true,
    transparent_proxy: false,
    portable_cookies: false,
    extension_paths: [],
    launch_args: [],
    tags: [],
  });

  const [previewError, setPreviewError] = useState(false);
  const [previewBuster, setPreviewBuster] = useState(0);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateMenuOpen, setDuplicateMenuOpen] = useState(false);
  const duplicateMenuRef = useRef<HTMLDivElement>(null);
  const duplicateTriggerRef = useRef<HTMLButtonElement>(null);
  const [testingProxy, setTestingProxy] = useState(false);
  const [proxyTest, setProxyTest] = useState<ProxyTestResult | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    clearTimeout(savedTimer.current);
    clearTimeout(resetTimer.current);
  }, []);
  const [tagInput, setTagInput] = useState("");
  const [tagColor, setTagColor] = useState<string | null>("#6366f1");
  const [extensionPathInput, setExtensionPathInput] = useState("");
  const [launchArgInput, setLaunchArgInput] = useState("");

  useEffect(() => {
    if (profile) {
      setForm({
        name: profile.name,
        fingerprint_seed: profile.fingerprint_seed,
        proxy: profile.proxy,
        timezone: profile.timezone,
        locale: profile.locale,
        screen_width: profile.screen_width,
        screen_height: profile.screen_height,
        vnc_fps: profile.vnc_fps ?? 30,
        vnc_quality_min: profile.vnc_quality_min ?? 3,
        vnc_quality_max: profile.vnc_quality_max ?? 6,
        gpu_family: profile.gpu_family,
        humanize: profile.humanize,
        human_preset: profile.human_preset,
        geoip: profile.geoip,
        clipboard_sync: profile.clipboard_sync,
        auto_launch: profile.auto_launch,
        extension_paths: profile.extension_paths ?? [],
        allow_3p_cookies: profile.allow_3p_cookies,
        search_engine: profile.search_engine,
        capture_preview: profile.capture_preview,
        restore_session: profile.restore_session,
        transparent_proxy: profile.transparent_proxy,
        portable_cookies: profile.portable_cookies,
        launch_args: profile.launch_args ?? [],
        notes: profile.notes,
        tags: profile.tags ?? [],
      });
    }
    // Re-fetch the preview for the newly selected profile (bust the cache).
    setPreviewError(false);
    setPreviewBuster(Date.now());
  }, [profile?.id]);

  useEffect(() => {
    if (hostOs === "macos") {
      setForm((previous) => ({ ...previous, gpu_family: "auto" }));
    }
  }, [hostOs]);

  const set = <K extends keyof ProfileCreateData>(key: K, value: ProfileCreateData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleTestProxy = async () => {
    if (!form.proxy) return;
    setProxyTest(null);
    setTestingProxy(true);
    try {
      setProxyTest(await api.testProxy(form.proxy));
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : t("Proxy test failed");
      setProxyTest({ ok: false, error: message });
    } finally {
      setTestingProxy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onSave(form);
      setSaved(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 1500);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    if (!confirm(t("Delete this profile? Browser data will be permanently removed."))) return;
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  };

  const handleReset = async () => {
    if (!onReset) return;
    if (
      !confirm(
        t("Reset this profile? Cookies, history and site data will be wiped and a new fingerprint generated. Bookmarks, settings and default search are kept."),
      )
    )
      return;
    setResetting(true);
    try {
      await onReset();
      setResetDone(true);
      clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setResetDone(false), 1500);
    } finally {
      setResetting(false);
    }
  };

  useEffect(() => {
    if (!duplicateMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!duplicateMenuRef.current?.contains(e.target as Node)) setDuplicateMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDuplicateMenuOpen(false);
      // A focused menu item is about to unmount; hand focus back to the trigger
      // so keyboard users are not dropped onto the document body.
      duplicateTriggerRef.current?.focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [duplicateMenuOpen]);

  const handleDuplicate = async (includeBrowserState: boolean) => {
    setDuplicateMenuOpen(false);
    if (!onDuplicate) return;
    const message = includeBrowserState
      ? t("Duplicate this profile with its browser state? A new profile with the same settings, fingerprint, cookies and logged-in sessions is created.")
      : t("Duplicate this profile? A new profile with the same settings and fingerprint is created. Browser state (cookies, history) is not copied.");
    if (!confirm(message)) return;
    setDuplicating(true);
    try {
      await onDuplicate(includeBrowserState);
    } finally {
      setDuplicating(false);
    }
  };

  const randomizeSeed = () => {
    set("fingerprint_seed", Math.floor(Math.random() * 90000) + 10000);
  };

  const currentResolution = Object.entries(RESOLUTION_PRESETS).find(
    ([, v]) => v.width === form.screen_width && v.height === form.screen_height,
  )?.[0] ?? "custom";

  const addTag = () => {
    const tag = tagInput.trim();
    if (!tag) return;
    if (form.tags?.some((t) => t.tag === tag)) return;
    set("tags", [...(form.tags ?? []), { tag, color: tagColor }]);
    setTagInput("");
  };

  const removeTag = (tag: string) => {
    set("tags", (form.tags ?? []).filter((t) => t.tag !== tag));
  };

  const addExtensionPath = () => {
    const path = extensionPathInput.trim();
    if (!path || (form.extension_paths ?? []).includes(path)) return;
    set("extension_paths", [...(form.extension_paths ?? []), path]);
    setExtensionPathInput("");
  };

  const removeExtensionPath = (index: number) => {
    set("extension_paths", (form.extension_paths ?? []).filter((_, i) => i !== index));
  };

  const addLaunchArg = () => {
    const arg = launchArgInput.trim();
    if (!arg) return;
    if ((form.launch_args ?? []).includes(arg)) return;
    set("launch_args", [...(form.launch_args ?? []), arg]);
    setLaunchArgInput("");
  };

  const removeLaunchArg = (idx: number) => {
    set("launch_args", (form.launch_args ?? []).filter((_, i) => i !== idx));
  };

  return (
    <form onSubmit={handleSubmit} className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">
            {t(isEdit ? "Edit Profile" : "New Profile")}
          </h2>
          {isEdit && onDuplicate && (
            <div ref={duplicateMenuRef} className="relative flex items-stretch">
              <button
                type="button"
                onClick={() => handleDuplicate(false)}
                disabled={duplicating}
                title={t("Duplicate settings and fingerprint only")}
                className="btn-secondary flex items-center gap-1.5 rounded-r-none"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{t(duplicating ? "Duplicating..." : "Duplicate")}</span>
              </button>
              <button
                ref={duplicateTriggerRef}
                type="button"
                onClick={() => setDuplicateMenuOpen((open) => !open)}
                disabled={duplicating}
                aria-haspopup="menu"
                aria-expanded={duplicateMenuOpen}
                aria-label={t("Duplicate options")}
                className="btn-secondary flex items-center rounded-l-none border-l border-border px-2"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {duplicateMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full z-20 mt-1 w-64 rounded-md border border-border bg-surface-2 py-1 shadow-none"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDuplicate(false)}
                    className="w-full px-3 py-2 text-left hover:bg-surface-3"
                  >
                    <div className="text-sm text-ink">{t("Settings and fingerprint only")}</div>
                    <div className="text-xs text-ink-muted">{t("Starts with empty browser state")}</div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={profile?.status !== "stopped"}
                    onClick={() => handleDuplicate(true)}
                    className="w-full px-3 py-2 text-left hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    <div className="text-sm text-ink">{t("With browser state")}</div>
                    <div className="text-xs text-ink-muted">
                      {t(profile?.status === "stopped"
                        ? "Cookies, logged-in sessions and history"
                        : "Stop the profile first")}
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}
          {isEdit && onReset && (
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting || resetDone}
              className="btn-secondary flex items-center gap-1.5"
            >
              {resetDone ? <Check className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
              <span>{t(resetDone ? "Reset done" : resetting ? "Resetting..." : "Reset")}</span>
            </button>
          )}
          {isEdit && onDelete && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn-danger flex items-center gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t(deleting ? "Deleting..." : "Delete")}</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary">
            {t("Cancel")}
          </button>
          <button type="submit" disabled={saving || saved} className="btn-primary flex items-center gap-1.5">
            {saved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{t(saved ? "Saved" : saving ? "Saving..." : isEdit ? "Save" : "Create")}</span>
          </button>
        </div>
      </div>

      <div className="space-y-5">
        {/* Last preview — the last frame captured before the browser stopped */}
        {isEdit && !previewError && (
          <section>
            <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Last preview")}</h3>
            <img
              src={`/api/profiles/${profile!.id}/screenshot?t=${previewBuster}`}
              onError={() => setPreviewError(true)}
              alt={t("Last browser preview")}
              className="w-full rounded-md border border-border bg-surface-1 object-contain max-h-72"
            />
          </section>
        )}

        {/* Basic */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Basic")}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="col-span-2">
              <label className="label">{t("Profile Name")}</label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder={t("e.g. Amazon Seller #1")}
                required
              />
            </div>
            <div className="col-span-2">
              <label className="label">{t("Fingerprint Seed")}</label>
              <div className="flex gap-2">
                <input
                  className="input flex-1 no-spin"
                  type="number"
                  value={form.fingerprint_seed ?? ""}
                  onChange={(e) => set("fingerprint_seed", e.target.value ? Number(e.target.value) : null)}
                  placeholder={t("Auto (random)")}
                />
                <button
                  type="button"
                  onClick={randomizeSeed}
                  className="btn-secondary px-2.5"
                  title={t("Randomize seed")}
                >
                  <svg className="h-5 w-5" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
                    {/* Right face - lightest */}
                    <polygon points="28,10 16,16 16,28 28,22" fill="currentColor" opacity="0.06" />
                    <polygon points="28,10 16,16 16,28 28,22" />
                    {/* Left face - medium shade */}
                    <polygon points="4,10 16,16 16,28 4,22" fill="currentColor" opacity="0.2" />
                    <polygon points="4,10 16,16 16,28 4,22" />
                    {/* Top face - brightest */}
                    <polygon points="16,3 28,10 16,16 4,10" fill="currentColor" opacity="0.1" />
                    <polygon points="16,3 28,10 16,16 4,10" />
                    {/* Dots on top face (3 - diagonal) */}
                    <circle cx="11.5" cy="8.5" r="1" fill="currentColor" opacity="0.7" />
                    <circle cx="16" cy="9.5" r="1" fill="currentColor" opacity="0.7" />
                    <circle cx="20.5" cy="10.5" r="1" fill="currentColor" opacity="0.7" />
                    {/* Dots on left face (5 - dice pattern) */}
                    <circle cx="7.5" cy="14" r="0.9" fill="currentColor" opacity="0.6" />
                    <circle cx="12.5" cy="16.5" r="0.9" fill="currentColor" opacity="0.6" />
                    <circle cx="10" cy="19" r="0.9" fill="currentColor" opacity="0.6" />
                    <circle cx="7.5" cy="22" r="0.9" fill="currentColor" opacity="0.6" />
                    <circle cx="12.5" cy="24.5" r="0.9" fill="currentColor" opacity="0.6" />
                    {/* Dots on right face (2 - diagonal) */}
                    <circle cx="20" cy="15" r="0.9" fill="currentColor" opacity="0.5" />
                    <circle cx="24" cy="20" r="0.9" fill="currentColor" opacity="0.5" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Network */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Network")}</h3>
          <div className="space-y-3">
            <div>
              <label className="label">{t("Proxy")}</label>
              <div className="flex gap-2">
                <input
                  className="input flex-1"
                  value={form.proxy ?? ""}
                  onChange={(e) => {
                    set("proxy", e.target.value || null);
                    setProxyTest(null);
                  }}
                  placeholder="http://user:pass@host:port"
                />
                <button
                  type="button"
                  className="btn-secondary text-xs whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-1.5"
                  onClick={handleTestProxy}
                  disabled={!form.proxy || testingProxy}
                >
                  {testingProxy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {t("Test")}
                </button>
              </div>
              {proxyTest && !testingProxy && (
                <p
                  className={`text-xs mt-1 ${proxyTest.ok ? "text-ok" : "text-err"}`}
                >
                  {proxyTest.ok
                    ? `✓ ${proxyTest.ip}` +
                      (proxyTest.city || proxyTest.country
                        ? ` · ${[proxyTest.city, proxyTest.country].filter(Boolean).join(", ")}`
                        : "") +
                      (proxyTest.latency_ms != null ? ` · ${proxyTest.latency_ms}ms` : "")
                    : proxyTest.error || t("Proxy test failed")}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label">{t("Timezone")}</label>
                <input
                  className="input"
                  value={form.timezone ?? ""}
                  onChange={(e) => set("timezone", e.target.value || null)}
                  placeholder="America/New_York"
                />
              </div>
              <div>
                <label className="label">{t("Locale")}</label>
                <input
                  className="input"
                  value={form.locale ?? ""}
                  onChange={(e) => set("locale", e.target.value || null)}
                  placeholder="en-US"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.geoip ?? false}
                onChange={(e) => set("geoip", e.target.checked)}
                className="rounded border-border bg-surface-2"
              />
              {t("Auto-detect timezone/locale from the proxy exit, or host public IP without a proxy (GeoIP)")}
            </label>
          </div>
        </section>

        {/* Hardware */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Hardware")}</h3>
          <div className="space-y-3">
            <div>
              <label className="label">{t("Screen Resolution")}</label>
              <select
                className="input"
                value={currentResolution}
                onChange={(e) => {
                  const preset = RESOLUTION_PRESETS[e.target.value];
                  if (preset) {
                    set("screen_width", preset.width);
                    set("screen_height", preset.height);
                  }
                }}
              >
                {Object.keys(RESOLUTION_PRESETS).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
                <option value="custom">{t("Custom")}</option>
              </select>
            </div>
            {currentResolution === "custom" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">{t("Width")}</label>
                  <input
                    className="input"
                    type="number"
                    value={form.screen_width ?? 1920}
                    onChange={(e) => set("screen_width", Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="label">{t("Height")}</label>
                  <input
                    className="input"
                    type="number"
                    value={form.screen_height ?? 1080}
                    onChange={(e) => set("screen_height", Number(e.target.value))}
                  />
                </div>
              </div>
            )}
            <div>
              <label className="label">{t("GPU Family")}</label>
              {hostOs === "macos" ? (
                <select className="input" value="auto" disabled>
                  <option value="auto">{t("Apple Silicon (automatic)")}</option>
                </select>
              ) : hostOs === null ? (
                <select className="input" value="auto" disabled>
                  <option value="auto">{t("Automatic (detecting runtime…)")}</option>
                </select>
              ) : (
                <select
                  className="input"
                  value={form.gpu_family ?? "auto"}
                  onChange={(e) => set("gpu_family", e.target.value as "auto" | "nvidia" | "intel")}
                >
                  <option value="auto">{t("Auto (from seed)")}</option>
                  <option value="nvidia">NVIDIA</option>
                  <option value="intel">Intel</option>
                </select>
              )}
              <p className="text-xs text-ink-muted mt-1">
                {t(hostOs === "macos"
                  ? "The seed selects a coherent Apple Silicon model and matching hardware profile."
                  : "The seed selects a coherent GPU model, CPU, memory, and screen profile within the family.")}
              </p>
            </div>
          </div>
        </section>

        {/* VNC stream encoding */}
        {viewerMode === "vnc" && (
          <section data-testid="vnc-stream-settings">
            <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("VNC Stream")}</h3>
            <div className="space-y-3">
              <p className="text-xs text-ink-muted">
                {t("Tune encoding for this profile. Frame rate and dynamic quality take effect the next time the browser starts.")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {VNC_SERVER_PRESETS.map((preset) => {
                  const active =
                    form.vnc_fps === preset.fps &&
                    form.vnc_quality_min === preset.min &&
                    form.vnc_quality_max === preset.max;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      data-testid={`vnc-server-preset-${preset.key}`}
                      aria-pressed={active}
                      className={`rounded border px-2.5 py-1 text-xs ${
                        active
                          ? "border-accent text-accent"
                          : "border-border text-ink-muted hover:text-ink-2"
                      }`}
                      onClick={() => {
                        setForm((prev) => ({
                          ...prev,
                          vnc_fps: preset.fps,
                          vnc_quality_min: preset.min,
                          vnc_quality_max: preset.max,
                        }));
                      }}
                    >
                      {t(preset.label)}
                    </button>
                  );
                })}
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="vnc-fps">{t("Frame rate (FPS)")}</label>
                  <span className="text-xs tabular-nums text-ink-dim">{form.vnc_fps ?? 30}</span>
                </div>
                <input
                  id="vnc-fps"
                  data-testid="vnc-fps"
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={form.vnc_fps ?? 30}
                  onChange={(e) => set("vnc_fps", Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="label" htmlFor="vnc-qmin">{t("Dynamic quality minimum")}</label>
                    <span className="text-xs tabular-nums text-ink-dim">{form.vnc_quality_min ?? 3}</span>
                  </div>
                  <input
                    id="vnc-qmin"
                    data-testid="vnc-quality-min"
                    type="range"
                    min={0}
                    max={9}
                    step={1}
                    value={form.vnc_quality_min ?? 3}
                    onChange={(e) => {
                      const min = Number(e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        vnc_quality_min: min,
                        vnc_quality_max: Math.max(prev.vnc_quality_max ?? 6, min),
                      }));
                    }}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="label" htmlFor="vnc-qmax">{t("Dynamic quality maximum")}</label>
                    <span className="text-xs tabular-nums text-ink-dim">{form.vnc_quality_max ?? 6}</span>
                  </div>
                  <input
                    id="vnc-qmax"
                    data-testid="vnc-quality-max"
                    type="range"
                    min={0}
                    max={9}
                    step={1}
                    value={form.vnc_quality_max ?? 6}
                    onChange={(e) => {
                      const max = Number(e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        vnc_quality_max: max,
                        vnc_quality_min: Math.min(prev.vnc_quality_min ?? 3, max),
                      }));
                    }}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Behavior */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Behavior")}</h3>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.humanize ?? false}
                onChange={(e) => set("humanize", e.target.checked)}
                className="rounded border-border bg-surface-2"
              />
              {t("Human-like mouse, keyboard, and scroll behavior")}
            </label>
            {form.humanize && (
              <div>
                <label className="label">{t("Human Preset")}</label>
                <select
                  className="input"
                  value={form.human_preset}
                  onChange={(e) => set("human_preset", e.target.value)}
                >
                  <option value="default">{t("Default (normal speed)")}</option>
                  <option value="careful">{t("Careful (slower, deliberate)")}</option>
                </select>
              </div>
            )}
            {viewerMode === "vnc" && (
              <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.clipboard_sync ?? true}
                  onChange={(e) => set("clipboard_sync", e.target.checked)}
                  className="rounded border-border bg-surface-2"
                />
                {t("Enable clipboard sync by default in VNC viewer")}
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_launch ?? false}
                onChange={(e) => set("auto_launch", e.target.checked)}
                className="rounded border-border bg-surface-2"
              />
              {t("Launch automatically when Manager starts")}
            </label>
            <label className="flex items-start gap-2 text-sm text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.capture_preview ?? true}
                onChange={(e) => set("capture_preview", e.target.checked)}
                className="rounded border-border bg-surface-2 mt-0.5"
              />
              <span>
                {t("Save a preview screenshot of the browser")}
                <span className="block text-xs text-ink-muted">
                  {t("Captures the page periodically while running, shown here after the profile stops.")}
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.restore_session ?? true}
                onChange={(e) => set("restore_session", e.target.checked)}
                className="rounded border-border bg-surface-2 mt-0.5"
              />
              <span>
                {t("Restore previous tabs on launch")}
                <span className="block text-xs text-ink-muted">
                  {t("Reopens the tabs that were open when this profile was last stopped.")}
                </span>
              </span>
            </label>
          </div>
        </section>

        {/* Compatibility */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Compatibility")}</h3>
          <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.allow_3p_cookies ?? false}
              onChange={(e) => set("allow_3p_cookies", e.target.checked)}
              className="rounded border-border bg-surface-2"
            />
            {t("Allow third-party cookies for login, SSO, and challenge flows")}
          </label>
          <label className="flex items-start gap-2 text-sm text-ink-2 cursor-pointer mt-3">
            <input
              type="checkbox"
              checked={form.transparent_proxy ?? false}
              onChange={(e) => set("transparent_proxy", e.target.checked)}
              className="rounded border-border bg-surface-2 mt-0.5"
            />
            <span>
              {t("Transparent proxy connection")}
              <span className="block text-xs text-ink-muted">
                {t("Stronger proxy connection mode. Requires an http:// proxy with a username and password.")}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-ink-2 cursor-pointer mt-3">
            <input
              type="checkbox"
              checked={form.portable_cookies ?? false}
              onChange={(e) => set("portable_cookies", e.target.checked)}
              className="rounded border-border bg-surface-2 mt-0.5"
            />
            <span>
              {t("Portable cookies")}
              <span className="block text-xs text-ink-muted">
                {t("Lets this profile move to another machine with its logins. Only cookies saved while this is on are portable, so turn it on before logging in.")}
              </span>
            </span>
          </label>
          <div className="mt-3">
            <label className="label">{t("Default search engine")}</label>
            <select
              className="input"
              value={form.search_engine ?? "google"}
              onChange={(e) => set("search_engine", e.target.value as "google" | "bing" | "duckduckgo" | "none")}
            >
              <option value="google">Google</option>
              <option value="bing">Bing</option>
              <option value="duckduckgo">DuckDuckGo</option>
              <option value="none">{t("None")}</option>
            </select>
            <p className="text-xs text-ink-muted mt-1">
              {t("The browser's default. An engine you pick in the browser's own settings takes priority.")}
            </p>
          </div>
        </section>

        {/* Tags */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Tags")}</h3>
          {(form.tags ?? []).length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {(form.tags ?? []).map((tag) => (
                <span
                  key={tag.tag}
                  className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-surface-3 text-ink-2"
                  style={tag.color ? { backgroundColor: `${tag.color}20`, color: tag.color } : undefined}
                >
                  {tag.tag}
                  <button
                    type="button"
                    onClick={() => removeTag(tag.tag)}
                    className="hover:opacity-70"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-2 items-center">
            <div className="flex gap-1">
              {TAG_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setTagColor(c)}
                  className="w-4 h-4 rounded-full border-2 transition-transform"
                  style={{
                    backgroundColor: c,
                    borderColor: tagColor === c ? "var(--text)" : "transparent",
                    transform: tagColor === c ? "scale(1.2)" : undefined,
                  }}
                />
              ))}
            </div>
            <input
              className="input flex-1"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
              placeholder={t("Add tag...")}
            />
            <button type="button" onClick={addTag} className="btn-secondary text-xs">
              {t("Add")}
            </button>
          </div>
        </section>

        {/* Extensions */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Extensions")}</h3>
          <p className="text-xs text-ink-muted mb-2">{t("Add one unpacked Chrome extension directory per path.")}</p>
          {(form.extension_paths ?? []).length > 0 && (
            <div className="space-y-1.5 mb-3">
              {(form.extension_paths ?? []).map((path, index) => (
                <div key={`${path}-${index}`} className="flex items-center gap-2 rounded-md bg-surface-3 px-2 py-1.5">
                  <code className="flex-1 truncate text-xs text-ink-2">{path}</code>
                  <button type="button" onClick={() => removeExtensionPath(index)} className="hover:opacity-70">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              className="input flex-1 font-mono"
              value={extensionPathInput}
              onChange={(e) => setExtensionPathInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addExtensionPath(); } }}
              placeholder="/data/extensions/ublock"
            />
            <button type="button" onClick={addExtensionPath} className="btn-secondary text-xs">{t("Add")}</button>
          </div>
        </section>

        {/* Advanced */}
        <details className="rounded-md border border-border bg-surface-1 p-3">
          <summary className="cursor-pointer text-[13px] font-semibold text-ink-2">
            {t("Advanced launch arguments")}
          </summary>
          <p className="text-xs text-ink-muted my-3">
            {t("Unrestricted Chromium flags. Advanced arguments can override Manager-controlled behavior.")}
          </p>
          {(form.launch_args ?? []).length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {(form.launch_args ?? []).map((arg, index) => (
                <span
                  key={`${arg}-${index}`}
                  className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-surface-3 text-ink-2 font-mono"
                >
                  {arg}
                  <button type="button" onClick={() => removeLaunchArg(index)} className="hover:opacity-70">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              className="input flex-1 font-mono"
              value={launchArgInput}
              onChange={(e) => setLaunchArgInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLaunchArg(); } }}
              placeholder="--disable-features=Foo"
            />
            <button type="button" onClick={addLaunchArg} className="btn-secondary text-xs">{t("Add")}</button>
          </div>
        </details>

        {/* Notes */}
        <section>
          <h3 className="text-[13px] font-semibold text-ink-2 mb-3">{t("Notes")}</h3>
          <textarea
            className="input min-h-[80px] resize-y"
            value={form.notes ?? ""}
            onChange={(e) => set("notes", e.target.value || null)}
            placeholder={t("Optional notes about this profile...")}
          />
        </section>
      </div>

    </form>
  );
}
