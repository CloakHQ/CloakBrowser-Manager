"""KasmVNC display allocation and lifecycle management."""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import subprocess
from dataclasses import dataclass, field

logger = logging.getLogger("cloakbrowser.manager.vnc")


@dataclass
class VNCInstance:
    display: int
    ws_port: int
    process: subprocess.Popen | None = None


class VNCManager:
    BASE_DISPLAY = 100
    BASE_WS_PORT = 6100

    def __init__(self, enabled: bool = True):
        self.enabled = enabled
        self._allocated: dict[int, VNCInstance] = {}
        self._lock = asyncio.Lock()

    def _require_enabled(self) -> None:
        if not self.enabled:
            raise RuntimeError("KasmVNC is available only in the Linux Docker runtime")

    def validate_available(self) -> None:
        """Fail early when Linux is started without the Docker KasmVNC runtime."""
        if self.enabled and shutil.which("Xvnc") is None:
            raise RuntimeError(
                "Linux Manager requires the Docker image with KasmVNC installed"
            )

    async def allocate(self) -> tuple[int, int]:
        """Returns (display_number, ws_port) for a new Docker profile."""
        self._require_enabled()
        async with self._lock:
            display = self.BASE_DISPLAY
            while display in self._allocated:
                display += 1
            ws_port = self.BASE_WS_PORT + (display - self.BASE_DISPLAY)
            self._allocated[display] = VNCInstance(display=display, ws_port=ws_port)
            return display, ws_port

    async def start_vnc(
        self,
        display: int,
        ws_port: int,
        width: int = 1920,
        height: int = 1080,
        fps: int | None = None,
        quality_min: int | None = None,
        quality_max: int | None = None,
    ) -> subprocess.Popen:
        """Start Xvnc (KasmVNC) on the given display."""
        self._require_enabled()
        xvnc_bin = shutil.which("Xvnc") or "Xvnc"

        # KasmVNC requires -httpd to enable the WebSocket handler on the websocket port.
        # Without it, the port accepts TCP but won't do WebSocket upgrade.
        httpd_dir = "/usr/share/kasmvnc/www"

        def env_int(name: str, default: int, lo: int, hi: int) -> int:
            try:
                value = int(os.environ.get(name, default))
            except (TypeError, ValueError):
                value = default
            return max(lo, min(hi, value))

        # KasmVNC defaults are tuned for quality, not for a remote browser:
        # 60 fps + dynamic JPEG/WebP quality 7-8 at 1920x1080 is encoded in
        # software on the container CPU and then relayed frame-by-frame through
        # the Python WebSocket proxy. On a small VPS / ARM box that saturates
        # the CPU and makes pointer movement feel stuck. 30 fps + quality 3-6
        # is visually close for browser UI while halving encode work and
        # bandwidth. Override with env vars for slow/fast hosts.
        def clamp(value: int | None, default: int, lo: int, hi: int) -> int:
            if value is None:
                return default
            try:
                return max(lo, min(hi, int(value)))
            except (TypeError, ValueError):
                return default

        frame_rate = clamp(fps, env_int("CLOAK_VNC_FPS", 30, 1, 60), 1, 60)
        quality_min = clamp(
            quality_min, env_int("CLOAK_VNC_QUALITY_MIN", 3, 0, 9), 0, 9
        )
        quality_max = clamp(
            quality_max, env_int("CLOAK_VNC_QUALITY_MAX", 6, 0, 9), 0, 9
        )
        if quality_min > quality_max:
            quality_min, quality_max = quality_max, quality_min
        rect_threads = env_int("CLOAK_VNC_THREADS", 2, 1, 16)

        cmd = [
            xvnc_bin,
            f":{display}",
            "-websocketPort", str(ws_port),
            "-rfbport", "-1",  # disable raw VNC TCP port — WebSocket only
            "-geometry", f"{width}x{height}",
            "-depth", "24",
            "-SecurityTypes", "None",
            "-DisableBasicAuth",
            "-interface", "127.0.0.1",  # internal only, proxied by FastAPI
            "-publicIP", "127.0.0.1",  # skip KasmVNC STUN discovery
            "-AlwaysShared",
            "-httpd", httpd_dir,
            "-FrameRate", str(frame_rate),
            "-DynamicQualityMin", str(quality_min),
            "-DynamicQualityMax", str(quality_max),
            "-TreatLossless", "10",  # do not force periodic lossless refreshes
            "-CompareFB", "2",  # skip unchanged regions
            "-RectThreads", str(rect_threads),
        ]

        log_path = f"/tmp/xvnc-{display}.log"
        logger.info("Starting Xvnc on :%d (ws_port=%d) log=%s", display, ws_port, log_path)

        log_file = open(log_path, "w")
        proc = subprocess.Popen(
            cmd,
            stdout=log_file,
            stderr=log_file,
        )
        log_file.close()  # Popen inherited the fd, parent doesn't need it

        # Wait a moment for Xvnc to initialize
        await asyncio.sleep(0.5)

        if proc.poll() is not None:
            try:
                with open(log_path) as f:
                    err = f.read()
            except Exception as exc:
                logger.debug("Failed to read Xvnc log %s: %s", log_path, exc)
                err = ""
            raise RuntimeError(f"Xvnc failed to start on :{display}: {err}")

        async with self._lock:
            if display in self._allocated:
                self._allocated[display].process = proc

        return proc

    async def stop_vnc(self, display: int):
        """Kill Xvnc for given display and release allocation."""
        async with self._lock:
            instance = self._allocated.pop(display, None)

        if instance and instance.process:
            logger.info("Stopping Xvnc on :%d", display)
            instance.process.terminate()
            try:
                await asyncio.get_event_loop().run_in_executor(
                    None, instance.process.wait, 5,
                )
            except subprocess.TimeoutExpired:
                instance.process.kill()

    async def cleanup_all(self):
        """Kill all managed Xvnc processes. Called on shutdown."""
        async with self._lock:
            displays = list(self._allocated.keys())

        for display in displays:
            await self.stop_vnc(display)

    async def cleanup_stale(self):
        """Kill orphan Xvnc processes from previous runs."""
        try:
            result = subprocess.run(
                ["pkill", "-f", r"Xvnc :[0-9]"],
                capture_output=True,
            )
            if result.returncode == 0:
                logger.info("Cleaned up stale Xvnc processes")
        except FileNotFoundError:
            logger.debug("pkill not found, skipping stale Xvnc cleanup")

    def get_ws_port(self, display: int) -> int | None:
        """Get WebSocket port for a display."""
        instance = self._allocated.get(display)
        return instance.ws_port if instance else None

    @property
    def active_displays(self) -> list[int]:
        return list(self._allocated.keys())
