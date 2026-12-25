"use client";

import { useRef, useState } from "react";
import { Field, Groups, Kv, NotDeployed } from "@/components/app/parts";
import { payLive, safeLive } from "@/config/contracts";
import { explain } from "@/lib/client";
import { makeLink, parseAmount, readLink, showAmount } from "@/lib/stealth/link";
import { checksummed, metaAddressOf, newKeys, type Keys } from "@/lib/stealth/scheme";
import { SAFE_TRIAL, tryKeys, tryPayment, trySafe, type FindTrial, type PayTrial, type SafeTrial } from "@/lib/trial";

const NOTE = "Simulation, do not pay";
const eth = (v: bigint) => `${showAmount(v, "ETH")} ETH`;
type Run<T> = { busy: boolean; error: string; got: T | null };
const idle = { busy: false, error: "", got: null };

/** The whole way of a payment, and a Safe that refuses, without a wallet. The keys live in this component only. */
export function Trial() {
  const [keys, setKeys] = useState<Keys | null>(null);
  const [amount, setAmount] = useState("0.01");
  const [paid, setPaid] = useState<Run<PayTrial>>(idle);
  const [found, setFound] = useState<{ yours: FindTrial; others: FindTrial } | null>(null);
  const [safe, setSafe] = useState<Run<SafeTrial>>(idle);
  // An answer for keys or an amount that are no longer on the page must not be shown.
  const turn = useRef(0);

  const forgetPayment = () => {
    turn.current++;
    setPaid(idle);
    setFound(null);
  };
  const units = parseAmount(amount, "ETH");
  const meta = keys && metaAddressOf(keys);
  const link = meta && units ? makeLink(window.location.origin, { meta, asset: "ETH", amount: units, note: NOTE }) : "";
  // The payer knows only what the link says, so it is read back the way /pay reads it.
  const bill = link ? readLink(link.slice(link.indexOf("#"))) : null;
  const ready = bill && !("error" in bill) && bill.amount !== null ? { ...bill, amount: bill.amount } : null;

  async function pay() {
    if (!ready) return;
    forgetPayment();
    const mine = turn.current;
    setPaid({ ...idle, busy: true });
    try {
      const got = await tryPayment(ready);
      if (mine === turn.current) setPaid({ ...idle, got });
    } catch (e) {
      if (mine === turn.current) setPaid({ ...idle, error: explain(e) });
    }
  }
  async function runSafe() {
    setSafe({ ...idle, busy: true });
    try {
      setSafe({ ...idle, got: await trySafe() });
    } catch (e) {
      setSafe({ ...idle, error: explain(e) });
    }
  }

  const p = paid.got;
  const arrived = p !== null && p.ok && ready !== null && p.after - p.before === ready.amount;
  const s = safe.got;
  if (!payLive() || !safeLive()) return <NotDeployed what="The simulation asks the deployed contracts, and they are not deployed yet." />;
  return (
    <div className="grid grid-cols-1 gap-8" data-testid="trial">
      <p className="zt-say"><b>This is a simulation.</b> A public RPC of Robinhood Chain works out what the deployed contracts would do. Nothing is sent, and nothing is stored on the chain. The ETH is made up. The keys are thrown away when you leave this page, so do not use them for real money.</p>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
        <section className="zt-panel" aria-label="Step 1, ask">
          <h3>1. Ask for a payment</h3>
          <div className="zt-form">
            <Field id="trial-amount" label="Amount in ETH, made up" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); forgetPayment(); }} bad={!units && "This amount cannot be read."} data-testid="trial-amount" />
            <div><button type="button" className={`zt-btn ${keys ? "line" : ""}`} onClick={() => { forgetPayment(); setKeys(newKeys()); }} data-testid="trial-keys">{keys ? "Throw away and make new keys" : "Make throwaway keys"}</button></div>
            {meta ? (
              <>
                <p className="zt-say bad"><b>Do not use for real money.</b> Nobody can open this address once you leave the page.</p>
                <div className="zt-field"><span className="lab">Payment address</span><Groups value={checksummed(meta)} testid="trial-meta" /></div>
                {link ? <div className="zt-field"><span className="lab">Payment link</span><span className="zt-hash" data-testid="trial-link">{link}</span></div> : null}
              </>
            ) : <p>Your browser makes a spending key and a viewing key, with the same code as Get paid. They are not saved.</p>}
          </div>
        </section>
        <section className="zt-panel" aria-label="Step 2, pay">
          <h3>2. Play the payer</h3>
          <div className="zt-form">
            {ready ? <Kv rows={[["The link says", <span key="a" data-testid="trial-bill">{eth(ready.amount)}, &quot;{ready.note}&quot;</span>], ["Recipient", <span key="r" className="zt-hash">{`${checksummed(ready.meta).slice(0, 14)}…${checksummed(ready.meta).slice(-8)}`}</span>]]} /> : <p>First make the keys. The payer then sees what your link says.</p>}
            <div><button type="button" className="zt-btn" onClick={pay} disabled={!ready || paid.busy} data-testid="trial-pay">{paid.busy ? "Asking the contract" : "Simulate the payment"}</button></div>
            {paid.error ? <p className="zt-say bad" role="alert" data-testid="trial-pay-error">No answer, so nothing is shown. Try again in a minute. {paid.error}</p> : null}
            {p ? (
              <div data-testid="trial-paid" data-ok={arrived}>
                <Kv rows={[
                  ["One-time address, new for this payment", <span key="o" className="zt-hash" data-testid="trial-address">{p.address}</span>],
                  ["ZetcoPay on the chain", p.ok ? "Would accept this payment" : `Would refuse it: ${p.refusal}`],
                  ["ETH at that address", `${eth(p.before)} before, ${eth(p.after)} after`],
                  ["Note beside the money", p.note ? "Written, for everyone to read" : "MISSING"],
                  ["Gas", p.gas.toLocaleString("en-US")],
                ]} />
              </div>
            ) : null}
          </div>
        </section>
        <section className="zt-panel" aria-label="Step 3, find">
          <h3>3. Find it with your key</h3>
          <div className="zt-form">
            <p>{p?.note ? "Your viewing key now tries the note, and so does a second set of new keys." : "After the payment, your viewing key looks for the note it left."}</p>
            <div><button type="button" className="zt-btn" disabled={!keys || !p?.note} onClick={() => keys && p?.note && setFound({ yours: tryKeys(keys, p.note), others: tryKeys(newKeys(), p.note) })} data-testid="trial-find">Look for the payment</button></div>
            {found ? (
              <div data-testid="trial-found">
                <Kv rows={[
                  ["Your keys", <span key="y" data-testid="trial-yours">{found.yours.mine ? `Found ${eth(found.yours.amount)}` : "FOUND NOTHING"}</span>],
                  ["Your key opens the address", <span key="o" data-testid="trial-opens">{found.yours.opens ? "Yes" : "NO"}</span>],
                  ["Other keys", <span key="n" data-testid="trial-others">{found.others.mine ? "FOUND IT, WRONG" : "Found nothing, as intended"}</span>],
                ]} />
              </div>
            ) : null}
          </div>
        </section>
        <section className="zt-panel" aria-label="Step 4, a refused withdrawal">
          <h3>4. Watch a Safe refuse</h3>
          <div className="zt-form">
            <p>A made-up owner puts {eth(SAFE_TRIAL.deposit)} into a new Safe, asks for {eth(SAFE_TRIAL.ask)}, and tries to take it one second before the 24 hours are over. This step needs none of the others.</p>
            <div><button type="button" className="zt-btn" onClick={runSafe} disabled={safe.busy} data-testid="trial-safe">{safe.busy ? "Asking the contract" : "Simulate the withdrawal"}</button></div>
            {safe.error ? <p className="zt-say bad" role="alert" data-testid="trial-safe-error">No answer, so nothing is shown. Try again in a minute. {safe.error}</p> : null}
            {s ? (
              <div data-testid="trial-safe-result">
                <Kv rows={[
                  ["One second too early", <span key="e" data-testid="trial-early" data-refused={!s.early.ok}>{s.early.ok ? "PAID OUT, WRONG" : `Refused: ${s.early.refusal}`}</span>],
                  ["After 24 hours", <span key="l" data-testid="trial-late">{s.late.ok ? `Paid out ${eth(s.received)}` : `REFUSED: ${s.late.refusal}`}</span>],
                  ["Left in the Safe", eth(s.left)],
                ]} />
              </div>
            ) : null}
          </div>
        </section>
      </div>
      <p className="zt-small">Not shown here: a wallet, a signature, a real fee and USDG. The RPC sees the made-up addresses and your IP address.</p>
    </div>
  );
}
