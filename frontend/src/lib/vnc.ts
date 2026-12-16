/**
 * Client-side noVNC stream tuning. These settings are applied live by the
 * viewer (no reconnect needed) and persisted per browser in localStorage.
 */
export interface VncClientSettings {
  /** noVNC qualityLevel: 0 (smallest/fastest) .. 9 (best picture). */
  quality: number;
  /** noVNC compressionLevel: 0 (fastest, more bandwidth) .. 9 (smallest). */
  compression: number;
}

export const VNC_CLIENT_SETTINGS_KEY = "cloak.vnc.client";

function storageKey(profileId?: string): string {
  return profileId ? `${VNC_CLIENT_SETTINGS_KEY}.${profileId}` : VNC_CLIENT_SETTINGS_KEY;
}

export const VNC_CLIENT_DEFAULT: VncClientSettings = { quality: 5, compression: 1 };

export const VNC_CLIENT_PRESETS: {
  key: "responsive" | "balanced" | "quality";
  label: string;
  settings: VncClientSettings;
}[] = [
  { key: "responsive", label: "Response", settings: { quality: 3, compression: 0 } },
  { key: "balanced", label: "Balanced", settings: { quality: 5, compression: 1 } },
  { key: "quality", label: "Picture", settings: { quality: 8, compression: 3 } },
];

const clamp = (value: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fallback;
};

export function normalizeVncClientSettings(input: Partial<VncClientSettings>): VncClientSettings {
  return {
    quality: clamp(input.quality, 0, 9, VNC_CLIENT_DEFAULT.quality),
    compression: clamp(input.compression, 0, 9, VNC_CLIENT_DEFAULT.compression),
  };
}

export function loadVncClientSettings(profileId?: string): VncClientSettings {
  try {
    // Per-profile settings win; the older global key remains a fallback so
    // settings saved before profiles were separated are not lost.
    const raw =
      window.localStorage.getItem(storageKey(profileId)) ??
      window.localStorage.getItem(VNC_CLIENT_SETTINGS_KEY);
    if (!raw) return { ...VNC_CLIENT_DEFAULT };
    return normalizeVncClientSettings(JSON.parse(raw) as Partial<VncClientSettings>);
  } catch {
    return { ...VNC_CLIENT_DEFAULT };
  }
}

export function saveVncClientSettings(settings: VncClientSettings, profileId?: string) {
  try {
    window.localStorage.setItem(storageKey(profileId), JSON.stringify(settings));
  } catch {
    // private mode: settings still apply for this session
  }
}

export function matchVncClientPreset(settings: VncClientSettings): string | null {
  return (
    VNC_CLIENT_PRESETS.find(
      (preset) =>
        preset.settings.quality === settings.quality &&
        preset.settings.compression === settings.compression,
    )?.key ?? null
  );
}
