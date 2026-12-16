# Changelog

All notable changes to CloakBrowser Manager are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Built-in full on-screen keyboard for mobile.** Modelled on the 84-key 75% layouts from the ubuntu-on-android `VncActivity`/`KeyLayout` (landscape 6 rows x 16 units, portrait 7 rows x 15 units, key height = column width x 2/3): F1–F12, Esc, PrtSc/Ins/Del, full QWERTY with Shift-layer symbols, Caps lock, sticky Ctrl/Alt/Shift (released after the next key), Space, navigation keys and inverted-T arrows. A `中` key (and a toolbar language button) switches to the host-IME text panel for Chinese. Keys are sent straight over the VNC RFB session with proper keysyms/codes, and opening the keyboard nudges noVNC to re-fit the stage. Replaces the earlier simple Ctrl/Alt/Esc key strip.
- **Mobile / touch support.** Phones now get a usable layout: the profile sidebar becomes an off-canvas drawer with a backdrop (closed by default under 768px, closes after picking a profile), the top bar hides secondary status/quit controls and truncates the profile name, and two-column form grids collapse to one column. The VNC stage disables browser page scroll / pull-to-refresh / long-press selection so noVNC's built-in touch gestures (tap, double-tap, long-press right-click, drag) own the touch stream; a touch-only keys bar adds Esc, Tab, arrows, Backspace, Enter and one-shot Ctrl/Alt modifiers. Fullscreen falls back to a fixed viewport overlay on iOS Safari where element fullscreen is unavailable.
- **Chinese / IME text input in the VNC viewer.** noVNC only forwards raw key events and cannot carry IME composition, so typing Chinese directly into the canvas never produced characters. The viewer toolbar now has a text-input panel (keyboard icon): type or compose in a normal host input and press Enter / Send; the committed text is inserted into the focused field of the remote page through CDP `Input.insertText` (`POST /api/profiles/{id}/insert-text`). Works for Chinese, Japanese, emoji and paste.
- **Status bar reflects actual browser availability, not license state.** The backend now detects a usable keyless legacy kernel (via `CLOAKBROWSER_BINARY_PATH` or a cached `chromium-*/chrome` build) and reports `binary_ready` / `binary_source`. A legacy kernel shows as "Legacy kernel · version" (no key warning); the onboarding screen and warning only appear when no usable kernel exists. The Windows-font coverage note moved into Settings as informational text, since it only affects fingerprint realism and not launching. Keyless legacy kernels are also passed to the wrapper via `CLOAKBROWSER_BINARY_PATH` at launch.
- **Chinese UI with a language switch in Settings.** A lightweight dictionary (`src/lib/i18n.tsx`) translates the whole interface — top bar, profile list, profile form, VNC viewer, files, native window status, banners and settings. Settings now has a **Language** selector (English / 简体中文); the choice is saved under `localStorage` `cloak.lang`, applies live without reload, and the first visit follows the browser language. Backend messages keep their original text.
- **Three design languages with a four-way theme switch: Light (纯白), Dark (墨夜), System (follows the OS live) and Poster (色块).** Every colour in the UI is now a CSS custom property defined per theme (`src/styles/globals.css`), with the resolved theme on `<html data-theme>` set by an inline bootstrap script before first paint. Square corners, hairline borders, no shadows or gradients; Dark uses a single warm amber accent with mono figures, Poster swaps to cobalt / yellow / red with 900-weight display headings and black structural lines.
- **One-icon appearance panel in the top bar** (also on the login page): 2×2 theme preview cards, three text sizes (Compact 13 / Standard 14 / Comfortable 15), and an accent colour plus a text colour picker — each with eight low-saturation presets, custom HEX entry and "Reset colours". Derived shades (hover, soft fill, border, readable on-accent foreground, the four lower text levels) are computed in `src/lib/theme.ts`; preferences persist under separate `localStorage` keys (`cloak.theme`, `cloak.text`, `cloak.accent`, `cloak.ink`), so switching theme keeps custom colours.
- **A profile now reports what it is actually doing: `starting`, `running`, `stopping`, `stopped` or `error`.** The API used to expose only `running`/`stopped`, so the 10-30s a launch spends fetching the binary, starting Xvnc and waiting for the CDP handshake was invisible: reloading the page mid-launch showed "stopped" and offered Launch again, and a browser that died on a license denial looked exactly like one the user had stopped. `BrowserManager` already tracked all three occupancy states internally (`_launching`, `running`, `_stopping`) — this only surfaces them. `status` keeps its old two-value meaning for compatibility.
- **`GET /api/events`, a server-sent event stream of lifecycle transitions.** The UI no longer polls the whole profile list every 3 seconds. It gets a `snapshot` on connect (so a late subscriber converges in one round trip) and one `profile` event per transition, with a `: ping` keepalive every 15s. Events are state snapshots rather than deltas, so a client that misses one is corrected by the next. Requires no changes for cookie-authenticated browsers; non-cookie clients may pass `?token=` **on this path only**, because an `EventSource` cannot send an `Authorization` header.
- **The launch button survives a page reload.** It is now derived from the server's state, so a reload mid-launch shows "Starting…" instead of a clickable Launch.

