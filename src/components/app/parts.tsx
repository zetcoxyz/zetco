"use client";

import { useEffect, useMemo, useState } from "react";
import { renderSVG } from "uqr";
import { explorerTx } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import type { TxState } from "@/components/app/useTx";
import type { Asset } from "@/lib/stealth/link";
import { groups } from "@/lib/stealth/link";

export function TxNote({ state, done, id = "tx-note" }: { state: TxState; done?: string; id?: string }) {
  if (state.step === "idle") return null;
  const text = { idle: "", sign: "Sign the permission in your wallet. It moves nothing by itself.", wallet: "Confirm in your wallet.", mining: "Sent. Waiting for the network.", done: done ?? "Done.", error: state.message ?? "That did not work." }[state.step];
  return (
    <p role="status" className={`zt-say ${state.step === "error" ? "bad" : ""}`} data-testid={id} data-step={state.step}>
      {text}
      {state.hash ? <>{" "}<a className="zt-link" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">View transaction</a></> : null}
    </p>
  );
}

/** Shows children only with a wallet on the right network; otherwise the one button that gets there. */
export function NeedWallet({ why, children }: { why: string; children: React.ReactNode }) {
  const { address, onChain, switchNetwork, switching } = useWallet();
  const { open } = useWalletModal();
  if (!address) return <div className="grid justify-items-start gap-3"><p>{why}</p><button type="button" className="zt-btn" onClick={open} data-testid="connect-here">Connect wallet</button></div>;
  if (!onChain) return <div className="grid justify-items-start gap-3"><p>Your wallet is on another network.</p><button type="button" className="zt-btn" onClick={switchNetwork} disabled={switching}>Switch to Robinhood Chain</button></div>;
  return <>{children}</>;
}

/** Current time in seconds, ticking. 0 on the server. */
export function useNow(every = 1000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const f = () => setNow(Math.floor(Date.now() / 1000));
    const t = setInterval(f, every);
    const first = setTimeout(f, 0);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, [every]);
  return now;
}

export const NotDeployed = ({ what }: { what: string }) => <p className="zt-say" data-testid="not-deployed"><b>Not open yet.</b> {what}</p>;

/** A long value in groups of four, complete at every width. */
export const Groups = ({ value, testid }: { value: string; testid?: string }) => (
  <span className="zt-groups" data-testid={testid} data-value={value}>
    {value.startsWith("0x") ? <span>0x</span> : null}
    {groups(value).map((g, i) => <span key={i}>{g}</span>)}
  </span>
);

/** The QR code is drawn in the browser; its content goes nowhere. */
export function Qr({ text, label }: { text: string; label: string }) {
  const html = useMemo(() => renderSVG(text, { ecc: "M", border: 1, blackColor: "#17191d", whiteColor: "#fff" }), [text]);
  return <div className="zt-qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function AssetPick({ value, onChange, label = "Coin" }: { value: Asset; onChange: (a: Asset) => void; label?: string }) {
  return (
    <div className="zt-field">
      <span className="lab">{label}</span>
      <div className="zt-seg" role="group" aria-label={label}>
        {(["ETH", "USDG"] as const).map((a) => <button key={a} type="button" aria-pressed={value === a} onClick={() => onChange(a)} data-testid={`asset-${a}`}>{a}</button>)}
      </div>
    </div>
  );
}

export function Field({ id, label, hint, bad, ...input }: { id: string; label: string; hint?: string; bad?: string | false } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="zt-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-invalid={bad ? true : undefined} aria-describedby={hint || bad ? `${id}-hint` : undefined} {...input} />
      {hint || bad ? <small id={`${id}-hint`} className={bad ? "bad" : ""}>{bad || hint}</small> : null}
    </div>
  );
}

export const Kv = ({ rows }: { rows: [string, React.ReactNode][] }) => <dl className="zt-kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
