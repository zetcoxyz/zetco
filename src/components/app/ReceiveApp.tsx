"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { encodeFunctionData } from "viem";
import { AssetPick, Field, Groups, Kv, NeedWallet, Qr, TxNote } from "@/components/app/parts";
import { PaymentRow } from "@/components/app/PaymentRow";
import { useTx } from "@/components/app/useTx";
import { CopyButton } from "@/components/site/CopyButton";
import { REGISTRY } from "@/config/chainfacts";
import { payLive } from "@/config/contracts";
import { REGISTRY_ABI } from "@/lib/abi";
import { explain } from "@/lib/client";
import { FILE, dropList, forget, isStored, storeFile, storeList, storedFile, storedList } from "@/lib/keystore";
import { FIRST_BLOCK, emptyList, headBlock, isList, scan, type FoundList } from "@/lib/scan";
import { windowStart } from "@/lib/neutral";
import { MIN_PASSWORD, lockKeys, parseKeyFile, unlockKeys, weakPassword, type KeyFile } from "@/lib/stealth/keyfile";
import { MAX_NOTE, makeLink, parseAmount, type Asset } from "@/lib/stealth/link";
import { checksummed, metaUri, newKeys, type Hex, type Keys } from "@/lib/stealth/scheme";

const IDLE_MS = 15 * 60_000;
const short = (meta: string) => `${meta.slice(0, 10)}…${meta.slice(-8)}`;

/** Unlocked keys, and the signal that ends all work with them. */
type Session = { keys: Keys; stop: AbortSignal };
type Mode = "loading" | "create" | "prove" | "locked" | "open";

