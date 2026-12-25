"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { decodeEventLog, encodeFunctionData, formatUnits, type Hex as VHex } from "viem";
import { AssetPick, Field, Kv, NeedWallet, NotDeployed, TxNote, useNow } from "@/components/app/parts";
import { useTx } from "@/components/app/useTx";
import { CopyButton } from "@/components/site/CopyButton";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explorerAddress } from "@/config/brand";
import { USDG } from "@/config/chainfacts";
import { FACTORY_ADDRESS, SAFE_RULES, safeLive } from "@/config/contracts";
import { FACTORY_ABI, SAFE_ABI, USDG_ABI } from "@/lib/abi";
import { explain, read, readMany, rpcCall } from "@/lib/client";
import { chainSource, listSafes, readSafeTarget, type Role, type SafeList, type SafeRow } from "@/lib/safes";
import { PLAIN_HINT } from "@/components/app/PaymentRow";
import { DECIMALS, isPlainAccount, parseAccount, parseAmount, showAmount, type Asset } from "@/lib/stealth/link";
import { utc } from "@/lib/format";
import type { Hex } from "@/lib/stealth/scheme";

const ZERO = "0x0000000000000000000000000000000000000000";
const ASSETS: Asset[] = ["ETH", "USDG"];
const token = (a: Asset) => (a === "ETH" ? ZERO : USDG);
const safeCall = (fn: string, args: unknown[] = []) => encodeFunctionData({ abi: SAFE_ABI, functionName: fn, args } as never);
const same = (a?: string | null, b?: string | null) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

type Req = { to: string; amount: bigint; unlockAt: number; expiresAt: number };
type SafeState = { address: Hex; owner: string; guardian: string; recovery: string; guardianOk: boolean; recoveryOk: boolean; closed: boolean; held: Record<Asset, bigint>; req: Record<Asset, Req | null>; skew: number };

async function loadSafe(address: Hex): Promise<SafeState | string> {
  if (!(await read<boolean>({ to: FACTORY_ADDRESS, abi: FACTORY_ABI, fn: "isSafe", args: [address] }))) return "This address is not a Safe made by the ZETCO factory. Do not send money to it.";
  const one = (fn: string, args: unknown[] = []) => ({ to: address, abi: SAFE_ABI, fn, args });
  const r = await readMany([one("owner"), one("guardian"), one("recovery"), one("guardianConfirmed"), one("recoveryConfirmed"), one("closed"), one("requestOf", [ZERO]), one("requestOf", [USDG]), { to: USDG, abi: USDG_ABI, fn: "balanceOf", args: [address] }]);
  if (r.some((x) => x === null)) throw new Error("The Safe could not be read completely. Try again.");
  const [eth, block] = [await rpcCall<string>("eth_getBalance", [address, "latest"]), await rpcCall<{ timestamp: string }>("eth_getBlockByNumber", ["latest", false])];
  const req = (v: unknown): Req | null => {
    const [to, amount, at, unlockAt, expiresAt] = v as [string, bigint, bigint, bigint, bigint];
    return at === 0n ? null : { to, amount, unlockAt: Number(unlockAt), expiresAt: Number(expiresAt) };
  };
  return {
    address,
    owner: r[0] as string,
    guardian: r[1] as string,
    recovery: r[2] as string,
    guardianOk: r[3] as boolean,
    recoveryOk: r[4] as boolean,
    closed: r[5] as boolean,
    held: { ETH: BigInt(eth), USDG: r[8] as bigint },
    req: { ETH: req(r[6]), USDG: req(r[7]) },
    // The clock of the chain decides, not the one of this device.
    skew: Number(BigInt(block.timestamp)) - Math.floor(Date.now() / 1000),
  };
}

export function SafeApp() {
  const [at, setAt] = useState<Hex | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const go = () => {
      const raw = window.location.hash.slice(1);
      const a = raw ? parseAccount(raw) : null;
      setAt(a);
      setBad(Boolean(raw) && !a);
    };
    const t = setTimeout(go, 0);
    window.addEventListener("hashchange", go);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", go);
    };
  }, []);
  if (!safeLive()) return <NotDeployed what="The Safe factory is not deployed yet, so no Safe can be made or opened here today." />;
  if (at) return <OneSafe key={at} at={at} />;
  return <>{bad ? <p className="zt-say bad mb-5">The part after # is not an address.</p> : null}<Start /></>;
}