### Added
- **Per-profile VNC stream quality controls in the UI.** Profile Settings now has a VNC Stream section (Responsive 20 fps / quality 1-4, Balanced 30 fps / 3-6, High quality 60 fps / 6-9) plus frame-rate (1-60) and dynamic-quality sliders stored on the profile (`vnc_fps`, `vnc_quality_min`, `vnc_quality_max`) and passed to Xvnc at launch. The viewer toolbar and fullscreen floating dock add a live Stream quality panel (Response / Balanced / Picture presets and quality/compression sliders) that updates noVNC immediately and persists per profile in device localStorage (`cloak.vnc.client.<profileId>`, falling back to the older global key); server encoding changes are noted as taking effect on next browser restart.

### Fixed
- **VNC stream stutter on CPU-only hosts (VPS / Docker / ARM).** KasmVNC was launched with its quality-first defaults (60 fps, dynamic quality 7–8, 1080p software encode) and was relayed through the Python WebSocket proxy without any frame budget, so pointer movement and scrolling could stall the single event loop. Xvnc now starts with `-FrameRate 30 -DynamicQualityMin 3 -DynamicQualityMax 6 -TreatLossless 10 -CompareFB 2 -RectThreads 2` (override via `CLOAK_VNC_FPS`, `CLOAK_VNC_QUALITY_MIN`, `CLOAK_VNC_QUALITY_MAX`, `CLOAK_VNC_THREADS`), noVNC connects with `qualityLevel = 5` / `compressionLevel = 1`, and the embedded-clipboard scan in the proxy uses one C-level regex pre-filter instead of iterating every `0xB4` byte in Python. VNC-mode Chromium also gets `--disable-dev-shm-usage`, the compose file reserves `shm_size: 1gb`, and idle proxy reads no longer wrap `recv()` in `wait_for(None)`.
- **The mouse pointer stays visible in fullscreen VNC.** When noVNC has to draw the cursor itself (touch devices and some webviews), it uses a fixed-position canvas appended to `<body>`; entering fullscreen hid it because only the fullscreen element's subtree is painted. The viewer now moves that cursor canvas into the fullscreen stage while fullscreen is active and returns it before disconnecting.
- **Fullscreen VNC now keeps the built-in keyboard and Chinese input reachable, and Chinese input actually lands in the remote browser.** The on-screen keyboard moved inside the VNC stage as a bottom overlay and fullscreen shows a floating pill (keyboard, Chinese input, exit fullscreen) inside the stage, so controls no longer vanish when the toolbar is outside the fullscreen element. The floating control is a single draggable ball that stays glued to its chosen edge across viewport resizes/orientation changes and always re-enters fullscreen collapsed: it snaps to the left or right edge after a drag, a tap toggles the control panel in place (same ball, same spot), and the panel opens inward from the ball (to the right when on the left edge, to the left when on the right edge) so it never permanently blocks the VNC picture. The `insert-text` endpoint now picks the tab with the focused editable field (including cross-origin iframes), instead of assuming the last tab — which typed into the wrong tab when multiple pages were open — verifies that the field length changed, falls back to `keyboard.insert_text` / `execCommand('insertText')`, and returns a clear "click the field in the browser view first" hint when no field is focused instead of silently reporting success.
- **A VNC drop no longer kicks you back to the edit page while the browser is still running.** The viewer used to treat any WebSocket close as "the profile stopped" and immediately returned to the edit view, losing the session view for a simple network blip. It now asks the server: if the profile is still `running`, it shows a "reconnecting" overlay and reopens the stream with backoff (1s, 2s, 4s, then every 8s); only a profile that really stopped returns to the edit page.
- **WebSocket keepalive is relaxed from uvicorn's 20s/20s defaults to 60s ping / 120s pong timeout**, in both the embedded desktop server (`app_entry.py`) and the Docker entrypoint, so a busy KasmVNC stream is not cut mid-session.
- **Per-frame RFB filter size summaries are logged at DEBUG instead of INFO.** Pointer events grow from 6 to 11 bytes on every frame, so the old INFO line fired on nearly every mouse event and could fill the rotating log in minutes.
### Fixed
- **The browser window fills the VNC screen instead of sitting in a corner.** KasmVNC runs without a window manager, so Chromium's `--start-maximized` hint was never applied: on a 1920×1080 profile the window opened at about 945×939 and most of the viewer stayed black, even in fullscreen. In VNC mode the launch now passes `--window-size=<screen_width>,<screen_height>` and `--window-position=0,0` unless the profile's launch arguments already set a geometry.

