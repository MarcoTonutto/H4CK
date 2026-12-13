/**
 * Browser origin checks for CORS and WebSocket upgrades.
 * Missing Origin is allowed on HTTP (curl, health, some same-origin cases).
 * WebSocket upgrades must present an Origin in the allowlist.
 */

export function isLoopbackOrNativeOrigin(origin: string): boolean {
  if (
    origin === "http://localhost" ||
    origin === "https://localhost" ||
    origin === "capacitor://localhost"
  ) {
    return true;
  }
  try {
    const url = new URL(origin);
    if (url.protocol === "capacitor:") return true;
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * Production drops loopback and Capacitor origins unless
 * ALLOW_NATIVE_APP_ORIGINS=1 (CHOICE: no Capacitor app on main).
 */
export function filterPublicCorsOrigins(
  origins: string[],
  nodeEnv: string,
  allowNativeAppOrigins: boolean,
): string[] {
  if (nodeEnv !== "production" || allowNativeAppOrigins) {
    return origins;
  }
  return origins.filter((origin) => !isLoopbackOrNativeOrigin(origin));
}

export function isHttpOriginAllowed(
  origin: string | undefined,
  allowed: readonly string[],
): boolean {
  if (!origin) return true;
  return allowed.includes(origin);
}

export function isWebSocketOriginAllowed(
  origin: string | undefined,
  allowed: readonly string[],
): boolean {
  if (!origin) return false;
  return allowed.includes(origin);
}
