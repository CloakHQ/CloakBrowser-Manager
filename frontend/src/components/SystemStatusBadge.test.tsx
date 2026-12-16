import { render, screen } from "@testing-library/react";
import { SystemStatusBadge } from "./SystemStatusBadge";
import type { SystemStatus } from "../lib/api";

const base: SystemStatus = {
  running_count: 0,
  binary_version: "145.0.7632.0",
  license_tier: "legacy",
  binary_ready: true,
  binary_source: "local",
  profiles_total: 0,
  host_os: "linux",
  runtime_mode: "docker",
  viewer_mode: "vnc",
  windows_fonts_present: 1,
  windows_fonts_required: 8,
  windows_fonts_complete: false,
};

describe("SystemStatusBadge", () => {
  it("shows a legacy keyless kernel as usable and does not nag about fonts or keys", () => {
    render(<SystemStatusBadge status={base} />);
    expect(screen.getByText("Legacy kernel")).toBeTruthy();
    expect(screen.getByText("145.0.7632.0")).toBeTruthy();
    expect(screen.queryByText(/No key/i)).toBeNull();
    expect(screen.queryByText(/Fonts incomplete/i)).toBeNull();
  });

  it("warns only when no browser kernel is actually available", () => {
    render(
      <SystemStatusBadge
        status={{ ...base, license_tier: "none", binary_ready: false, binary_version: "" }}
      />,
    );
    expect(screen.getByText("Browser unavailable")).toBeTruthy();
    expect(screen.queryByText("Legacy kernel")).toBeNull();
  });

  it("keeps the licensed tier label for key-backed builds", () => {
    render(<SystemStatusBadge status={{ ...base, license_tier: "pro", binary_source: "licensed" }} />);
    expect(screen.getByText("Pro")).toBeTruthy();
  });
});