function Start() {
  return (
    <div className="zt-two">
      <section className="zt-panel" aria-label="Your Safes"><h3>Open a Safe</h3><Mine /></section>
      <section className="zt-panel" aria-label="Create a Safe">
        <h3>Create a Safe</h3>
        <NeedWallet why="The wallet you connect becomes the owner of the Safe."><Create /></NeedWallet>
      </section>
    </div>
  );
}

const ROLE_WORDS: Record<Role, string> = { owner: "Your wallet is the owner", guardian: "Your wallet is the guardian", recovery: "Your wallet is the recovery address" };

function Mine() {
  const { address } = useWallet();
  const [typed, setTyped] = useState("");
  const target = readSafeTarget(typed);
  return (
    <div className="zt-form">
      <Field id="open-safe" label="By its address or its link" className="mono" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="0x…" bad={typed !== "" && !target && "This is not a valid address or Safe link."} hint="This always works, also when a list is long. Keep the link of your Safe." data-testid="open-safe" />
      <div><button type="button" className="zt-btn line" disabled={!target} onClick={() => (window.location.hash = target!)} data-testid="open-safe-go">Open</button></div>
      {address ? <MySafes key={address} who={address} /> : <p>Connect a wallet to list every Safe that names it as owner, guardian or recovery address.</p>}
    </div>
  );
}

