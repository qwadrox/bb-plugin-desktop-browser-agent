import { describe, expect, it } from "vitest";
import { needsLinuxDisplayEnv, parseSystemdEnvironment } from "./linux-display-env.js";

describe("needsLinuxDisplayEnv", () => {
  it("is true when the worker has no display, unset or empty", () => {
    expect(needsLinuxDisplayEnv({})).toBe(true);
    expect(needsLinuxDisplayEnv({ DISPLAY: "", WAYLAND_DISPLAY: "" })).toBe(true);
    expect(needsLinuxDisplayEnv({ XDG_RUNTIME_DIR: "/run/user/1000" })).toBe(true);
  });

  it("is false when the worker already belongs to an X11, ssh -X or Wayland session", () => {
    expect(needsLinuxDisplayEnv({ DISPLAY: ":0", XAUTHORITY: "/run/user/1000/xauth_abc" })).toBe(false);
    expect(needsLinuxDisplayEnv({ DISPLAY: "localhost:10.0" })).toBe(false);
    expect(needsLinuxDisplayEnv({ WAYLAND_DISPLAY: "wayland-1" })).toBe(false);
  });
});

describe("parseSystemdEnvironment", () => {
  it("extracts allowlisted display variables and ignores unrelated environment entries", () => {
    const stdout = [
      "HOME=/home/test",
      "PATH=/usr/local/bin:/usr/bin",
      "AWS_SECRET_ACCESS_KEY=super-secret",
      "DISPLAY=:0",
      "WAYLAND_DISPLAY=wayland-1",
      "XAUTHORITY=/run/user/1000/xauth_AbCdEf",
      "XDG_CURRENT_DESKTOP=KDE",
      "XDG_SESSION_TYPE=wayland",
      "DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus,guid=1234",
      "XDG_RUNTIME_DIR=/run/user/1000",
    ].join("\n");

    expect(parseSystemdEnvironment(stdout, {})).toEqual({
      DISPLAY: ":0",
      WAYLAND_DISPLAY: "wayland-1",
      XAUTHORITY: "/run/user/1000/xauth_AbCdEf",
      XDG_CURRENT_DESKTOP: "KDE",
      XDG_SESSION_TYPE: "wayland",
      DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus,guid=1234",
      XDG_RUNTIME_DIR: "/run/user/1000",
    });
  });

  it("passes on the compositor sockets the driver lists native Wayland windows through", () => {
    const stdout = [
      "NIRI_SOCKET=/run/user/1000/niri.wayland-1.42.sock",
      "SWAYSOCK=/run/user/1000/sway-ipc.1000.42.sock",
      "HYPRLAND_INSTANCE_SIGNATURE=abc_1_2",
    ].join("\n");

    expect(parseSystemdEnvironment(stdout, {})).toEqual({
      NIRI_SOCKET: "/run/user/1000/niri.wayland-1.42.sock",
      SWAYSOCK: "/run/user/1000/sway-ipc.1000.42.sock",
      HYPRLAND_INSTANCE_SIGNATURE: "abc_1_2",
    });
  });

  it("never overwrites non-empty variables already present in the worker environment", () => {
    const stdout = [
      "DISPLAY=:1",
      "WAYLAND_DISPLAY=wayland-0",
      "XAUTHORITY=/run/user/1000/xauth_fresh",
      "XDG_RUNTIME_DIR=/run/user/1000",
    ].join("\n");

    expect(
      parseSystemdEnvironment(stdout, {
        DISPLAY: ":0",
        WAYLAND_DISPLAY: "",
        XDG_RUNTIME_DIR: "/run/user/1000",
      }),
    ).toEqual({
      WAYLAND_DISPLAY: "wayland-0",
      XAUTHORITY: "/run/user/1000/xauth_fresh",
    });
  });

  it("handles quoted values and skips empty or malformed lines", () => {
    const stdout = [
      "not-an-assignment",
      "=missing-key",
      "DISPLAY=",
      "XAUTHORITY='/run/user/1000/my xauth'",
      'XDG_CURRENT_DESKTOP="ubuntu:GNOME"',
      "WAYLAND_DISPLAY=$'wayland-1'",
    ].join("\n");

    expect(parseSystemdEnvironment(stdout, {})).toEqual({
      XAUTHORITY: "/run/user/1000/my xauth",
      XDG_CURRENT_DESKTOP: "ubuntu:GNOME",
      WAYLAND_DISPLAY: "wayland-1",
    });
  });
});
