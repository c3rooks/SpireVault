/**
 * Apple push (APNs) for the SpireVault iPhone app, using WebCrypto only.
 *
 * Token-based auth: every request carries a short JWT signed with the
 * account's APNs auth key (ES256). Apple wants the same token reused for up
 * to an hour and refuses a new one more often than every 20 minutes, so one
 * is kept per isolate and replaced after 50 minutes.
 *
 * APNs speaks only HTTP/2. A deployed Worker's fetch reaches it through
 * Cloudflare's own stack; local `wrangler dev` cannot, so a local worker
 * answers "failed" here and the flow is proven with a deployed send.
 *
 * Secrets (see types.ts): APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY, and
 * optionally APNS_BUNDLE_ID.
 *
 * The request and payload builders are pure, so the offline suite
 * (scripts/verify-coop-play.mjs) checks them without Apple.
 */

import type { Env } from "./types";
import type { ApnsEnv } from "./coop-play-devices";
import type { PingMessage } from "./coop-play-messages";
import type { PushOutcome } from "./coop-play-push";

export const DEFAULT_BUNDLE_ID = "com.coreycrooks.spirevault";
const JWT_REUSE_SECONDS = 50 * 60;
/** Same as Web Push: a ping older than ten minutes is not worth showing. */
const EXPIRE_AFTER_SECONDS = 600;
const HOSTS: Readonly<Record<ApnsEnv, string>> = {
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
};

export interface ApnsConfig {
  readonly keyId: string;
  readonly teamId: string;
  readonly privateKeyPem: string;
  readonly bundleId: string;
}

/** The key, team and bundle from the Worker's secrets, or null when pings for the app are off. */
export function apnsConfig(env: Env): ApnsConfig | null {
  const keyId = (env.APNS_KEY_ID ?? "").trim();
  const teamId = (env.APNS_TEAM_ID ?? "").trim();
  const privateKeyPem = (env.APNS_PRIVATE_KEY ?? "").trim();
  if (!/^[A-Z0-9]{10}$/.test(keyId) || !/^[A-Z0-9]{10}$/.test(teamId) || !privateKeyPem.includes("PRIVATE KEY")) {
    return null;
  }
  const bundleId = (env.APNS_BUNDLE_ID ?? "").trim() || DEFAULT_BUNDLE_ID;
  return { keyId, teamId, privateKeyPem, bundleId };
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemBody(pem: string): Uint8Array {
  const base64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** The provider token: header {alg ES256, kid}, claims {iss team, iat now}, signed with the .p8 key. */
export async function signApnsJwt(cfg: ApnsConfig, nowSeconds: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBody(cfg.privateKeyPem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({ alg: "ES256", kid: cfg.keyId })));
  const claims = b64url(enc.encode(JSON.stringify({ iss: cfg.teamId, iat: nowSeconds })));
  const unsigned = `${header}.${claims}`;
  // WebCrypto signs ECDSA as raw r||s (IEEE P1363), which is JOSE's ES256 format.
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned));
  return `${unsigned}.${b64url(new Uint8Array(sig))}`;
}

/** The JSON Apple delivers to the app: the alert, its buttons, and where a tap goes. */
export function apnsPayload(msg: PingMessage): Record<string, unknown> {
  return {
    aps: {
      alert: { title: msg.title, body: msg.body },
      sound: "default",
      category: msg.category,
      "thread-id": "coop",
      "interruption-level": msg.urgent ? "time-sensitive" : "active",
      "relevance-score": msg.urgent ? 1 : 0.4,
    },
    kind: msg.kind,
    url: msg.url,
  };
}

/** One send: which Apple server, the headers Apple requires, and the payload. */
export function apnsRequest(
  cfg: ApnsConfig,
  device: { token: string; env: ApnsEnv },
  msg: PingMessage,
  jwt: string,
  nowSeconds: number,
): { url: string; init: RequestInit } {
  return {
    url: `${HOSTS[device.env]}/3/device/${device.token}`,
    init: {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-topic": cfg.bundleId,
        "apns-push-type": "alert",
        "apns-priority": msg.urgent ? "10" : "5",
        "apns-expiration": String(nowSeconds + EXPIRE_AFTER_SECONDS),
        "apns-collapse-id": msg.collapseId,
        "content-type": "application/json",
      },
      body: JSON.stringify(apnsPayload(msg)),
    },
  };
}

/**
 * What Apple's answer means for the device list. A token Apple no longer
 * knows (410, or 400 BadDeviceToken / DeviceTokenNotForTopic) is "gone" and
 * the device is forgotten. A bad provider token (403) is our setup, never the
 * player's device, so it is "failed" and the device stays.
 */
export function apnsOutcome(status: number, reason: string | undefined): PushOutcome {
  if (status === 200) return "sent";
  if (status === 410) return "gone";
  if (status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic")) return "gone";
  return "failed";
}

let cachedJwt: { keyId: string; teamId: string; token: string; at: number } | null = null;

async function providerToken(cfg: ApnsConfig, nowSeconds: number): Promise<string> {
  if (
    cachedJwt &&
    cachedJwt.keyId === cfg.keyId &&
    cachedJwt.teamId === cfg.teamId &&
    nowSeconds - cachedJwt.at < JWT_REUSE_SECONDS
  ) {
    return cachedJwt.token;
  }
  const token = await signApnsJwt(cfg, nowSeconds);
  cachedJwt = { keyId: cfg.keyId, teamId: cfg.teamId, token, at: nowSeconds };
  return token;
}

/** Send one ping to the app on one device. */
export async function sendApns(
  env: Env,
  device: { token: string; env: ApnsEnv },
  msg: PingMessage,
): Promise<PushOutcome> {
  const cfg = apnsConfig(env);
  if (!cfg) return "disabled";
  const now = Math.floor(Date.now() / 1000);
  try {
    const { url, init } = apnsRequest(cfg, device, msg, await providerToken(cfg, now), now);
    const resp = await fetch(url, init);
    let reason: string | undefined;
    if (resp.status !== 200) {
      const body = (await resp.json().catch(() => null)) as { reason?: unknown } | null;
      reason = typeof body?.reason === "string" ? body.reason : undefined;
      // A rejected provider token is replaced on the next send.
      if (resp.status === 403) cachedJwt = null;
      console.warn(`[coop-play] apns status=${resp.status} reason=${reason ?? "-"} env=${device.env}`);
    }
    return apnsOutcome(resp.status, reason);
  } catch (err) {
    console.warn(`[coop-play] apns threw: ${(err as Error)?.message ?? err}`);
    return "failed";
  }
}