export function ReceiveApp() {
  const [mode, setMode] = useState<Mode>("loading");
  const [file, setFile] = useState<KeyFile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const work = useRef<AbortController | null>(null);
  const kept = useRef(false); // whether this browser really stored the key file

  /** Everything that still runs with the unlocked keys ends here, before they leave the page. */
  const end = useCallback(() => {
    work.current?.abort();
    work.current = null;
    setSession(null);
  }, []);
  useEffect(() => () => work.current?.abort(), []);

  const lock = useCallback(() => {
    end();
    setMode("locked");
  }, [end]);

  /** Shows what the storage holds now: these keys, others, or none. */
  const reload = useCallback(() => {
    end();
    const stored = storedFile();
    kept.current = stored !== null;
    setFile(stored);
    setMode(stored ? "locked" : "create");
  }, [end]);
  useEffect(() => {
    const t = setTimeout(reload, 0);
    return () => clearTimeout(t);
  }, [reload]);

  // Another tab removed or replaced the keys: this one lets go of them too, and of the list it may have written a moment ago.
  useEffect(() => {
    if (!file || (mode !== "open" && mode !== "locked")) return;
    const changed = (e: StorageEvent) => {
      if ((e.key !== null && e.key !== FILE) || !kept.current || isStored(file.metaAddress)) return;
      dropList(file.metaAddress);
      reload();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [file, mode, reload]);

  // Unlocked keys are forgotten after 15 minutes without a touch, key or pointer.
  useEffect(() => {
    if (mode !== "open") return;
    let t = window.setTimeout(lock, IDLE_MS);
    const again = () => {
      clearTimeout(t);
      t = window.setTimeout(lock, IDLE_MS);
    };
    const on = ["pointerdown", "keydown", "scroll"] as const;
    on.forEach((e) => window.addEventListener(e, again, { passive: true }));
    return () => {
      clearTimeout(t);
      on.forEach((e) => window.removeEventListener(e, again));
    };
  }, [mode, lock]);

  const start = (f: KeyFile, keys: Keys) => {
    work.current?.abort();
    work.current = new AbortController();
    setFile(f);
    setSession({ keys, stop: work.current.signal });
    setMode("open");
  };
  const opened = (f: KeyFile, k: Keys) => {
    kept.current = storeFile(f);
    start(f, k);
  };
  // Unlocking never writes the key file: another tab may have removed it while the password was checked.
  const unlocked = (f: KeyFile, k: Keys) => (kept.current && !isStored(f.metaAddress) ? reload() : start(f, k));
  const remove = (f: KeyFile) => {
    end();
    forget(f.metaAddress);
    kept.current = false;
    setFile(null);
    setMode("create");
  };

  if (mode === "loading") return <p className="zt-say">Looking for keys in this browser.</p>;
  if (mode === "create") return <Create onMade={(f) => { setFile(f); setMode("prove"); }} onOpened={opened} />;
  if (mode === "prove" && file) return <Prove file={file} onOpened={opened} onRestart={() => { setFile(null); setMode("create"); }} />;
  if (mode === "locked" && file) return <Locked key={file.metaAddress} file={file} onOpened={unlocked} onForget={() => remove(file)} />;
  if (mode === "open" && file && session) return <Opened file={file} session={session} onLock={lock} />;
  return null;
}

/** True while the form is on the page. Checking a password takes a second, and the form can be gone by then. */
function useShown() {
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return shown;
}

function download(file: KeyFile) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `zetco-keys-${file.metaAddress.slice(-8)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Create({ onMade, onOpened }: { onMade: (f: KeyFile) => void; onOpened: (f: KeyFile, k: Keys) => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [know, setKnow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = useShown();
  const weak = weakPassword(a);
  const good = !weak && a === b && know;
  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (!good) return;
    setBusy(true);
    setError("");
    try {
      // Payments are looked for from the start of a window that all visitors share, so the first request does not single out these keys.
      const from = await headBlock().then(windowStart).catch(() => FIRST_BLOCK);
      const made = await lockKeys(newKeys(), a, from);
      if (shown.current) onMade(made);
    } catch (err) {
      setError(explain(err));
      setBusy(false);
    }
  }
  return (
    <div className="zt-two">
      <section className="zt-panel" aria-label="Open a key file">
        <h3>I have a key file</h3>
        <OpenFile onOpened={onOpened} />
      </section>
      <section className="zt-panel" aria-label="Create keys">
        <h3>Create a payment address</h3>
        <form className="zt-form" onSubmit={make}>
          <p>The keys are made in this browser and encrypted with your password. You need no wallet and no account.</p>
          <Field id="pw1" label="Password" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} hint={`At least ${MIN_PASSWORD} characters. Four or more random words work well.`} bad={(a.length >= MIN_PASSWORD && weak) || undefined} data-testid="pw1" />
          <Field id="pw2" label="Password again" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} bad={b.length > 0 && a !== b && "The two passwords differ."} data-testid="pw2" />
          <label className="zt-check"><input type="checkbox" checked={know} onChange={(e) => setKnow(e.target.checked)} data-testid="know" /><span>I know that nobody can reset this password. If I lose the file or the password, the money I have not moved is gone.</span></label>
          {error ? <p className="zt-say bad" role="alert">{error}</p> : null}
          <button className="zt-btn" disabled={!good || busy} data-testid="make-keys">{busy ? "Making and encrypting keys" : "Make my keys"}</button>
        </form>
      </section>
    </div>
  );
}

function OpenFile({ onOpened, expect }: { onOpened: (f: KeyFile, k: Keys) => void; expect?: Hex }) {
  const [file, setFile] = useState<KeyFile | null>(null);
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = useShown();
  async function pick(f: File | undefined) {
    setError("");
    setFile(null);
    if (!f) return;
    const parsed = f.size > 4_000 ? null : parseKeyFile(await f.text());
    if (!parsed) return setError("This is not a ZETCO key file.");
    if (expect && parsed.metaAddress !== expect) return setError("This key file belongs to other keys. Choose the file you just downloaded.");
    setFile(parsed);
  }
  async function open(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const keys = await unlockKeys(file, pw);
      if (shown.current) onOpened(file, keys);
    } catch (err) {
      setError(explain(err));
      setBusy(false);
    }
  }
  return (
    <form className="zt-form" onSubmit={open}>
      <div className="zt-field"><label htmlFor="keyfile">Key file</label><input id="keyfile" type="file" accept=".json,application/json" onChange={(e) => void pick(e.target.files?.[0])} data-testid="key-file" /></div>
      <Field id="pw-open" label="Password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="pw-open" />
      {error ? <p className="zt-say bad" role="alert" data-testid="file-error">{error}</p> : null}
      <button className="zt-btn line" disabled={!file || !pw || busy} data-testid="open-file">{busy ? "Opening" : "Open the file"}</button>
    </form>
  );
}

function Prove({ file, onOpened, onRestart }: { file: KeyFile; onOpened: (f: KeyFile, k: Keys) => void; onRestart: () => void }) {
  const [got, setGot] = useState(false);
  return (
    <div className="zt-two">
      <section className="zt-panel" aria-label="Prove the backup">
        <h3>2. Open it once</h3>
        {got ? <OpenFile onOpened={onOpened} expect={file.metaAddress} /> : <p>First download the file. Then choose it here and type the password again. Your payment address appears only after that worked, so no money can arrive before the backup is proven.</p>}
      </section>
      <section className="zt-panel" aria-label="Download the key file">
        <h3>1. Keep the key file</h3>
        <div className="zt-form">
          <p>Store a second copy away from this device. The file is encrypted, but anyone who has it can try passwords.</p>
          <button type="button" className="zt-btn" onClick={() => { download(file); setGot(true); }} data-testid="download-keys">Download key file</button>
          <button type="button" className="zt-btn line" onClick={onRestart}>Start again</button>
        </div>
      </section>
    </div>
  );
}

function Locked({ file, onOpened, onForget }: { file: KeyFile; onOpened: (f: KeyFile, k: Keys) => void; onForget: () => void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  const shown = useShown();
  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const keys = await unlockKeys(file, pw);
      if (shown.current) onOpened(file, keys);
    } catch (err) {
      setError(explain(err));
      setBusy(false);
    }
  }
  return (
    <div className="zt-two">
      <section className="zt-panel" aria-label="Other keys">
        <h3>Other keys</h3>
        <div className="zt-form">
          <p>To use another key file here, first remove these keys from this browser. The file you downloaded keeps working.</p>
          <label className="zt-check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} data-testid="forget-sure" /><span>I have the key file for {short(file.metaAddress)} and its password.</span></label>
          <button type="button" className="zt-btn line" disabled={!sure} onClick={onForget} data-testid="forget">Remove from this browser</button>
        </div>
      </section>
      <section className="zt-panel" aria-label="Unlock">
        <h3>Unlock your payments</h3>
        <form className="zt-form" onSubmit={unlock}>
          <Kv rows={[["Payment address", <span key="m" className="zt-hash">{short(file.metaAddress)}</span>]]} />
          <Field id="pw-unlock" label="Password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="pw-unlock" />
          {error ? <p className="zt-say bad" role="alert" data-testid="unlock-error">{error}</p> : null}
          <button className="zt-btn" disabled={!pw || busy} data-testid="unlock">{busy ? "Opening" : "Unlock"}</button>
        </form>
      </section>
    </div>
  );
}

function Opened({ file, session, onLock }: { file: KeyFile; session: Session; onLock: () => void }) {
  const uri = metaUri(file.metaAddress);
  return (
    <div className="grid grid-cols-1 gap-8">
      <div className="zt-two">
        <LinkMaker meta={file.metaAddress} />
        <section className="zt-panel" aria-label="Your payment address">
          <h3>Your payment address</h3>
          <div className="zt-form">
            <p>Share it as often as you like. It is not a wallet address: a payer needs this site or another wallet that supports ERC-5564. Copy it, never type it: capital and small letters carry a check against mistakes. Ask only for ETH and USDG; this site does not show other coins.</p>
            <div><span className="zt-hash">st:robinhoodchain:</span><Groups value={checksummed(file.metaAddress)} testid="meta" /></div>
            <div className="flex flex-wrap gap-3"><CopyButton words text={uri} label="Copy address" /><button type="button" className="zt-btn line mini" onClick={() => download(file)}>Key file</button><button type="button" className="zt-btn line mini" onClick={onLock} data-testid="lock">Lock</button></div>
          </div>
        </section>
      </div>
      <Payments file={file} session={session} />
      <Registry meta={file.metaAddress} />
    </div>
  );
}

function LinkMaker({ meta }: { meta: Hex }) {
  const [asset, setAsset] = useState<Asset>("USDG");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const units = amount.trim() ? parseAmount(amount, asset) : null;
  const bad = amount.trim() !== "" && units === null;
  const link = bad ? "" : makeLink(window.location.origin, { meta, asset, amount: units, note });
  return (
    <section className="zt-panel" aria-label="Payment link">
      <h3>Ask for a payment</h3>
      <div className="zt-form">
        <AssetPick value={asset} onChange={setAsset} />
        <Field id="ask-amount" label={`Amount in ${asset}, optional`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} bad={bad && "This amount cannot be read."} data-testid="ask-amount" />
        <Field id="ask-note" label="Note, optional" maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} hint="Whoever has the link can read it. It is not written to the chain." data-testid="ask-note" />
        {link ? <><Qr text={link} label="QR code of the payment link" /><p className="zt-hash" data-testid="pay-link">{link}</p><div><CopyButton words text={link} label="Copy link" /></div></> : null}
      </div>
    </section>
  );
}

function Payments({ file, session: { keys, stop } }: { file: KeyFile; session: Session }) {
  const [list, setList] = useState<FoundList | null>(null);
  const [state, setState] = useState<{ busy: boolean; part: number; error: string; at: number }>({ busy: false, part: 0, error: "", at: 0 });
  const running = useRef(false);

  const look = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState((s) => ({ ...s, busy: true, part: 0, error: "" }));
    try {
      const old = await storedList(keys, file.metaAddress);
      stop.throwIfAborted();
      const before = isList(old) ? old : emptyList(file.fromBlock);
      setList(before);
      const keep = async (l: FoundList) => {
        setList(l);
        await storeList(keys, file.metaAddress, l, stop);
      };
      await scan(keys, before, (part) => setState((s) => ({ ...s, part })), keep, stop);
      setState({ busy: false, part: 1, error: "", at: Date.now() });
    } catch (e) {
      if (stop.aborted) return; // locked or removed: this part of the page is gone
      setState((s) => ({ ...s, busy: false, error: `Could not read all announcements, so payments may be missing here. ${explain(e)}` }));
    } finally {
      running.current = false;
    }
  }, [file, keys, stop]);

  useEffect(() => {
    const t = setTimeout(look, 0);
    return () => clearTimeout(t);
  }, [look]);

  return (
    <section className="zt-panel" aria-label="Payments" data-testid="payments">
      <h3>Payments to you</h3>
      <div className="zt-form">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="zt-btn line mini" onClick={look} disabled={state.busy} data-testid="scan">{state.busy ? `Looking, ${Math.round(state.part * 100)}%` : "Look again"}</button>
          <span className="zt-small" data-testid="scan-state" data-busy={state.busy}>{state.busy ? "Trying every announcement with your viewing key" : state.at ? `Checked at ${new Date(state.at).toLocaleTimeString("en-GB")}` : ""}</span>
        </div>
        {state.error ? <p className="zt-say bad" role="alert" data-testid="scan-error">{state.error}</p> : null}
        {list?.found.length ? list.found.map((f) => <PaymentRow key={f.address} f={f} keys={keys} stop={stop} />) : !state.busy && !state.error ? <p data-testid="none">{payLive() ? "No payment found yet. Send your link to somebody and look again." : "No payment found. Payments through ZETCO start once the payment contract is deployed."}</p> : null}
      </div>
    </section>
  );
}

function Registry({ meta }: { meta: Hex }) {
  const tx = useTx();
  const [ok, setOk] = useState(false);
  return (
    <details className="zt-panel">
      <summary className="font-serif text-[20px]">Optional: let people pay your wallet address</summary>
      <div className="zt-form mt-5">
        <p>This writes your payment address into the shared ERC-6538 registry under your wallet address. Then a payer can type your wallet address and still reach a one-time address. Everyone can see that your wallet did this. It costs a network fee.</p>
        <NeedWallet why="The wallet you connect is the one that gets registered.">
          <div className="zt-form">
            <label className="zt-check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} data-testid="reg-ok" /><span>I want this wallet and this payment address to be linked in public.</span></label>
            <div><button type="button" className="zt-btn line" disabled={!ok || tx.busy} onClick={() => tx.run(REGISTRY, encodeFunctionData({ abi: REGISTRY_ABI, functionName: "registerKeys", args: [1n, meta] } as never))} data-testid="register">Register</button></div>
            <TxNote state={tx.state} done="Registered. Your wallet address now leads to this payment address." />
          </div>
        </NeedWallet>
      </div>
    </details>
  );
}
