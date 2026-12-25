import { isAddress } from "@/config/brand";

/*
 * ZETCO's contracts on Robinhood Chain. After the owner deploys them, fill in DEPLOYED (one place); every page, /api/proof and
 * llms.txt read it. Until then pages say "not deployed yet" and every button that would send a transaction is off.
 */
export const DEPLOYED = {
  pay: "0x7fdfada2463cbde36a7e5ba2f5ee994963f2c3a0" as string,
  payTx: "0xd2eb230929b8b6eaba750e42bcb29a5afa0867d1848ac69e988b264a2195c1ef" as string,
  factory: "0xc4868a26a6889ab0123c134f1065b29dfdf2ef01" as string,
  factoryTx: "0x86135819e920bfe95d29a8c9877bae586deacd7be719735a86c8f9307d63f38f" as string,
};

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const local = (v: string | undefined) => (LOCAL_RPC && v && isAddress(v) ? v : "");

type Maybe = `0x${string}` | "";
export const PAY_ADDRESS = (local(process.env.NEXT_PUBLIC_ZETCO_LOCAL_PAY) || DEPLOYED.pay).toLowerCase() as Maybe;
export const FACTORY_ADDRESS = (local(process.env.NEXT_PUBLIC_ZETCO_LOCAL_FACTORY) || DEPLOYED.factory).toLowerCase() as Maybe;
export const payLive = () => isAddress(PAY_ADDRESS);
export const safeLive = () => isAddress(FACTORY_ADDRESS);

/** Rules written into ZetcoSafe. */
export const SAFE_RULES = { delay: 24 * 3600, window: 7 * 24 * 3600, maxEth: 250_000_000_000_000_000n, maxUsdg: 500_000_000n } as const;

/** ETH added to a USDG payment so the one-time address can pay its own fee when the money moves on. */
export const GAS_MONEY_WEI = 20_000_000_000_000n;

export function contractsSentence(): string {
  if (payLive() && safeLive()) return "ZetcoPay and ZetcoSafeFactory are deployed on Robinhood Chain.";
  if (payLive()) return "ZetcoPay is deployed on Robinhood Chain. The Safe factory is not deployed yet.";
  return "The contracts are written and tested but not deployed yet, so no payment and no Safe can be made here today.";
}

/** Who can do what, exactly as the contracts enforce it. */
export const POWERS: { who: string; can: string }[] = [
  { who: "Payer", can: "Sends ETH or USDG to a one-time address through ZetcoPay. Cannot take a payment back." },
  { who: "Recipient", can: "Holds the only keys that find and move the money. Nobody can reset them." },
  { who: "Safe owner", can: "Asks for a withdrawal, completes it from 24 hours to 8 days after asking, or takes the request back. Cannot shorten the wait or change any role." },
  { who: "Safe guardian", can: "Has one power, as soon as guardian and recovery address have both confirmed: cancel every request, close the Safe for good and send everything in it to the recovery address. Cannot choose another address." },
  { who: "Safe recovery address", can: "Receives what the guardian sends. Decides nothing." },
  { who: "ZETCO team", can: "Nothing in the contracts. There is no owner, no fee, no pause and no upgrade. The team runs this website." },
  { who: "USDG issuer", can: "Can pause USDG, freeze an address, wipe a frozen balance or upgrade the token. No contract here can prevent that." },
];

/** Team transactions shown on /evidence once they exist. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];

/** What nobody has run yet. The team transactions are made with real wallets, so they take the first two off the list. */
export const notTried = (txs: number) => (txs ? "the browser inside a wallet app" : "a payment or a Safe on the public network, a real wallet extension, and the browser inside a wallet app");
