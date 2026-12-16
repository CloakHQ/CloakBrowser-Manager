import { useCallback, useEffect, useState } from "react";
import {
  api,
  openProfileStream,
  type Profile,
  type ProfileCreateData,
  type ProfileLifecycleState,
  type ProfileStreamEvent,
} from "../lib/api";

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api.listProfiles();
      setProfiles(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch profiles");
    } finally {
      setLoading(false);
    }
  }, []);

  const applyState = useCallback((id: string, state: ProfileLifecycleState) => {
    setProfiles((prev) => {
      // Only touch rows that exist and actually changed: reassigning the array
      // on every event re-renders rows the user is aiming at, and a stream of
      // keepalives would otherwise cause a repaint storm.
      let changed = false;
      const next = prev.map((profile) => {
        if (profile.id !== id || profile.state === state) return profile;
        changed = true;
        // Keep the legacy field truthful for anything still reading it.
        return { ...profile, state, status: state === "running" ? "running" : "stopped" } as Profile;
      });
      return changed ? next : prev;
    });
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    // Live lifecycle updates. The stream replaces the 3s full-list poll: a
    // transition is pushed once, so a launch takes milliseconds to appear
    // instead of up to 3 seconds, and a reload mid-launch still lands on
    // "starting" rather than a stale "stopped".
    let source: EventSource | null = null;
    let retryTimer: number | undefined;
    let disposed = false;
    let failures = 0;

    const connect = () => {
      if (disposed) return;
      const stream = openProfileStream();
      // No EventSource in this environment: the 60s poll below is the whole
      // mechanism, so there is nothing to subscribe.
      if (!stream) return;
      source = stream;

      stream.onopen = () => {
        failures = 0;
      };

      stream.onmessage = (message: MessageEvent<string>) => {
        let event: ProfileStreamEvent;
        try {
          event = JSON.parse(message.data) as ProfileStreamEvent;
        } catch {
          return; // keepalive comment or an unknown frame — ignore.
        }
        if (event.type === "snapshot") {
          for (const entry of event.profiles) applyState(entry.id, entry.state);
        } else if (event.type === "profile") {
          applyState(event.id, event.state);
        }
      };

      stream.onerror = () => {
        failures += 1;
        // EventSource retries on its own; let it for the first couple of
        // failures (transient proxy hiccups) before taking over.
        if (failures < 3 || disposed) return;
        source?.close();
        source = null;
        // A stream that keeps failing (401, server restarted, proxy blocks
        // SSE) must not leave the list stale: refresh once, then retry later.
        void refresh();
        retryTimer = window.setTimeout(connect, 30000);
      };
    };

    connect();

    // Safety net, not the primary path: covers a proxy that silently buffers
    // SSE, a laptop that woke up with a dead socket, and the failure window
    // above. 60s is cheap and keeps the list converging.
    const pollTimer = window.setInterval(() => void refresh(), 60000);

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      if (!source && !disposed) connect();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      source?.close();
      window.clearInterval(pollTimer);
      window.clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [applyState, refresh]);

  const create = useCallback(
    async (data: ProfileCreateData): Promise<Profile | undefined> => {
      try {
        const profile = await api.createProfile(data);
        setProfiles((prev) => [profile, ...prev]);
        return profile;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to create profile");
      }
    },
    [],
  );

  const update = useCallback(
    async (id: string, data: Partial<ProfileCreateData>) => {
      try {
        const profile = await api.updateProfile(id, data);
        setProfiles((prev) => prev.map((p) => (p.id === id ? profile : p)));
        return profile;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update profile");
      }
    },
    [],
  );

  // Persist a manual order. Optimistic so the UI updates instantly; the 3s poll
  // then confirms the server order rather than reverting it. Resync on failure.
  const reorder = useCallback(
    async (orderedIds: string[]) => {
      setProfiles((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        return orderedIds
          .map((id) => byId.get(id))
          .filter((p): p is Profile => p !== undefined);
      });
      try {
        await api.reorderProfiles(orderedIds);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to reorder profiles");
        await refresh();
      }
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        await api.deleteProfile(id);
        setProfiles((prev) => prev.filter((p) => p.id !== id));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete profile");
      }
    },
    [],
  );

  const launch = useCallback(
    async (id: string) => {
      // Don't swallow: a launch denial (out of seats, bad/expired key) carries a
      // structured reason + upgrade CTA that LaunchButton renders. Re-throw so it
      // reaches the button's own catch instead of a flat hook-level banner.
      const result = await api.launchProfile(id);
      await refresh();
      return result;
    },
    [refresh],
  );

  const stop = useCallback(
    async (id: string) => {
      try {
        await api.stopProfile(id);
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to stop profile");
      }
    },
    [refresh],
  );

  // Wipe browser state + re-roll fingerprint. Stays stopped — the profile keeps
  // its config (proxy, locale, bookmarks, default search) and takes a fresh
  // identity; the user launches it when ready.
  const reset = useCallback(
    async (id: string) => {
      try {
        await api.resetProfile(id);
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to reset profile");
      }
    },
    [refresh],
  );

  // Clone a profile into a new profile (same settings + fingerprint). With
  // includeBrowserState the source's cookies, logged-in sessions and history
  // come along too, so the clone opens already signed in. Returns the clone so
  // the caller can select it.
  const duplicate = useCallback(
    async (id: string, includeBrowserState = false): Promise<Profile | undefined> => {
      try {
        const profile = await api.duplicateProfile(id, includeBrowserState);
        setProfiles((prev) => [profile, ...prev]);
        return profile;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to duplicate profile");
      }
    },
    [],
  );

  return { profiles, loading, error, refresh, create, update, remove, reorder, launch, stop, reset, duplicate };
}
