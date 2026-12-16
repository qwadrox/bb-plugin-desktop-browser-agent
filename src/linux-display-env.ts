/**
 * Display and desktop-session variables Cua Driver needs on Linux when the bb
 * host daemon started at boot before a graphical login (e.g. a systemd user
 * service with linger enabled).
 */
export const LINUX_DISPLAY_ENV_KEYS = [
  "DISPLAY",
  "WAYLAND_DISPLAY",
  "XAUTHORITY",
  "XDG_CURRENT_DESKTOP",
  "XDG_SESSION_TYPE",
  "DBUS_SESSION_BUS_ADDRESS",
  "XDG_RUNTIME_DIR",
] as const;

const REQUIRED_DISPLAY_KEYS = ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY"] as const;
const ALLOWED_KEYS: ReadonlySet<string> = new Set(LINUX_DISPLAY_ENV_KEYS);

function isNonEmpty(value: string | undefined): value is string {
  return typeof value === "string" && value.length > 0;
}

/** True when at least one core X11/Wayland variable is absent from the worker's own env. */
export function needsLinuxDisplayEnv(env: Readonly<Record<string, string | undefined>>): boolean {
  return REQUIRED_DISPLAY_KEYS.some((key) => !isNonEmpty(env[key]));
}

function unquoteSystemdValue(raw: string): string {
  if (raw.length >= 3 && raw.startsWith("$'") && raw.endsWith("'")) {
    return raw.slice(2, -1).replace(/\\([\\'"nrt])/g, (_match, char: string) => {
      if (char === "n") return "\n";
      if (char === "r") return "\r";
      if (char === "t") return "\t";
      return char;
    });
  }
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1);
  }
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    return raw.slice(1, -1).replace(/\\([\\"$`])/g, "$1");
  }
  return raw;
}

/**
 * Extracts missing allowlisted display variables from `systemctl --user
 * show-environment` output. Never overwrites a non-empty variable already set
 * in `existing`.
 */
export function parseSystemdEnvironment(
  stdout: string,
  existing: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const extra: Record<string, string> = {};
  for (const line of stdout.split(/\r?\n/)) {
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq);
    if (!ALLOWED_KEYS.has(key) || isNonEmpty(existing[key])) continue;
    const value = unquoteSystemdValue(line.slice(eq + 1));
    if (value.length > 0) extra[key] = value;
  }
  return extra;
}
