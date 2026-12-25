// Single place to change project identity. Everything on the site reads from here.
// To publish the token contract address, replace the value of CA below. The footer, the token page and every explorer link derive
// from it. Anything that is not a 0x + 40 hex address is treated as "not launched yet".

/** Contract address of the $ZETCO token on Robinhood Chain. Any value that is not an address reads as "not launched yet". */
const CA: string = "0x7f0ace5ba624c2919539016e97bbeedd8fd00b1c";

/** True once the domain serves this site. While false, pages carry noindex. */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "ZETCO";
const TICKER = "ZETCO";
const DOMAIN = "zetco.xyz";
/** X account without the @. Empty hides every X link, twitter:site and sameAs. */
const X_HANDLE: string = "zetcoxyz";

export const BRAND = {
  name: NAME,
  slug: "zetco",
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  tagline: "Get paid without exposing your wallet.",
  slogan: "Pay quietly. Store safely.",
  description: "Receive ETH and USDG at a new address for every payment, and keep savings in a Safe that waits 24 hours before any withdrawal. On Robinhood Chain. Amounts, times and the sender stay public.",
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  /** Public source repository. An empty value hides every link to it. */
  github: "https://github.com/zetcoxyz/zetco" as string,
  ca: CA,
} as const;

/** True once BRAND.github points at an actual repository (owner/name). */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoints are the default. An operator can point the site at a private RPC with ROBINHOOD_RPC_URL
// (server) / NEXT_PUBLIC_ROBINHOOD_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

export const CHAIN = {
  id: 4663,
  hex: "0x1237",
  name: "Robinhood Chain",
  nativeSymbol: "ETH",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC,
  /** Other public endpoints, used for reads only when the one before does not answer. The first keeps no old event logs. */
  fallbackRpcs: ["https://robinhood-rpc.publicnode.com", "https://robinhood.drpc.org"],
  explorer: "https://robinhoodchain.blockscout.com",
} as const;

/** wallet_addEthereumChain parameters, used when the wallet does not know the chain yet (error 4902). */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: "Ether", symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
};

/**
 * The token lock on HoodLock, read from locks(870) of its locker contract on 25 Dec 2026. The site states the amount and the date, never
 * "locked now", so the text stays true after the date. An empty id hides it everywhere.
 */
const LOCK_ID: string = "870";
export const LOCK = {
  live: TOKEN.isLive && LOCK_ID.length > 0,
  id: LOCK_ID,
  proof: `https://hoodlock.tech/proof/lock/${LOCK_ID}`,
  locker: "0xD0f7d8c6e9f6D80c297bEbe4F7fD1B9C8125C32F",
  amount: "28,047,764",
  share: "2.80%",
  until: "1 January 2027, 12:17 UTC",
} as const;

export const explorerAddress = (address: string) => `${CHAIN.explorer}/address/${address}`;
export const explorerToken = (address: string) => `${CHAIN.explorer}/token/${address}`;
export const explorerTx = (hash: string) => `${CHAIN.explorer}/tx/${hash}`;

export function shortAddress(address: string, head = 6, tail = 4) {
  return address.length <= head + tail + 2 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`;
}
