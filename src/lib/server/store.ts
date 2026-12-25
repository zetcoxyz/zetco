import "server-only";
import { createClient } from "redis";

/*
 * Storage for rate limits (the RPC relay budget).
 *
 * Production uses Redis, configured with one of
 *   KV_REDIS_URL or REDIS_URL           a redis:// or rediss:// connection URL
 *                                       (Vercel's Redis integration), or
 *   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN, or
 *   KV_REST_API_URL + KV_REST_API_TOKEN (Upstash over its REST API).
 * Every key is prefixed with "zetco:" (or STORE_KEY_PREFIX when set), so several
 * projects can share one Redis and a per-project Redis user (ACL ~zetco:*) can be
 * limited to its own keys.
 *
 * Without those there is no store: the rate limiter keeps per-instance counters in memory
 * (see src/lib/ratelimit.ts), which is enough for a local run and a single region.
 */

export type Store = {
  /** Adds `by` to a counter that expires `ttl` seconds after it was created. */
  incrByEx(key: string, by: number, ttl: number): Promise<number>;
};

function restConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

function redisStore(config: { url: string; token: string }): Store {
  const run = async <T>(...commands: (string | number)[][]): Promise<T[]> => {
    const res = await fetch(`${config.url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify(commands.map((c) => c.map(String))),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Redis ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: string }[];
    return body.map((entry) => {
      if (entry.error) throw new Error(entry.error);
      return entry.result as T;
    });
  };
  return {
    incrByEx: async (key, by, ttl) => Number((await run<number>(["INCRBY", key, Math.trunc(by)], ["EXPIRE", key, ttl, "NX"]))[0]),
  };
}

type RedisClient = ReturnType<typeof createClient>;
// One connection and one store per server process, reused across requests and shared by every bundle (globalThis).
const g = globalThis as typeof globalThis & { __zetcoStore?: { connecting: Promise<RedisClient> | null; cached: Store | null | undefined } };
const S = (g.__zetcoStore ??= { connecting: null, cached: undefined });

function tcpStore(url: string): Store {
  const client = () => {
    S.connecting ??= createClient({ url, socket: { connectTimeout: 5000 } })
      .on("error", () => {
        // Reported per command; a broken socket reconnects on the next call.
      })
      .connect() as Promise<RedisClient>;
    S.connecting.catch(() => {
      S.connecting = null;
    });
    return S.connecting;
  };
  return {
    incrByEx: async (key, by, ttl) => {
      const [n] = (await (await client()).multi().incrBy(key, Math.trunc(by)).expire(key, ttl, "NX").exec()) as unknown as [number];
      return Number(n);
    },
  };
}

const KEY_PREFIX = process.env.STORE_KEY_PREFIX || "zetco:";

/** Puts the project prefix in front of every key the site touches. */
const prefixed = (store: Store, prefix: string): Store => ({ incrByEx: (key, by, ttl) => store.incrByEx(`${prefix}${key}`, by, ttl) });

type Chosen = { kind: "tcp"; url: string } | { kind: "rest"; url: string; token: string };

/** Which store the environment names. The one place that decides, so the store and its credential cannot disagree. */
function chosen(): Chosen | null {
  const tcp = process.env.KV_REDIS_URL || process.env.REDIS_URL;
  if (tcp) return { kind: "tcp", url: tcp };
  const rest = restConfig();
  return rest ? { kind: "rest", ...rest } : null;
}

/**
 * The credential of the store in use (its connection URL or its REST token), or null without a store. Every instance on the same
 * store gets the same value. Server only: use it to key a hash, never print or return it.
 */
export function storeCredential(): string | null {
  const c = chosen();
  return c && (c.kind === "tcp" ? c.url : c.token);
}

/** The configured store, or null when no Redis is configured. */
export function getStore(): Store | null {
  if (S.cached !== undefined) return S.cached;
  const c = chosen();
  S.cached = c && prefixed(c.kind === "tcp" ? tcpStore(c.url) : redisStore(c), KEY_PREFIX);
  return S.cached;
}
