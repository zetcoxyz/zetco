import "server-only";
import { readCappedResponse } from "@/lib/server/capped";
import { endpoints, isLocal } from "@/lib/feeds/endpoints";
import { GENERIC_REFUSAL, upstreamError } from "@/lib/feeds/rpc-errors";

/*
 * JSON-RPC reads from the server against Robinhood Chain. The configured endpoint is tried first,
 * then the public fallbacks. Reads only: nothing here signs or sends a transaction.
 *
 * Error rule (the browser sees these through /api/rpc): only a real revert (code 3 or a "revert" message) is passed on, with its
 * revert data (fixed message, validated hex). Any other upstream error is reported with a fixed message, never the node's own
 * words, which can carry the provider URL or key. See rpc-errors.ts.
 */

export class RpcError extends Error {
  constructor(message: string, readonly revert = false, readonly data: string | null = null, readonly status = 0, readonly final = false) {
    super(message);
  }
}

const timeoutFor = (url: string, live: number) => (isLocal(url) ? 45_000 : live);
const BUSY_RETRIES = [500, 1500, 3500];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const MAX_RESPONSE_BYTES = 2_000_000;
let preferred = 0;

/** Most upstream requests one call to rpc() or rpcBatch() may cause, retries and other endpoints together. */
export const MAX_ATTEMPTS = 5;

/**
 * A JSON-RPC answer whose error is a rate limit (code 429 or "too many requests"). A revert is an answer of a contract, which may
 * write any text into it, so it never counts as busy: code 3, revert data, or a message that starts with "execution reverted".
 */
export function isBusyBody(body: unknown): boolean {
  const e = (body as { error?: { code?: number; message?: string; data?: unknown } } | null)?.error;
  if (!e || e.code === 3 || (typeof e.data === "string" && /^0x/i.test(e.data)) || /^\s*execution reverted/i.test(e.message ?? "")) return false;
  return Boolean((e.code === 429 || /too many requests|rate limit/i.test(e.message ?? "")));
}

async function post(url: string, body: unknown, maxBytes = MAX_RESPONSE_BYTES) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutFor(url, 9_000));
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: ctrl.signal });
    if (!res.ok || !res.body) {
      if (res.body) await res.body.cancel().catch(() => undefined);
      throw new RpcError(`RPC HTTP ${res.status}`, false, null, res.status);
    }
    const text = await readCappedResponse(res, maxBytes);
    if (text === null) {
      ctrl.abort();
      throw new RpcError("Upstream response too large.", false, null, 0, true);
    }
    const parsed = JSON.parse(text);
    if (isBusyBody(parsed)) throw new RpcError("RPC 429", false, null, 429);
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

/** Repeats a busy answer, but always leaves one attempt for each endpoint that was not asked yet (`others`). */
async function postPatient(url: string, body: unknown, budget: { left: number }, others: number, maxBytes?: number) {
  for (let k = 0; ; k++) {
    budget.left--;
    try {
      return await post(url, body, maxBytes);
    } catch (e) {
      if (!(e instanceof RpcError && e.status === 429) || k >= BUSY_RETRIES.length || budget.left <= others) throw e;
      await sleep(BUSY_RETRIES[k] + Math.floor(Math.random() * 200));
    }
  }
}

export async function rpc<T>(method: string, params: unknown[], maxBytes?: number): Promise<T> {
  // Only the first endpoint keeps every old log; the others can answer with an empty list, which would hide payments.
  const list = method === "eth_getLogs" ? endpoints().slice(0, 1) : endpoints();
  const start = method === "eth_getLogs" ? 0 : preferred;
  const budget = { left: MAX_ATTEMPTS };
  let last: unknown;
  for (let n = 0; n < list.length && budget.left > 0; n++) {
    const i = (start + n) % list.length;
    try {
      const body = (await postPatient(list[i], { jsonrpc: "2.0", id: 1, method, params }, budget, list.length - n - 1, maxBytes)) as {
        result?: T;
        error?: { message?: string; code?: number; data?: unknown };
      };
      if (body.error) throw upstreamError(body.error, RpcError, method);
      if (method !== "eth_getLogs") preferred = i;
      return body.result as T;
    } catch (error) {
      if (error instanceof RpcError && (error.revert || error.final)) throw error;
      last = error;
    }
  }
  throw last instanceof RpcError && last.message === GENERIC_REFUSAL ? last : new RpcError(GENERIC_REFUSAL);
}

export async function rpcBatch<T>(calls: { method: string; params: unknown[] }[]): Promise<(T | null)[]> {
  if (calls.length === 0) return [];
  const list = endpoints();
  const budget = { left: MAX_ATTEMPTS };
  let last: unknown;
  for (let n = 0; n < list.length && budget.left > 0; n++) {
    const i = (preferred + n) % list.length;
    try {
      const body = (await postPatient(list[i], calls.map((c, id) => ({ jsonrpc: "2.0", id, ...c })), budget, list.length - n - 1)) as { id: number; result?: T; error?: unknown }[];
      if (!Array.isArray(body)) throw new RpcError("batch unsupported");
      preferred = i;
      const out: (T | null)[] = calls.map(() => null);
      for (const entry of body) if (typeof entry.id === "number" && !entry.error && entry.result !== undefined) out[entry.id] = entry.result;
      return out;
    } catch (error) {
      last = error;
    }
  }
  void last;
  throw new RpcError(GENERIC_REFUSAL);
}
