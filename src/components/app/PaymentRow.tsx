"use client";

import { useCallback, useEffect, useState } from "react";
import { Field, Kv, NeedWallet, TxNote } from "@/components/app/parts";
import { useTx, type TxState } from "@/components/app/useTx";
import { getAddress } from "viem";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explorerAddress, explorerTx } from "@/config/brand";
import { USDG } from "@/config/chainfacts";
import { explain } from "@/lib/client";
import { movedUsdg, permission, sendFromOneTime } from "@/lib/move";
import { balanceOf, paidSum, type Balance, type Found } from "@/lib/scan";
import { isPlainAccount, parseAccount, showAmount, type Asset } from "@/lib/stealth/link";
import { oneTimeKey, type Hex, type Keys } from "@/lib/stealth/scheme";

/** Shown when a typed or pasted address has no capital letters to check it by. */
export const PLAIN_HINT = "This spelling carries no check against typing mistakes. Compare every character.";

/** Below this an ETH balance only pays fees; the row then offers USDG first. */
const DUST = 1_000_000_000_000n;

export function PaymentRow({ f, keys, stop }: { f: Found; keys: Keys; stop: AbortSignal }) {
  const { address, refreshBalance } = useWallet();
  const tx = useTx();
  const [balance, setBalance] = useState<Balance | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [knows, setKnows] = useState(false);
  const [viaWallet, setViaWallet] = useState(false);
  const [local, setLocal] = useState<TxState>({ step: "idle" });

  const refresh = useCallback(() => balanceOf(f.address).then(setBalance).catch(() => setBalance(null)), [f.address]);
  useEffect(() => {
    const t = setTimeout(refresh, 0);
    return () => clearTimeout(t);
  }, [refresh]);

  const shown = getAddress(f.address); // the same spelling the payer sees
  const target = parseAccount(to);
  const same = target?.toLowerCase() === f.address.toLowerCase();
  const asset: Asset | null = !balance ? null : balance.usdg > 0n ? "USDG" : balance.eth > DUST ? "ETH" : null;
  const hasEth = (balance?.eth ?? 0n) > DUST;
  const ownFee = hasEth && !(viaWallet && asset === "USDG");
  const busy = tx.busy || local.step === "mining" || local.step === "sign";
  const amount = asset === "USDG" ? balance!.usdg : (balance?.eth ?? 0n);

  async function move(dest: Hex) {
    if (!asset) return;
    tx.setState({ step: "idle" });
    setLocal({ step: "mining" });
    let hash = "";
    try {
      await sendFromOneTime(oneTimeKey(keys, f.ephemeralPublicKey, f.form), asset, dest, amount, (h) => (hash = h), stop);
      setLocal({ step: "done", hash });
      setKnows(false);
    } catch (e) {
      setLocal({ step: "error", ...(hash ? { hash } : {}), message: explain(e) });
    }
    await refresh();
    refreshBalance();
  }

  async function collect() {
    if (!address) return;
    setLocal({ step: "idle" });
    try {
      const data = await permission(oneTimeKey(keys, f.ephemeralPublicKey, f.form), address as Hex, amount, stop);
      const sent = await tx.run(USDG, data);
      if (sent && !movedUsdg(sent.logs, f.address, address, amount)) tx.setState({ step: "error", hash: sent.hash, message: "The transaction went through but no USDG moved. Look at the balance and try again." });
    } catch (e) {
      tx.setState({ step: "error", message: explain(e) });
    }
    await refresh();
    refreshBalance();
  }

  const holds = balance ? [balance.usdg > 0n ? `${showAmount(balance.usdg, "USDG")} USDG` : "", balance.eth > 0n ? `${showAmount(balance.eth, "ETH")} ETH` : ""].filter(Boolean).join(" + ") || "No ETH or USDG" : "Reading the balance";
  const paid = paidSum(f);
  const amountText = paid ? [paid.usdg ? `${showAmount(paid.usdg, "USDG")} USDG` : "", paid.eth ? `${showAmount(paid.eth, "ETH")} ETH` : ""].filter(Boolean).join(" + ") : "";
  const zero = balance !== null && balance.eth === 0n && balance.usdg === 0n;
  return (
    <article className="border border-line p-4" data-testid="payment" data-address={shown}>
      <Kv rows={[
        ["Holds now", <strong key="h" className="font-serif text-[22px] font-normal" data-testid="holds">{holds}</strong>],
        ["Address", <a key="a" className="zt-hash zt-link" href={explorerAddress(f.address)} target="_blank" rel="noreferrer">{shown}</a>],
        ["Paid", paid ? <span key="p" data-testid="paid">{amountText}{paid.times > 1 ? ` in ${paid.times} payments, the last in` : ","} <a className="zt-link" href={explorerTx(paid.tx)} target="_blank" rel="noreferrer">block {paid.block.toLocaleString("en-US")}</a></span> : <span key="p" data-testid="paid">Not through ZETCO. Anybody can write such a note, so only the balance counts. First seen in <a className="zt-link" href={explorerTx(f.tx)} target="_blank" rel="noreferrer">block {f.block.toLocaleString("en-US")}</a></span>],
      ]} />
      {zero ? <p className="zt-small mt-3" data-testid="empty-note">{paid ? "What was paid here has left this address." : "This note points to an address without ETH or USDG. It is not a sign that money was here or was taken. Other coins are not shown."}</p> : null}
      {asset ? (
        <div className="zt-form mt-4">
          {!open ? <div><button type="button" className="zt-btn mini" onClick={() => setOpen(true)} data-testid="move-open">Move {asset}</button></div> : ownFee ? (
            <>
              <Field id={`to-${f.address}`} hint={isPlainAccount(to) ? PLAIN_HINT : undefined} label="Destination on Robinhood Chain" className="mono" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" bad={(to !== "" && !target && "This is not a valid address.") || (same && "This is the address the money is in.")} data-testid="move-to" />
              {address ? <div><button type="button" className="zt-btn line mini" onClick={() => setTo(address)} data-testid="use-wallet">Use my connected wallet</button></div> : null}
              <label className="zt-check"><input type="checkbox" checked={knows} onChange={(e) => setKnows(e.target.checked)} data-testid="move-knows" /><span>I know this links the one-time address and the destination in public.</span></label>
              <div><button type="button" className="zt-btn" disabled={!target || same || !knows || busy} onClick={() => target && move(target)} data-testid="move-send">Move {asset === "ETH" ? "all ETH, minus the fee" : `${showAmount(amount, asset)} ${asset}`}</button></div>
              <p>The one-time address signs here and pays the network fee itself. No wallet needs to open.</p>
            </>
          ) : (
            <NeedWallet why="The wallet that receives the USDG can send the transfer and pay the network fee, so the one-time address needs no ETH. Connect that wallet.">
              <div className="zt-form">
                <p>The one-time address signs a permission here. Your connected wallet collects the USDG and pays the fee. The USDG goes to <span className="zt-hash">{address}</span></p>
                <label className="zt-check"><input type="checkbox" checked={knows} onChange={(e) => setKnows(e.target.checked)} data-testid="move-knows" /><span>I know this links the one-time address and my wallet in public.</span></label>
                <div><button type="button" className="zt-btn" disabled={!knows || busy} onClick={collect} data-testid="collect">Collect {showAmount(amount, "USDG")} USDG</button></div>
              </div>
            </NeedWallet>
          )}
          {open && hasEth && asset === "USDG" ? <label className="zt-check"><input type="checkbox" checked={viaWallet} onChange={(e) => setViaWallet(e.target.checked)} data-testid="via-wallet" /><span>Let my connected wallet collect the USDG and pay the fee instead.</span></label> : null}
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 empty:hidden">
        <TxNote state={local} done="Moved." id="move-note" />
        <TxNote state={tx.state} done="Collected." id="collect-note" />
      </div>
    </article>
  );
}
