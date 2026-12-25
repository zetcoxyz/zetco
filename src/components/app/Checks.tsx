"use client";

import { useState } from "react";
import { privateKeyToAddress } from "viem/accounts";
import { Kv } from "@/components/app/parts";
import { CHAIN, explorerAddress } from "@/config/brand";
import { ANNOUNCER, REGISTRY, USDG } from "@/config/chainfacts";
import { USDG_ABI } from "@/lib/abi";
import { explain, read, rpcCall } from "@/lib/client";
import { isMine, metaAddressOf, newKeys, oneTimeAddress, oneTimeKey, parseMeta, unhex } from "@/lib/stealth/scheme";

type Result = [string, string][];

/** Checks anyone can run on this page without a wallet. Nothing here is prepared: both read or calculate at the click. */
export function Checks() {
  const [math, setMath] = useState<Result | null>(null);
  const [chain, setChain] = useState<Result | { error: string } | "busy" | null>(null);

  function runMath() {
    const official = oneTimeAddress(parseMeta(metaAddressOf({ view: unhex("00".repeat(31) + "02"), spend: unhex("00".repeat(31) + "03") }))!, unhex("d952fe0740d9d14011fc8ead3ab7de3c739d3aa93ce9254c10b0134d80d26a30"), "xy");
    const keys = newKeys();
    const to = parseMeta(metaAddressOf(keys))!;
    const [a, b] = [oneTimeAddress(to), oneTimeAddress(to)];
    const mine = isMine(a, keys.view, to.spendPublic);
    const other = newKeys();
    const opens = mine !== null && privateKeyToAddress(oneTimeKey(keys, a.ephemeralPublicKey, mine)) === a.address;
    setMath([
      ["Published example of ERC-5564", official.address === "0xfEd69Df0a27F1daE0D7430EAd82aaEdfAD6332bb" && official.viewTag === 86 ? `Same result: ${official.address}` : "DIFFERENT RESULT"],
      ["Two payments to fresh keys", a.address !== b.address ? `Two addresses: ${a.address} and ${b.address}` : "SAME ADDRESS"],
      ["Owner finds and opens the first", opens ? "Yes" : "NO"],
      ["Other keys recognise it", isMine(a, other.view, unhex(metaAddressOf(other)).slice(0, 33)) === null ? "No, as intended" : "YES, WRONG"],
    ]);
  }

  async function runChain() {
    setChain("busy");
    try {
      const block = Number(BigInt(await rpcCall<string>("eth_blockNumber", [])));
      const [ann, reg] = [await rpcCall<string>("eth_getCode", [ANNOUNCER, "latest"]), await rpcCall<string>("eth_getCode", [REGISTRY, "latest"])];
      const nonce = await read<bigint>({ to: USDG, abi: USDG_ABI, fn: "nonces", args: [ANNOUNCER] });
      const size = (c: string) => (c.length > 2 ? `${((c.length - 2) / 2).toLocaleString("en-US")} bytes of code` : "NO CODE");
      setChain([
        ["Block", block.toLocaleString("en-US")],
        ["ERC-5564 announcer", size(ann)],
        ["ERC-6538 registry", size(reg)],
        ["USDG permits (EIP-2612)", nonce === 0n ? "Supported" : "Unexpected answer"],
      ]);
    } catch (e) {
      setChain({ error: explain(e) });
    }
  }

  return (
    <div className="zt-two">
      <section className="zt-panel" aria-label="Chain check">
        <h3>Ask the chain</h3>
        <div className="zt-form">
          <p>Reads the shared contracts ZETCO builds on, from your browser at a public RPC of {CHAIN.name}.</p>
          <div><button type="button" className="zt-btn line" onClick={runChain} disabled={chain === "busy"} data-testid="run-chain">{chain === "busy" ? "Reading" : "Read now"}</button></div>
          {chain && chain !== "busy" ? "error" in chain ? <p className="zt-say bad">{chain.error}</p> : <div data-testid="chain-result"><Kv rows={chain} /></div> : null}
          <p className="zt-small"><a className="zt-link" href={explorerAddress(ANNOUNCER)} target="_blank" rel="noreferrer">Announcer</a>{" "}<a className="zt-link" href={explorerAddress(REGISTRY)} target="_blank" rel="noreferrer">Registry</a>{" "}<a className="zt-link" href={explorerAddress(USDG)} target="_blank" rel="noreferrer">USDG</a></p>
        </div>
      </section>
      <section className="zt-panel" aria-label="Address check">
        <h3>Check the calculation</h3>
        <div className="zt-form">
          <p>Runs the same code as the payment pages: once with the example published next to the standard, once with new random keys that are thrown away.</p>
          <div><button type="button" className="zt-btn" onClick={runMath} data-testid="run-math">Run the check</button></div>
          {math ? <div data-testid="math-result"><Kv rows={math.map(([k, v]) => [k, <span key={k} className="zt-hash">{v}</span>])} /></div> : null}
        </div>
      </section>
    </div>
  );
}
