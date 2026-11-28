import "server-only";
import { networkInterfaces } from "node:os";
import { headers } from "next/headers";

/**
 * Public league link for this club on whatever domain the app is served from.
 * While testing on a laptop, "localhost" only works on the laptop itself, so the
 * QR code uses the laptop's Wi-Fi address instead (phones must be on the same Wi-Fi).
 */
export async function leagueUrl(slug: string) {
  const h = await headers();
  let host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.|192\.168\.|10\.)/.test(host) ? "http" : "https");
  if (process.env.NODE_ENV !== "production" && /^(localhost|127\.0\.0\.1)(:|$)/.test(host)) {
    const ip = wifiAddress();
    if (ip) host = host.replace(/^(localhost|127\.0\.0\.1)/, ip);
  }
  return `${proto}://${host}/l/${slug}`;
}

function wifiAddress(): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  }
  return null;
}
