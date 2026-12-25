/* Fixed addresses on Robinhood Chain (4663), read with eth_getCode and eth_call on 25 Dec 2026. */

/** USDG, 6 decimals. An upgradeable token its issuer can pause; it can also freeze an address or wipe its balance. */
export const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const;
/** The shared ERC-5564 announcer. Not ours. */
export const ANNOUNCER = "0x55649E01B5Df198D18D95b5cc5051630cfD45564" as const;
/** The shared ERC-6538 registry of payment addresses. Not ours. */
export const REGISTRY = "0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538" as const;
/** The shared Multicall3, used only to read many Safes in one request. Not ours. */
export const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;
