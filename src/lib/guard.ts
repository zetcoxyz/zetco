import { NextResponse } from "next/server";
import type { Store } from "@/lib/server/store";
import { clientIp, trustsProxyHeaders } from "@/lib/netkey";
import { spend, type SpendOptions } from "@/lib/ratelimit";

export { clientIp };

/*
 * Request guards shared by the API routes: a hard cap on body size and
 * fixed-window rate limits keyed on the caller's IP.
 */

/**
 * Reads the body as text but stops at `max` bytes: a chunked body has no
 * content-length, so request.text() alone would buffer whatever is sent.
 * Returns null when the body is larger than `max`.
 */
export async function readCapped(request: Request, max: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/**
 * True when the caller is still within `max` requests per `windowSec` for
 * every given key. Each key counts separately.
 */
export async function allow(store: Store | null, bucket: string, keys: string[], max: number, windowSec: number, opts: SpendOptions = {}) {
  // spend() falls back to an in-process counter when the store fails: never open.
  const results = await Promise.all(keys.map((k) => spend(store, bucket, k, 1, max, windowSec, opts)));
  return results.every(Boolean);
}

/** True when forwarded headers are believed (see netkey.ts). */
const trustedIp = trustsProxyHeaders();

/**
 * Limit for endpoints open to signed-out callers. With a trusted IP the
 * per-IP limit is enough, together with the wider one of its /24 or /48, so
 * changing the address inside one block does not get past it. Without one (self-hosted, no proxy) a forged header
 * would give every request a fresh IP, so a site-wide ceiling applies too.
 * That ceiling is shared by everyone, so it is not used where the IP can be
 * trusted: one caller must not be able to lock everyone else out.
 */
export async function allowPublic(store: Store | null, request: Request, bucket: string, perIp: number, site: number) {
  if (!(await allow(store, bucket, [clientIp(request)], perIp, 60, { aggregate: true }))) return false;
  return trustedIp || allow(store, `${bucket}:site`, ["all"], site, 60);
}

export const tooMany = () => NextResponse.json({ error: "Too many requests. Slow down a little." }, { status: 429 });
