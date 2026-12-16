"""Pydantic models for profile CRUD operations."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .runtime import HostOS, RuntimeMode, ViewerMode


class ProfileCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    fingerprint_seed: int | None = None
    proxy: str | None = None
    timezone: str | None = None
    locale: str | None = None
    screen_width: int = 1920
    screen_height: int = 1080
    vnc_fps: int = Field(default=30, ge=5, le=60)
    vnc_quality_min: int = Field(default=3, ge=0, le=9)
    vnc_quality_max: int = Field(default=6, ge=0, le=9)
    gpu_family: Literal["auto", "nvidia", "intel"] = "auto"
    humanize: bool = False
    human_preset: Literal["default", "careful"] = "default"
    geoip: bool = True
    clipboard_sync: bool = True
    auto_launch: bool = False
    color_scheme: Literal["light", "dark", "no-preference"] | None = None
    launch_args: list[str] = Field(default_factory=list)
    extension_paths: list[str] = Field(default_factory=list)
    allow_3p_cookies: bool = True
    search_engine: Literal["google", "bing", "duckduckgo", "none"] = "google"
    capture_preview: bool = True
    restore_session: bool = True
    transparent_proxy: bool = False
    portable_cookies: bool = False
    notes: str | None = None
    tags: list[TagCreate] | None = None


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    fingerprint_seed: int | None = None
    proxy: str | None = Field(default=None)
    timezone: str | None = Field(default=None)
    locale: str | None = Field(default=None)
    screen_width: int | None = None
    screen_height: int | None = None
    vnc_fps: int | None = Field(default=None, ge=5, le=60)
    vnc_quality_min: int | None = Field(default=None, ge=0, le=9)
    vnc_quality_max: int | None = Field(default=None, ge=0, le=9)
    gpu_family: Literal["auto", "nvidia", "intel"] | None = None
    humanize: bool | None = None
    human_preset: Literal["default", "careful"] | None = None
    geoip: bool | None = None
    clipboard_sync: bool | None = None
    auto_launch: bool | None = None
    color_scheme: Literal["light", "dark", "no-preference"] | None = Field(default=None)
    launch_args: list[str] | None = None
    extension_paths: list[str] | None = None
    allow_3p_cookies: bool | None = None
    search_engine: Literal["google", "bing", "duckduckgo", "none"] | None = None
    capture_preview: bool | None = None
    restore_session: bool | None = None
    transparent_proxy: bool | None = None
    portable_cookies: bool | None = None
    notes: str | None = Field(default=None)
    tags: list[TagCreate] | None = None

    @field_validator(
        "gpu_family", "search_engine",
        "vnc_fps", "vnc_quality_min", "vnc_quality_max",
        mode="before",
    )
    @classmethod
    def reject_null_choice(cls, value: object) -> object:
        if value is None:
            raise ValueError("value cannot be null")
        return value


class ArtifactResponse(BaseModel):
    id: str
    profile_id: str
    name: str
    size: int
    kind: str
    state: str
    content_type: str | None = None
    created_at: str
    # The name this file carries in the container's file-chooser view; stable for its lifetime.
    picker_name: str
    # Where the file is visible to the browser process, for CDP calls that take a path.
    container_path: str


class ProfileDuplicateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Also copy the source's user_data_dir (cookies, logged-in sessions, history,
    # local storage) so the clone launches as the same identity AND the same
    # session. Off by default: the clone starts with fresh, empty browser state.
    include_browser_state: bool = False


class TagCreate(BaseModel):
    tag: str
    color: str | None = None


class TagResponse(BaseModel):
    tag: str
    color: str | None = None


class ReorderRequest(BaseModel):
    ordered_ids: list[str]


class ProfileResponse(BaseModel):
    id: str
    name: str
    fingerprint_seed: int
    proxy: str | None = None
    timezone: str | None = None
    locale: str | None = None
    screen_width: int = 1920
    screen_height: int = 1080
    vnc_fps: int = 30
    vnc_quality_min: int = 3
    vnc_quality_max: int = 6
    gpu_family: Literal["auto", "nvidia", "intel"] = "auto"
    humanize: bool = False
    human_preset: str = "default"
    geoip: bool = True
    clipboard_sync: bool = True
    auto_launch: bool = False

    @field_validator("clipboard_sync", mode="before")
    @classmethod
    def coerce_clipboard_sync(cls, v: object) -> bool:
        return True if v is None else bool(v)

    color_scheme: str | None = None
    launch_args: list[str] = Field(default_factory=list)
    extension_paths: list[str] = Field(default_factory=list)
    allow_3p_cookies: bool = True
    search_engine: Literal["google", "bing", "duckduckgo", "none"] = "google"
    capture_preview: bool = True
    restore_session: bool = True
    transparent_proxy: bool = False
    portable_cookies: bool = False
    notes: str | None = None
    user_data_dir: str
    created_at: str
    updated_at: str
    sort_order: int = 0
    tags: list[TagResponse] = Field(default_factory=list)
    status: str = "stopped"
    # Five-value lifecycle (starting/running/stopping/stopped/error). `status`
    # above stays the legacy two-value field; see BrowserManager.get_status().
    state: str = "stopped"
    runtime_mode: RuntimeMode = "docker"
    viewer_mode: ViewerMode = "vnc"
    vnc_ws_port: int | None = None
    cdp_url: str | None = None
    # Set when the profile's last launch closed on a license denial (out of
    # seats / bad key). {message, reason, upgrade_url?}. Cleared on next launch.
    last_error: dict[str, str] | None = None


class LaunchResponse(BaseModel):
    profile_id: str
    status: str = "running"
    runtime_mode: RuntimeMode
    viewer_mode: ViewerMode
    vnc_ws_port: int | None = None
    display: str | None = None
    cdp_url: str | None = None


class StatusResponse(BaseModel):
    running_count: int
    binary_version: str
    license_tier: str = "none"
    binary_ready: bool = False
    binary_source: str = "none"  # "licensed" | "local" | "none"
    profiles_total: int
    host_os: HostOS
    runtime_mode: RuntimeMode
    viewer_mode: ViewerMode
    windows_fonts_present: int | None = None
    windows_fonts_required: int | None = None
    windows_fonts_complete: bool | None = None


class UpdateCheckResponse(BaseModel):
    current: str
    latest: str | None = None
    update_available: bool = False
    release_url: str | None = None


class RuntimeConfigResponse(BaseModel):
    sidebar_width: str


class SettingsResponse(BaseModel):
    license_key_set: bool
    license_key_masked: str | None = None
    release_channel: str = "stable"


class SettingsUpdate(BaseModel):
    # None = leave unchanged; "" = clear the license key.
    license_key: str | None = None
    release_channel: str | None = None


class ProfileStatusResponse(BaseModel):
    status: str
    runtime_mode: RuntimeMode
    viewer_mode: ViewerMode
    vnc_ws_port: int | None = None
    display: str | None = None
    cdp_url: str | None = None


class ClipboardRequest(BaseModel):
    text: str = Field(max_length=1_048_576)


class InsertTextRequest(BaseModel):
    """Text committed by an IME (e.g. Chinese pinyin) on the host, inserted
    into the focused editable element of the remote page over CDP."""
    text: str = Field(min_length=1, max_length=100_000)


class ProxyTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    proxy: str = Field(min_length=1, max_length=512)


class ProxyTestResponse(BaseModel):
    ok: bool
    ip: str | None = None
    country: str | None = None
    city: str | None = None
    timezone: str | None = None
    latency_ms: int | None = None
    error: str | None = None


class LoginRequest(BaseModel):
    token: str
