"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { encodeFunctionData, parseSignature } from "viem";
import { AssetPick, Field, Groups, Kv, NeedWallet, NotDeployed, TxNote } from "@/components/app/parts";
import { useTx } from "@/components/app/useTx";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explorerAddress } from "@/config/brand";
import { REGISTRY, USDG } from "@/config/chainfacts";
import { GAS_MONEY_WEI, PAY_ADDRESS, payLive } from "@/config/contracts";
import { REGISTRY_ABI, USDG_ABI } from "@/lib/abi";
import { explain, read, rpcCall } from "@/lib/client";
import { callPay, movedUsdg, payEthData, permitMessage, tagHex } from "@/lib/move";
import { DECIMALS, parseAccount, parseAmount, pastedLink, readLink, showAmount, type Asset } from "@/lib/stealth/link";
import { checksummed, metaUri, oneTimeAddress, parseMeta, type Hex } from "@/lib/stealth/scheme";

type Bill = { meta: Hex; asset: Asset; amount: bigint; note: string; account?: Hex; /** False: a wrong character would go unnoticed, so the payer has to confirm. */ sure: boolean };

export function PayApp() {
  const { address, signTypedData, refreshBalance } = useWallet();
  const tx = useTx();
  const [to, setTo] = useState("");
  const [asset, setAsset] = useState<Asset>("USDG");
  const [amount, setAmount] = useState("");
  const [fromLink, setFromLink] = useState<{ note: string; fixed: boolean } | null>(null);
  const [linkError, setLinkError] = useState("");
  const [bill, setBill] = useState<Bill | null>(null);
  const [error, setError] = useState("");
  const [looking, setLooking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [compared, setCompared] = useState(false);
  const [gasMoney, setGasMoney] = useState(true);
  const [noPermit, setNoPermit] = useState(false);
  const [receipt, setReceipt] = useState<{ address: string; hash: string } | null>(null);

  // Counts what the form was asked for. An answer that belongs to an earlier question must not replace the bill on the page.
  const turn = useRef(0);

  // The part behind the # is read here, in the browser, and nowhere else.
  const open = useCallback((fragment: string) => {
    const r = readLink(fragment);
    turn.current++;
    setLinkError("");
    setBill(null);
    setReceipt(null);
    setChecked(false);
    setCompared(false);
    if (!r) return setFromLink(null);
    if ("error" in r) {
      setFromLink(null);
      setTo("");
      setAmount("");
      return setLinkError(r.error);
    }
    // An address that came without a check is shown without one, so editing the form cannot make it look checked.
    setTo(r.addressChecked ? metaUri(r.meta) : r.meta);
    setAsset(r.asset);
    setAmount(r.amount === null ? "" : showAmount(r.amount, r.asset));
    setFromLink({ note: r.note, fixed: r.amount !== null });
    if (r.amount !== null) setBill({ meta: r.meta, asset: r.asset, amount: r.amount, note: r.note, sure: r.checked });
  }, []);
  useEffect(() => {
    const load = () => open(window.location.hash);
    const first = setTimeout(load, 0);
    window.addEventListener("hashchange", load);
    return () => {
      clearTimeout(first);
      window.removeEventListener("hashchange", load);
    };
  }, [open]);

  async function review(e: React.FormEvent) {
    e.preventDefault();
    const mine = ++turn.current;
    setError("");
    tx.setState({ step: "idle" });
    const units = parseAmount(amount, asset);
    if (units === null) return setError(`Enter an amount with at most ${DECIMALS[asset]} decimals.`);
    const direct = parseMeta(to);
    const next = { asset, amount: units, note: fromLink?.note ?? "" };
    setChecked(false);
    setCompared(false);
    if (direct) return setBill({ ...next, meta: direct.meta, sure: direct.checked });
    const account = parseAccount(to);
    if (!account) return setError("This is not a payment address, or a character in it is wrong. Copy it again. It starts with st:robinhoodchain: or is a wallet address.");
    setLooking(true);
    try {
      const raw = await read<Hex>({ to: REGISTRY, abi: REGISTRY_ABI, fn: "stealthMetaAddressOf", args: [account, 1n] });
      if (mine !== turn.current) return;
      const found = parseMeta(raw);
      if (!found) return setError("This wallet has not registered a payment address, so it cannot be paid this way. Ask for a payment link.");
      setBill({ ...next, meta: found.meta, account, sure: true });
    } catch (err) {
      if (mine === turn.current) setError(explain(err));
    } finally {
      setLooking(false);
    }
  }

  async function pay() {
    if (!bill || !address || !payLive() || !checked || (!bill.sure && !compared)) return;
    const one = oneTimeAddress(parseMeta(bill.meta)!);
    const mine = turn.current;
    const base = [one.ephemeralPublicKey, tagHex(one.viewTag)];
    const extra = gasMoney ? GAS_MONEY_WEI : 0n;
    let sent;
    if (bill.asset === "ETH") sent = await tx.run(PAY_ADDRESS, payEthData(one), bill.amount);
    else {
      try {
        tx.setState({ step: "sign" });
        const [held, allowed] = await Promise.all([
          read<bigint>({ to: USDG, abi: USDG_ABI, fn: "balanceOf", args: [address] }),
          read<bigint>({ to: USDG, abi: USDG_ABI, fn: "allowance", args: [address, PAY_ADDRESS] }),
        ]);
        if (mine !== turn.current) return tx.setState({ step: "idle" }); // another bill is on the page now
        if (held < bill.amount) return tx.setState({ step: "error", message: `This wallet holds ${showAmount(held, "USDG")} USDG, less than the payment.` });
        if (allowed >= bill.amount) sent = await tx.run(PAY_ADDRESS, callPay("payUSDG", [one.address, bill.amount, ...base]), extra);
        else if (noPermit) {
          if (!(await tx.run(USDG, encodeFunctionData({ abi: USDG_ABI, functionName: "approve", args: [PAY_ADDRESS, bill.amount] } as never)))) return;
          sent = await tx.run(PAY_ADDRESS, callPay("payUSDG", [one.address, bill.amount, ...base]), extra);
        } else {
          const [nonce, block] = [await read<bigint>({ to: USDG, abi: USDG_ABI, fn: "nonces", args: [address] }), await rpcCall<{ timestamp: string }>("eth_getBlockByNumber", ["latest", false])];
          if (mine !== turn.current) return tx.setState({ step: "idle" });
          const deadline = BigInt(block.timestamp) + 1_200n;
          const { r, s, v, yParity } = parseSignature((await signTypedData(permitMessage(address, PAY_ADDRESS, bill.amount, nonce, deadline))) as Hex);
          sent = await tx.run(PAY_ADDRESS, callPay("payUSDGWithPermit", [one.address, bill.amount, ...base, deadline, Number(v ?? BigInt(yParity + 27)), r, s]), extra);
        }
      } catch (e) {
        return tx.setState({ step: "error", message: explain(e) });
      }
      if (sent && !movedUsdg(sent.logs, address, one.address, bill.amount)) return tx.setState({ step: "error", hash: sent.hash, message: "The transaction went through but no USDG moved." });
    }
    if (sent) {
      setReceipt({ address: one.address, hash: sent.hash });
      setChecked(false);
      refreshBalance();
    }
  }

  return (
    <div className="zt-two">
      <section className="zt-panel" aria-label="Payment details">
        <h3>Whom and how much</h3>
        <form className="zt-form" onSubmit={review}>
          {linkError ? <p className="zt-say bad" role="alert" data-testid="link-error">{linkError}</p> : null}
          <Field id="pay-to" label="Payment address or wallet address" className="mono" value={to} onChange={(e) => { const link = pastedLink(e.target.value); if (link) return open(link); setTo(e.target.value); setBill(null); setFromLink(null); }} placeholder="st:robinhoodchain:0x…" hint="You can also paste a whole payment link. A wallet address works only if its owner registered a payment address." data-testid="pay-to" />
          <AssetPick value={asset} onChange={(a) => { setAsset(a); setBill(null); }} />
          <Field id="pay-amount" label={`Amount in ${asset}`} inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setBill(null); }} placeholder="0.00" data-testid="pay-amount" />
          {error ? <p className="zt-say bad" role="alert" data-testid="pay-error">{error}</p> : null}
          <button type="submit" className="zt-btn line" disabled={looking} data-testid="pay-review">{looking ? "Looking up the registry" : "Review the payment"}</button>
        </form>
      </section>

      <section className="zt-panel" aria-label="Review and pay" data-testid="pay-panel">
        <h3>Check, then pay</h3>
        {!payLive() ? <div className="mb-5"><NotDeployed what="The payment contract is not deployed yet, so nothing can be paid here today. You can still check a link." /></div> : null}
        {!bill ? <div className="grid gap-3" data-testid="no-bill"><p>Open a payment link, or fill in the form. The full recipient and amount appear here before your wallet opens.</p><p className="zt-small">Did a link bring you here and the form is empty? Your wallet app left out the part after the # sign. Paste the whole link into the address field of the form.</p></div> : (
          <div className="zt-form">
            <Kv rows={[
              ["Amount", <strong key="a" className="font-serif text-[30px] font-normal" data-testid="bill-amount">{showAmount(bill.amount, bill.asset)} {bill.asset}</strong>],
              ["Recipient", <Groups key="r" value={bill.sure ? checksummed(bill.meta) : bill.meta} testid="bill-to" />],
              ...(bill.account ? [["Registered by", <span key="w" className="zt-hash">{bill.account}</span>] as [string, React.ReactNode]] : []),
              ...(bill.note ? [["Note in the link", <span key="n" data-testid="bill-note">{bill.note}</span>] as [string, React.ReactNode]] : []),
              ["Public", `Your address, the amount, the time${bill.note ? ". The note is not sent." : "."}`],
            ]} />
            {bill.asset === "USDG" ? <label className="zt-check"><input type="checkbox" checked={gasMoney} onChange={(e) => setGasMoney(e.target.checked)} data-testid="gas-money" /><span>Add {showAmount(GAS_MONEY_WEI, "ETH")} ETH so the recipient can move the USDG without using another wallet.</span></label> : null}
            {bill.asset === "USDG" ? <label className="zt-check"><input type="checkbox" checked={noPermit} onChange={(e) => setNoPermit(e.target.checked)} /><span>My wallet cannot sign permits. Use an approval, which takes a second transaction.</span></label> : null}
            {bill.sure ? null : (
              <div className="zt-say bad grid gap-3" data-testid="unchecked">
                <span><b>This cannot be checked for mistakes.</b> The {parseMeta(to)?.checked ? "link" : "address"} was made without a check code. If one character is wrong, the money goes to an address nobody can open, and it is lost.</span>
                <label className="zt-check"><input type="checkbox" checked={compared} onChange={(e) => setCompared(e.target.checked)} data-testid="compared" /><span>I compared every group of the recipient and the amount with what the recipient told me.</span></label>
              </div>
            )}
            {payLive() ? (
              <NeedWallet why="Your wallet pays. Its address will be public in this payment.">
                <div className="zt-form">
                  <label className="zt-check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-testid="pay-check" /><span>I compared the recipient with the person I want to pay. I know a payment cannot be taken back.</span></label>
                  <button type="button" className="zt-btn" disabled={!checked || (!bill.sure && !compared) || tx.busy} onClick={pay} data-testid="pay-send">Pay {showAmount(bill.amount, bill.asset)} {bill.asset}</button>
                </div>
              </NeedWallet>
            ) : null}
          </div>
        )}
        <div className="mt-5 grid gap-4">
          <TxNote state={tx.state} done="Paid. The recipient can find it now." />
          {receipt ? <Kv rows={[["One-time address", <a key="o" className="zt-hash zt-link" href={explorerAddress(receipt.address)} target="_blank" rel="noreferrer" data-testid="paid-address">{receipt.address}</a>]]} /> : null}
        </div>
      </section>
    </div>
  );
}