### Changed
- **The profile list falls back gracefully.** If the stream cannot be established (proxy buffers SSE, no `EventSource` in the embedded webview, repeated 401), the hook reconnects with backoff and keeps a 60-second safety poll instead of the old 3-second one.

## [0.3.0] - 2026-12-04

### Security
- **The Manager now only answers requests addressed to `localhost`, `127.0.0.1` or `[::1]`.** Other host names get a 400. If you open the Manager by a LAN IP, a hostname, a reverse proxy, or from another container, set `ALLOWED_HOSTS` to those names (comma-separated). See [Remote Access](README.md#remote-access).
- **The frontend route only serves files from the built frontend.**
- **README: the Manager is an internal tool.** Never expose it to the internet. Reach a remote Manager through an SSH tunnel or VPN.

### Changed
- **Docker profiles are sized by the browser window, not a fixed viewport.** The window opens maximized to the profile's screen size, and the page follows the window, including manual resizes.
- **The Docker image and desktop installers install exact, tested Python package versions.** Updated frontend dependencies.
- **README: how to mount Windows fonts in Docker so they survive updates.**

### Fixed
- **Copying the CDP URL and copying text in the remote browser now work over plain HTTP.** Opened by a LAN address, the copy button did nothing and remote copies failed with "Cannot read properties of undefined (reading 'writeText')". Thanks to [mertkayacs](https://github.com/mertkayacs) (#75).
- **The clipboard returns the most recent copy across all tabs.** Before, a copy in one tab hid every later copy made in other tabs. Thanks to [mertkayacs](https://github.com/mertkayacs) (#76).

## [0.2.2] - 2026-11-20

### Changed
- **Default search engine is now a per-profile dropdown: Google, Bing, DuckDuckGo or None.** It replaces the "Set Google as the default search engine" checkbox. The browser now ships with Google as its default, so the Manager no longer runs a one-time setup launch to add it. Existing profiles are set to Google. An engine picked in the browser's own settings still takes priority over the dropdown.
- **Upgrades the CloakBrowser engine dependency to 0.7.3 or newer.** It supports Playwright 1.65 and keeps Playwright at the tested version, so a newer Playwright release can no longer break the install.
- **Updated frontend, Python, and CI dependencies.**

### Fixed
- **No more "Default-search-engine setup failed … Add dialog stayed disabled after fill" warning on launch.** The setup step that logged it has been removed.
- **The live view no longer disconnects at random.** Sessions dropped with "Unsupported encoding" or "Unexpected server message (type 180)", most often on large screen updates or when copying text in the remote browser. Copied CJK text no longer turns into `?`. Thanks to [qjebbs](https://github.com/qjebbs) (#61).

## [0.2.1] - 2026-11-08

### Added
- **Profile tag filters with counts.** Show all profiles, only untagged profiles, or profiles matching every selected tag. Search now includes profile names, proxies, and notes, and the list shows tags and notes together. Drag-and-drop reordering stays available when no filters are active. Thanks to [shellus](https://github.com/shellus) (#46).
- **Configurable sidebar width.** Set `SIDEBAR_WIDTH` without rebuilding the frontend. Supports `px`, `rem`, `em`, and `vw`, with a `16rem` fallback for invalid values. Thanks to [shellus](https://github.com/shellus) (#46).

### Changed
- **Upgrades the CloakBrowser engine dependency to 0.7.1 or newer.**
- **Updated Python, frontend, and build/CI dependencies.** Running from source now requires Node.js 24.15+. Native setup installs shared build tooling before application dependencies, while retaining Python 3.10 support.

## [0.2.0] - 2026-11-01

### Changed
- **Bundles the CloakBrowser 0.7.0 engine: a license key is now required to launch profiles.** A free key takes one email and runs the latest build. Without a key, the Manager opens on a "No license key set" screen with links to enter a key in Settings or get a free one, the top bar shows "No key", and launching a profile shows the free-key link. Saving a key in Settings takes effect right away, no restart needed.
- **The Docker image no longer contains a browser build.** The latest build downloads on the first start with a key.

## [0.1.8] - 2026-10-14

### Added
- **Transparent proxy and portable cookies, per profile.** Two new checkboxes under Compatibility, both off by default. **Transparent proxy connection** turns on the browser's stronger proxy connection mode. It needs one `http://` proxy with a username and password, so any other proxy is refused at launch with a clear message (HTTP 400) instead of starting a browser with no network. **Portable cookies** lets a profile move to another machine with its logins. Only cookies saved while it is on are portable, so turn it on before logging in. Existing profiles get both settings switched off, and duplicating a profile copies them.

### Changed
- **Bundles the CloakBrowser 0.6.3 engine.** Humanized typing, mouse moves and scrolling follow measured human timing, humanized clicks reach popups inside scrolling panels, and humanized actions work on Playwright 1.64. A proxy exit in a country with no mapped language no longer fails the launch.

## [0.1.7] - 2026-10-11

### Fixed
- **Profiles stayed stopped after booting without internet.** On a host with no internet uplink (e.g. after a power cut), the display server exited at startup, so auto-launched profiles never came up. It now starts offline too.

### Changed
- **Bundles the CloakBrowser 0.6.1 engine.** Profiles with humanize on now humanize the page they open with; on 0.6.0 that first page could run without it.

## [0.1.6] - 2026-10-08

### Added
- **Duplicate a profile together with its browser state.** `POST /api/profiles/{id}/duplicate` now accepts `{"include_browser_state": true}`, which copies the source profile's cookies, logged-in sessions, history and local storage into the clone alongside its settings and fingerprint — so the copy launches as the same identity *and* the same session. The source is held stopped for the whole copy — a launch, reset or delete of it is refused with 409 until the copy finishes, and a source that is still launching or closing is refused too — and the clone only appears in the list once its directory is complete, so a half-built clone can never be launched or deleted. Chromium's single-instance lock files and the source's preview frame are left behind; a failed copy leaves nothing behind. Reset and Delete now also refuse (409) a profile whose browser is still launching or closing, instead of touching a directory Chrome is using, and Launch refuses (409) a profile whose previous browser is still closing instead of starting a second Chrome on the same directory. In the profile editor, **Duplicate** becomes a split button: the button itself still makes a config-only copy, and its menu offers **With browser state** (disabled until the profile is stopped). Without the flag the endpoint behaves exactly as before.
- **Send files to a profile, and keep what it downloads.** A profile now has files of its own: `POST /api/profiles/{id}/files` uploads one, `GET` lists them or fetches the bytes, `DELETE` removes one. Under Docker the browser cannot see your filesystem, so an upload also appears in the guest's own file dialog under **Uploads — <profile>**, letting a website's "Choose file" button reach it, and files the browser downloads are captured automatically instead of being trapped in the container — published only once the transfer completes, so a half-written download is never served. The live viewer gains a files button: upload, drop a file onto the screen, fetch one back, or remove one. Files are stored beside the profile rather than inside it, so duplicating a profile's browser state never copies its documents, and deleting a profile deletes them with it. Per-profile limits are configurable (`ARTIFACT_MAX_BYTES`, `ARTIFACT_MAX_COUNT`, `ARTIFACT_MAX_TOTAL_BYTES`). On the native macOS and Windows builds the browser already shares your filesystem and its own Downloads folder, so download capture and the sidebar shortcut do not apply there.

### Changed
- **Bundles the CloakBrowser 0.6.0 engine.**

## [0.1.5] - 2026-08-30

### Fixed
- **Profiles failed to launch on some Windows systems with a "Failed to launch browser" error.** On a Windows console using a non-Unicode (legacy) codepage, a status message printed while fetching the stealth binary could abort every launch. This build bundles the updated CloakBrowser engine (0.5.10), which makes that output safe so the launch always proceeds.

## [0.1.4] - 2026-08-21

### Fixed
- **Memory leak when a browser closed on its own.** If a browser exited outside the Stop button (a crash, or closing Chrome from inside the profile window), a helper process was left running and holding around 130 MB. These built up over time on a long-running manager. The manager now releases it on that path as well.

### Added
- **License and seat limits now surface in a banner.** When a profile fails to launch because the plan's concurrent-session limit is reached or the license key is invalid, the Manager shows a dismissible top banner with an Upgrade link instead of failing silently.
- **Automated multi-architecture Docker releases.** Version tags now build Linux AMD64 and ARM64 images on native GitHub-hosted runners, combine them under one Docker tag, and publish both the release version and `latest` alongside the Windows and macOS installers.

### Changed
- **Safer release validation.** Docker architecture digests, provenance, and the combined manifest are validated before publication, and `latest` is promoted only from a complete verified release. Release tags are validated as canonical semantic versions, and workflow dependencies are pinned to immutable revisions.

## [0.1.3] - 2026-08-19

### Fixed
- **macOS app failed to launch profiles on a fresh machine.** On a Mac that had never run CloakBrowser before, launching a profile with a license key set could fail with an internal library-loading error while the app fetched the stealth binary. The macOS build now bundles a self-contained TLS library, so the download works on a clean machine and profiles launch as expected. (Intel and Apple Silicon.)

### Changed
- **Dropped a redundant browser launch flag.** The Manager no longer passes an extra Chromium flag at launch; the CloakBrowser engine already handles that behavior internally, so the flag added nothing.

## [0.1.2] - 2026-08-19

### Fixed
- **First launch on a fresh Windows machine no longer fails.** The packaged app has no console, so a status message printed during the first stealth-binary download could abort the launch on some systems. Startup output is now handled safely and the launch proceeds.

### Added
- **Update notification.** When a newer Manager release is available, a dismissible banner appears at the top of the app; clicking Download opens the release page in your default browser. The check is fail-soft and cached, so it never delays or interferes with normal use.
- **Richer diagnostics in `manager.log`.** Startup now records a one-line environment fingerprint (app version, OS, architecture, packaged-vs-source, license tier/plan, binary version, data directory). Uncaught errors from any background thread or task, and each profile launch's context (with proxy credentials redacted), are now logged with full detail, and output from the underlying CloakBrowser engine is mirrored into the log. This makes crash reports diagnosable from the log alone.

## [0.1.1] - 2026-08-19

### Added
- **Restore previous tabs on launch.** Each profile can reopen the tabs that were open when it was last stopped. Enabled by default; toggle it off per profile in the Behavior section.
- **Clone / duplicate a profile.** Copy an existing profile's full configuration and fingerprint into a fresh profile with its own `user_data_dir`, ready to launch independently.
- **Proxy test button.** Test a profile's proxy from the form and see the exit IP, geolocation, and latency before launching.
- **Last-browser-screenshot preview.** The profile shows a preview image captured from its last browser session.
- **Drag-and-drop reordering** of the profile list.
- **Profile reset.** Wipe a profile's browser state and re-roll its fingerprint in one action.
- **Transient confirmation on form buttons.** Save and Reset now show an inline "Saved" / "Reset done" confirmation.

### Changed
- README: restored the "Browser Profile Manager" headline and tightened the tagline.

## [0.1.0] - 2026-08-19

### Added
- **Native desktop app for macOS and Windows.** Installers bundle the Manager and stealth Chromium binary into a single application, so end users no longer need Python, Node, git, or a build step. Runs the browser directly on the host while the existing Linux Docker/KasmVNC server mode is preserved. Run-from-source (`run.py`) stays available for developers. The builds are unsigned for now — on first launch macOS needs a one-time Gatekeeper approval and Windows a SmartScreen click-through (see the README).
- **Standalone application window.** The native app now opens in its own dedicated window (WKWebView on macOS, WebView2 on Windows) carrying the app icon, instead of a tab in your default browser. The window remembers its size and position between launches, and closing it cleanly stops the server and all running browsers. Relaunching the app focuses the existing window instead of starting a second copy. Both the packaged app and `run.py` share the same window code path.
- **In-app Settings panel.** A gear-icon panel lets you set the CloakBrowser Pro license key and release channel from inside the app; changes are hot-applied with no restart.
- **CloakBrowser Pro licensing wired app-wide.** A license key and release channel configured once (native Settings, or a `.env` for server mode) are passed to every profile launch so the Pro stealth binary is used. The binary is resolved and pre-downloaded at startup, keeping it off the launch path.
- **License tier and binary-version status badge** in the top bar, reporting the active tier and the real Chromium binary version.
- **Keyless empty-state prompt.** When no license key is set, the empty view shows a "No license key set" call-to-action with links to enter a key, get a free key, or view Pro plans, instead of the generic "Select a profile" text.
- **Quit / Power control.** A Power button cleanly stops the server and all running browsers and exits; the shutdown endpoint is same-origin (CSRF) guarded so no website can trigger it.
- **Unauthenticated `/api/health` probe** returning only `{"status": "ok"}` with no system details, for health checks.
- **Third-party cookie compatibility control** per profile (defaults on for new profiles).
- **Google set as the default search engine** for new profiles on first launch, with an opt-out toggle.
- GeoIP enabled by default for new profiles.

### Changed
- **`/api/status` now requires authentication.** It previously leaked running-session count, binary version, and profile totals to unauthenticated scanners; health checks now use the new `/api/health` probe instead.
- **Simplified profile configuration.** Removed obsolete override fields and moved unrestricted Chromium arguments under an Advanced section. Existing profiles are migrated automatically to the new schema.
- **Clipboard sync is now limited to the Linux VNC mode.** Clipboard controls are hidden and injection is skipped in the native macOS and Windows apps.
- Per-profile clipboard preferences are now persisted.

### Fixed
- Native launcher readiness poll now targets `/api/health`, fixing a startup hang where the app never opened the browser when an auth token was set.
