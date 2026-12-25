/* Statements that several pages, /api/proof and llms.txt share, so they never drift apart. */

export type Point = { title: string; body: string };

export const VISIBLE: Point[] = [
  { title: "The amount", body: "Everyone can read how much ETH or USDG each payment carries." },
  { title: "The time", body: "Every payment sits in a block with a public time." },
  { title: "The sender's address", body: "The wallet that pays is on the public record, and so is the one-time address it pays." },
  { title: "Every onward move", body: "Moving money from a one-time address to your main wallet links the two in public. So does moving several payments to one place." },
];

export const PRIVACY_LIMITS: Point[] = [
  { title: "The payer knows", body: "Whoever pays you knows which one-time address is yours, and can tell others." },
  { title: "Small crowd", body: "Hardly any payments of this kind are made on Robinhood Chain today. An unusual amount or a known time can be enough to guess who received it." },
  { title: "Your RPC provider", body: "To show balances, your browser asks a public RPC about each one-time address and about your connected wallet. That provider can see all of them together with your IP address. Opening an explorer link tells the explorer which address you look at." },
  { title: "This website's server", body: "To find payments, your browser asks our server for all notes in fixed ranges of blocks. The ranges are the same for every visitor. Which range a browser starts with shows roughly when it last looked. No wallet, address or Safe is named." },
  { title: "Cloudflare, in front of this site", body: "Every visit passes through Cloudflare before it reaches our server. Cloudflare sees your IP address, the pages you open and what your browser asks our server. The part of a payment link behind the # sign is not among it." },
  { title: "The optional registry", body: "Writing your payment address into the ERC-6538 registry tells everyone that your wallet accepts such payments. You do not need it to be paid with a link." },
];

export const LOSS: Point[] = [
  { title: "Lost key file or password", body: "Payments you have not moved yet are gone for good. Nobody can reset the password, and there is no copy with us." },
  { title: "Another coin sent to a Safe", body: "A Safe pays out ETH and USDG only. Any other token that reaches it stays there for good, and neither the owner nor the guardian can take it out. The same is true for tokens sent straight to the ZetcoPay contract. One-time addresses are no better place for them: this site moves only ETH and USDG." },
  { title: "Typed payment address", body: "One wrong character can lead to an address nobody can open. Addresses and links made here carry a check, and the site refuses them when it does not fit. Addresses from other wallets may carry none, so copy them and never type them." },
  { title: "Paying into someone else's Safe", body: "Only the owner of a Safe can withdraw. Anyone can name your wallet as guardian or recovery address, so a Safe in your list may belong to a stranger. What you put into it is theirs." },
  { title: "Fake site or changed link", body: "A payment cannot be taken back. A link proves nothing about who wrote it; compare the recipient with the person you want to pay." },
  { title: "Infected computer", body: "Your keys are readable on your device while they are unlocked. Malware there can take them." },
  { title: "Nobody watches the Safe", body: "A thief with the owner key gets the money after 24 hours if the guardian does not act. ZETCO sends no notifications yet, so somebody has to look." },
  { title: "Safe keys lost together", body: "If the owner and the guardian key are both lost, the money in the Safe cannot be moved by anyone. If the recovery key is lost, using the guardian's button loses the money." },
  { title: "The USDG issuer", body: "It can pause USDG, freeze an address and wipe a frozen balance. That covers one-time addresses and Safes." },
  { title: "A mistake in the code", body: "The contracts are new and nobody outside the team has reviewed them. They cannot be changed or stopped after deployment." },
];

export const EXPERIMENTAL = "Experimental, with no independent review yet. Use amounts you can afford to lose.";

export type Stage = { title: string; body: string; state: string; tone: "done" | "now" | "later" };
export const stages = (deployed: boolean): Stage[] => [
  { title: "One-time addresses", body: "Receive ETH or USDG at a new address for each payment, find it with your own keys, and move it on.", state: "Built and tested", tone: "done" },
  { title: "ZETCO Safe", body: "A 24 hour wait on every withdrawal, and a guardian who can send everything to a recovery address fixed in advance.", state: "Built and tested", tone: "done" },
  { title: "Payment links", body: "Recipient, amount and note in one link or QR code, kept in the part of the address that browsers do not send.", state: "Built and tested", tone: "done" },
  { title: "Contracts on mainnet", body: "ZetcoPay and ZetcoSafeFactory deployed on Robinhood Chain with verified source code.", state: deployed ? "Deployed" : "Waiting for deployment", tone: deployed ? "done" : "now" },
  { title: "Proof for one payment", body: "Show one chosen payment to an accountant or a customer without showing the others.", state: "Planned", tone: "later" },
  { title: "Withdrawal notifications", body: "A message when somebody asks for a withdrawal from your Safe.", state: "Planned", tone: "later" },
  { title: "Bulk payments", body: "Pay a list of people, each at their own one-time address, in one step.", state: "Planned", tone: "later" },
  { title: "Hidden amounts", body: "Keeping amounts off the public record needs zero-knowledge proofs and new contracts. We are only studying it.", state: "Idea, no date", tone: "later" },
];

/** What was run for this version, with the real numbers. */
export const CHECKS = { date: "25 December 2026", contractTests: 47, forkTests: 4, siteTests: 76, browserChecks: 95 };

/** Gas, the highest value seen, read from receipts of the browser run on a copy of Robinhood Chain (chain 4663, the real USDG and announcer). */
export const GAS = { payEth: 67_250, payUsdg: 161_961, createSafe: 1_335_826, request: 82_406, complete: 61_606, cancel: 87_649, deployPay: 686_859, deployFactory: 1_644_056 };