/** Every Safe that names this wallet. See lib/safes.ts for the order and for why none is left out. */
function MySafes({ who }: { who: string }) {
  const [list, setList] = useState<SafeList | null>(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(10);
  const run = useRef({ id: 0 });
  const look = useCallback(() => {
    const r = run.current;
    const me = ++r.id;
    const now = () => me === r.id;
    setError("");
    listSafes(who, chainSource(who), (l) => now() && setList(l)).catch((e) => now() && setError(explain(e)));
  }, [who]);
  useEffect(() => {
    const r = run.current;
    const t = setTimeout(look, 0);
    return () => {
      clearTimeout(t);
      r.id++;
    };
  }, [look]);
  const again = <button type="button" className="zt-btn line mini" onClick={look} disabled={!error && (!list || list.busy)} data-testid="safes-again">Look again</button>;
  if (error) return <><p className="zt-say bad" role="alert" data-testid="safes-error">Your Safes could not be listed, so do not take an empty list for an answer. {error}</p><div>{again}</div></>;
  if (!list) return <p data-testid="safes-busy">Looking for every Safe that names your wallet.</p>;
  const own = list.rows.filter((r) => !r.state || r.state.mine);
  const others = list.rows.filter((r) => r.state && !r.state.mine);
  const n = (v: number) => v.toLocaleString("en-US");
  return (
    <div className="grid grid-cols-1 gap-5" data-testid="safes" data-busy={list.busy} data-complete={list.complete} data-total={list.total}>
      {list.busy ? <p className="zt-say" role="status">Read {n(list.read)} of {n(list.total)} Safes. This list is not complete yet.</p> : !list.complete ? <p className="zt-say bad" role="alert" data-testid="safes-incomplete">This list is incomplete: {n(list.total - list.rows.filter((r) => r.state).length)} of {n(list.total)} Safes could not be read. Look again, or open your Safe by its address.</p> : null}
      {own.length ? <div className="zt-field"><span className="lab">You own these or confirmed your role</span>{own.map((r) => <SafeCard key={r.address} r={r} />)}</div> : !list.busy && list.complete ? <p>{list.total ? "You own no Safe and have not confirmed a role in one." : "This wallet is not part of a Safe yet."}</p> : null}
      {others.length ? (
        <div className="zt-field" data-testid="safes-others" data-count={others.length}>
          <span className="lab">Not confirmed by you: {n(others.length)}</span>
          <p className="zt-small">Anyone can name your wallet in a Safe. Confirm only when you know the owner, and pay nothing into a Safe that is not yours.</p>
          {others.slice(0, shown).map((r) => <SafeCard key={r.address} r={r} />)}
          {others.length > shown ? <div><button type="button" className="zt-btn line mini" onClick={() => setShown((v) => v + 100)} data-testid="safes-more">Show more, {n(others.length - shown)} left</button></div> : null}
        </div>
      ) : null}
      <div>{again}</div>
    </div>
  );
}

function SafeCard({ r: { address, state: s } }: { r: SafeRow }) {
  const words = !s ? "Could not be read. Open it to look" : s.open ? "A withdrawal is running" : s.closed ? "Closed" : s.ready ? "Open, nothing requested" : "Waiting for confirmation";
  return (
    <div className="grid gap-2 border border-line p-4" data-testid="safe-card" data-role={s?.role ?? ""} data-mine={Boolean(s?.mine)} data-open={Boolean(s?.open)}>
      <strong className="text-[14px] font-semibold">{s ? `${ROLE_WORDS[s.role]}${s.mine ? "" : ", not confirmed"}` : "Unknown role"}</strong>
      <span className={s?.open ? "text-[14px] text-[#9b1c1c]" : "text-[14px]"}>{words}</span>
      <Kv rows={[
        ["Safe", <a key="s" className="zt-hash zt-link" href={`#${address}`} data-testid="my-safe">{address}</a>],
        ...(s ? ([["Owner", s.owner], ["Guardian", s.guardian], ["Recovery", s.recovery]] as const).filter(([k]) => k.toLowerCase() !== s.role).map(([k, v]) => [k, <span key={k} className="zt-hash">{v}</span>] as [string, React.ReactNode]) : []),
      ]} />
    </div>
  );
}

function Create() {
  const { address } = useWallet();
  const tx = useTx();
  const [guardian, setGuardian] = useState("");
  const [recovery, setRecovery] = useState("");
  const [know, setKnow] = useState(false);
  const [g, r] = [parseAccount(guardian), parseAccount(recovery)];
  const clash = (g && r && same(g, r)) || same(g, address) || same(r, address);
  async function make() {
    if (!g || !r) return;
    const sent = await tx.run(FACTORY_ADDRESS, encodeFunctionData({ abi: FACTORY_ABI, functionName: "createSafe", args: [g, r] } as never));
    if (!sent) return;
    for (const l of sent.logs) {
      if (!same(l.address, FACTORY_ADDRESS)) continue;
      try {
        const e = decodeEventLog({ abi: FACTORY_ABI, topics: l.topics as [VHex], data: l.data as VHex }) as unknown as { args: { safe: string } };
        if (e.args.safe) window.location.hash = e.args.safe;
      } catch {
        // another event
      }
    }
  }
  return (
    <div className="zt-form">
      <Kv rows={[["Owner", <span key="o" className="zt-hash">{address}</span>]]} />
      <Field id="guardian" label="Guardian" className="mono" value={guardian} onChange={(e) => setGuardian(e.target.value)} placeholder="0x…" bad={guardian !== "" && !g && "This is not a valid address."} hint="Can cancel everything and send it to the recovery address. Use a key from another seed phrase, on another device, or a person you trust." data-testid="guardian" />
      <Field id="recovery" label="Recovery address" className="mono" value={recovery} onChange={(e) => setRecovery(e.target.value)} placeholder="0x…" bad={(recovery !== "" && !r && "This is not a valid address.") || (clash && "Owner, guardian and recovery must be three different addresses.")} hint="Receives the money when the guardian cancels. Best a cold wallet of yours." data-testid="recovery" />
      <label className="zt-check"><input type="checkbox" checked={know} onChange={(e) => setKnow(e.target.checked)} data-testid="safe-know" /><span>I know that nobody can change these three addresses, the 24 hours or the limits later.</span></label>
      <div><button type="button" className="zt-btn" disabled={!g || !r || Boolean(clash) || !know || tx.busy} onClick={make} data-testid="create-safe">Create the Safe</button></div>
      <TxNote state={tx.state} done="Created. Guardian and recovery address must now confirm." />
    </div>
  );
}

function span(sec: number) {
  const s = Math.max(0, sec);
  const p = (n: number) => String(n).padStart(2, "0");
  const d = Math.floor(s / 86_400);
  return `${d ? `${d} d ` : ""}${p(Math.floor((s % 86_400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

function OneSafe({ at }: { at: Hex }) {
  const { address } = useWallet();
  const [s, setS] = useState<SafeState | null>(null);
  const [error, setError] = useState("");
  const now = useNow();
  const refresh = useCallback(
    () =>
      loadSafe(at).then(
        (r) => {
          if (typeof r === "string") return setError(r);
          setError("");
          setS(r);
        },
        (e) => setError(explain(e)),
      ),
    [at],
  );
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(() => document.visibilityState === "visible" && void refresh(), 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  if (!s) return <div className="grid gap-4">{error ? <p className="zt-say bad" role="alert" data-testid="safe-error">{error}</p> : <p className="zt-say">Reading the Safe from the chain.</p>}<p><a className="zt-link" href="#">Back to all Safes</a></p></div>;
  const role = same(address, s.owner) ? "owner" : same(address, s.guardian) ? "guardian" : same(address, s.recovery) ? "recovery" : "visitor";
  const ready = s.guardianOk && s.recoveryOk && !s.closed;
  const words = { owner: "You are the owner.", guardian: "You are the guardian.", recovery: "You hold the recovery address.", visitor: address ? "Your wallet has no role in this Safe." : "Connect a wallet to act." }[role];
  const time = now ? now + s.skew : 0;
  return (
    <div className="grid grid-cols-1 gap-8" data-testid="safe" data-role={role} data-ready={ready} data-closed={s.closed}>
      {error ? <p className="zt-say bad" role="alert">{error}</p> : null}
      <div className="zt-tiles">
        <div><span>ETH held</span><strong data-testid="held-ETH">{showAmount(s.held.ETH, "ETH")}</strong><small>limit 0.25</small></div>
        <div><span>USDG held</span><strong data-testid="held-USDG">{showAmount(s.held.USDG, "USDG")}</strong><small>limit 500</small></div>
        <div><span>State</span><strong data-testid="safe-state">{s.closed ? "Closed" : ready ? "Open" : "Waiting"}</strong><small>{s.closed ? "by the guardian, for good" : ready ? "24 hour wait is active" : "both must confirm first"}</small></div>
      </div>
      <div className="zt-two">
        <section className="zt-panel" aria-label="The three addresses">
          <h3>Who is who</h3>
          <Kv rows={[
            ["Safe", <span key="s" className="zt-hash">{s.address}</span>],
            ["Made by", <span key="m" data-testid="safe-origin">The ZETCO factory, checked on the chain</span>],
            ["Your wallet", <span key="w" data-testid="safe-role">{address ? (role === "visitor" ? "No role here" : ROLE_WORDS[role]) : "Not connected"}</span>],
            ["Owner", <span key="o" className="zt-hash">{s.owner}</span>],
            [`Guardian, ${s.guardianOk ? "confirmed" : "not confirmed"}`, <span key="g" className="zt-hash">{s.guardian}</span>],
            [`Recovery, ${s.recoveryOk ? "confirmed" : "not confirmed"}`, <span key="r" className="zt-hash">{s.recovery}</span>],
          ]} />
          <div className="mt-4 flex flex-wrap gap-3"><CopyButton words text={`${typeof window === "undefined" ? "" : window.location.origin}/safe#${s.address}`} label="Copy link to this Safe" /><a className="zt-btn line mini" href={explorerAddress(s.address)} target="_blank" rel="noreferrer">Explorer</a><a className="zt-btn line mini" href="#">All Safes</a></div>
        </section>
        <section className="zt-panel" aria-label="What you can do">
          <h3 data-testid="role">{words}</h3>
          <NeedWallet why="Connect the owner, guardian or recovery wallet.">
            <div className="zt-form">
              {!s.closed && ((role === "guardian" && !s.guardianOk) || (role === "recovery" && !s.recoveryOk)) ? <Act label="Confirm this address" text={`The owner of this Safe is ${s.owner}. Confirm only if you know that person. It proves that your address works. It gives you no right to the money.`} to={s.address} data={safeCall("confirm")} done="Confirmed." after={refresh} id="confirm" /> : null}
              {!ready && !s.closed && role === "owner" ? <p>Send the link of this Safe to your guardian and open it with the recovery wallet. Each confirms once.</p> : null}
              {role === "guardian" && ready ? <Guard s={s} after={refresh} /> : null}
              {role === "recovery" && s.recoveryOk && !s.closed ? <p>Nothing to do. This address only receives money when the guardian cancels.</p> : null}
              {role === "visitor" ? <p>This Safe is not yours. Only its owner can withdraw, and only its guardian can cancel.</p> : null}
              {role === "owner" && ready ? <Ask s={s} time={time} after={refresh} /> : null}
              {s.closed ? <><p>The guardian closed this Safe. Anything left can only go to the recovery address.</p>{ASSETS.filter((a) => s.held[a] > 0n).map((a) => <Act key={a} label={`Send the remaining ${a} to recovery`} to={s.address} data={safeCall("recover", [token(a)])} done="Sent." after={refresh} id={`recover-${a}`} />)}</> : null}
            </div>
          </NeedWallet>
        </section>
      </div>
      {!s.closed ? (
        <div className="zt-two">
          {ready ? <Deposit key={address ?? ""} s={s} foreign={role !== "owner"} after={refresh} /> : <div />}
          <section className="zt-panel" aria-label="Open requests" data-testid="requests">
            <h3>Open requests</h3>
            <div className="zt-form">
              {ASSETS.map((a) => (s.req[a] ? <Request key={a} a={a} s={s} r={s.req[a]!} time={time} mine={role === "owner"} after={refresh} /> : null))}
              {!s.req.ETH && !s.req.USDG ? <p data-testid="no-requests">No withdrawal is waiting.</p> : null}
              <p className="zt-small">Save the link of this Safe. Nobody sends you a message about a new request yet. Look here at least once a day while money is inside.</p>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function Act({ label, text, to, data, value = 0n, done, after, id, off = false, line = false }: { label: string; text?: string; to: string; data: string; value?: bigint; done: string; after: () => void; id: string; off?: boolean; line?: boolean }) {
  const tx = useTx();
  return (
    <div className="grid justify-items-start gap-3">
      {text ? <p>{text}</p> : null}
      <button type="button" className={`zt-btn ${line ? "line" : ""}`} disabled={off || tx.busy} onClick={() => void tx.run(to, data, value).then(after)} data-testid={id}>{label}</button>
      <TxNote state={tx.state} done={done} id={`${id}-note`} />
    </div>
  );
}

function Guard({ s, after }: { s: SafeState; after: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <>
      <p>Cancel ends this Safe for good. Every request is void and all money goes to <span className="zt-hash">{s.recovery}</span></p>
      <label className="zt-check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} data-testid="guard-sure" /><span>Somebody can still use that recovery address, and I want to close the Safe.</span></label>
      <Act label="Cancel and send to recovery" to={s.address} data={safeCall("cancelToRecovery")} done="Closed. The money went to the recovery address." after={after} id="guard-cancel" off={!sure} />
    </>
  );
}

function Ask({ s, time, after }: { s: SafeState; time: number; after: () => void }) {
  const [asset, setAsset] = useState<Asset>("ETH");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [target, units] = [parseAccount(to), parseAmount(amount, asset)];
  const open = s.req[asset];
  const blocked = Boolean(open && time < open.expiresAt);
  const over = units !== null && units > s.held[asset];
  return (
    <>
      <p>Ask for a withdrawal. You can complete it after 24 hours, during the 7 days that follow.</p>
      <AssetPick value={asset} onChange={setAsset} />
      <Field id="ask-to" label="Destination" className="mono" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" bad={(to !== "" && !target && "This is not a valid address.") || (same(target, s.address) && "This is the Safe itself.")} hint={isPlainAccount(to) ? PLAIN_HINT : undefined} data-testid="ask-to" />
      <Field id="ask-units" label={`Amount in ${asset}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} bad={(amount !== "" && units === null && "This amount cannot be read.") || (over && `The Safe holds ${formatUnits(s.held[asset], DECIMALS[asset])} ${asset}.`)} data-testid="ask-units" />
      {blocked ? <p className="zt-say">There is already an open request for {asset}. Take it back first.</p> : null}
      <Act label="Ask for the withdrawal" to={s.address} data={target && units ? safeCall("requestWithdrawal", [token(asset), target, units]) : "0x"} done="The 24 hours have started." after={after} id="ask-send" off={!target || !units || over || blocked || same(target, s.address)} />
    </>
  );
}

function Request({ a, s, r, time, mine, after }: { a: Asset; s: SafeState; r: Req; time: number; mine: boolean; after: () => void }) {
  const phase = !time ? "wait" : time < r.unlockAt ? "wait" : time < r.expiresAt ? "open" : "void";
  return (
    <div className="zt-form border border-line p-4" data-testid={`request-${a}`} data-phase={phase}>
      <Kv rows={[
        ["Amount", `${showAmount(r.amount, a)} ${a}`],
        ["Destination", <span key="d" className="zt-hash">{r.to}</span>],
        ["Can be completed", `${utc(r.unlockAt)} to ${utc(r.expiresAt)}`],
        [phase === "wait" ? "Time left to stop it" : phase === "open" ? "Ends in" : "State", <strong key="t" className="font-serif text-[22px] font-normal" data-testid="countdown">{!time ? "…" : phase === "wait" ? span(r.unlockAt - time) : phase === "open" ? span(r.expiresAt - time) : "Void, ask again"}</strong>],
      ]} />
      {mine ? (
        <div className="grid gap-4">
          <Act label={`Complete: pay out ${showAmount(r.amount, a)} ${a}`} to={s.address} data={safeCall("completeWithdrawal", [token(a)])} done="Paid out." after={after} id={`complete-${a}`} off={phase !== "open"} />
          <Act line label="Take the request back" to={s.address} data={safeCall("cancelRequest", [token(a)])} done="Taken back. The money stays in the Safe." after={after} id={`takeback-${a}`} />
        </div>
      ) : null}
    </div>
  );
}

function Deposit({ s, foreign, after }: { s: SafeState; foreign: boolean; after: () => void }) {
  const { address, refreshBalance } = useWallet();
  const tx = useTx();
  const [asset, setAsset] = useState<Asset>("ETH");
  const [amount, setAmount] = useState("");
  const [know, setKnow] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const [gift, setGift] = useState(false);
  const units = parseAmount(amount, asset);
  const cap = asset === "ETH" ? SAFE_RULES.maxEth : SAFE_RULES.maxUsdg;
  const room = cap > s.held[asset] ? cap - s.held[asset] : 0n;
  const over = units !== null && units > room;
  async function send() {
    if (!units || !address || (foreign && !gift)) return;
    let sent;
    if (asset === "ETH") sent = await tx.run(s.address, "0x", units);
    else {
      try {
        const allowed = await read<bigint>({ to: USDG, abi: USDG_ABI, fn: "allowance", args: [address, s.address] });
        if (allowed < units && !(await tx.run(USDG, encodeFunctionData({ abi: USDG_ABI, functionName: "approve", args: [s.address, units] } as never)))) return;
        sent = await tx.run(s.address, safeCall("depositUSDG", [units]));
      } catch (e) {
        return tx.setState({ step: "error", message: explain(e) });
      }
    }
    if (sent) setAmount("");
    refreshBalance();
    after();
  }
  return (
    <section className="zt-panel" aria-label="Deposit">
      <h3>Put money in</h3>
      <NeedWallet why="Connect the wallet you want to pay in from.">
        <div className="zt-form">
          {foreign ? <p className="zt-say bad" data-testid="dep-foreign">Your wallet does not own this Safe. Only the owner <span className="zt-hash">{s.owner}</span> can withdraw. Whatever you put in, the owner can take, and you cannot get it back.</p> : null}
          {foreign && !anyway ? <div><button type="button" className="zt-btn line" onClick={() => setAnyway(true)} data-testid="dep-anyway">I still want to pay in</button></div> : <>
          <AssetPick value={asset} onChange={setAsset} label="Coin to deposit" />
          <Field id="dep" label={`Amount in ${asset}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} hint={`Room left: ${showAmount(room, asset)} ${asset}.`} bad={(amount !== "" && units === null && "This amount cannot be read.") || (over && `Only ${showAmount(room, asset)} ${asset} still fits.`)} data-testid="dep-units" />
          <p className="zt-small" data-testid="only-two">Send only ETH and USDG on Robinhood Chain. Any other coin or token that reaches this Safe stays there for good. Nobody can take it out.</p>
          {foreign ? <label className="zt-check"><input type="checkbox" checked={gift} onChange={(e) => setGift(e.target.checked)} data-testid="dep-gift" /><span>I know the owner, and I give this money to them.</span></label> : null}
          <label className="zt-check"><input type="checkbox" checked={know} onChange={(e) => setKnow(e.target.checked)} data-testid="dep-know" /><span>Experimental, no independent review yet. I can afford to lose this amount.</span></label>
          <div><button type="button" className="zt-btn" disabled={!units || over || !know || (foreign && !gift) || tx.busy} onClick={send} data-testid="dep-send">Deposit</button></div>
          <TxNote state={tx.state} done={asset === "USDG" ? "Step done." : "Deposited."} id="dep-note" />
          </>}
        </div>
      </NeedWallet>
    </section>
  );
}
