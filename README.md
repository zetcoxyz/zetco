# ZETCO

ZETCO is for people who get paid on Robinhood Chain and do not want every payer to see their whole wallet. Give someone your wallet address and they can read your balance and everyone who ever paid you. With ZETCO you share one payment address, and each payer sends ETH or USDG to a new one-time address calculated from it. Savings can go into a Safe where every withdrawal waits 24 hours and a second key can stop it.

Pay quietly. Store safely. Get paid without exposing your wallet.

## Read this before anything else

This repository is the code of the ZETCO site and its contracts. The site is open at https://zetco.xyz, and the project posts on X as [@zetcoxyz](https://x.com/zetcoxyz).

- **It separates payments, it does not hide them.** Amounts, times, the paying wallet and the one-time address stay public. Moving money from a one-time address to your main wallet links the two for everyone to see.
- **The contracts are on Robinhood Chain.** `ZetcoPay` and `ZetcoSafeFactory` were deployed on 25 December 2026. They have no owner, no fee, no pause and no upgrade, so a mistake in them cannot be repaired.
- **Experimental, with no independent review yet.** Use amounts you can afford to lose. A Safe takes at most 0.25 ETH and 500 USDG in deposits.
- **Nobody can restore your keys.** Lose the key file or its password, and the payments you have not moved are gone.
- **A Safe holds ETH and USDG only.** Any other token sent to a Safe, or straight to ZetcoPay, stays there for good.
- **Only the owner of a Safe can withdraw.** Anyone can name your wallet as guardian or recovery address in a Safe of their own. What you pay into it is theirs.
- **Nobody is notified of a Safe withdrawal yet.** If a thief has the owner key and the guardian does not act within 24 hours, the thief gets the money.
- **Planned, not built:** a proof for one payment, withdrawal notifications, bulk payments. Hiding amounts is research. Nothing here promises any value for $ZETCO.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface components: home, docs, app, wallet, site. |
| `src/config/` | `brand.ts` (name, ticker, token address, links) and `contracts.ts` (deployed addresses, roles, limits). |
| `src/lib/stealth/` | One-time addresses, key file, payment links, with test vectors. |
| `src/lib/` | Chain reads, the RPC relay and its rate limits, shared texts. |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`). |
| `scripts/` | `verify-deployment`, the artifact builder, the explorer kit, a local RPC relay. |
| `public/` | Static images. |
| `.github/workflows/` | Typecheck, lint, site tests and contract tests on every push. |

## Run the tests

Node.js 22 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The four fork tests are skipped unless you ask for them: run `node scripts/rpc-relay.mjs 49601` in one terminal and `FORK=true forge test --match-contract Fork --fork-url http://127.0.0.1:49601` in another.

### What was checked for this snapshot

25 December 2026: typecheck and lint without errors, `npm test` 76 passed and 0 failed, a production build, `forge test` 47 passed (unit, fuzz and invariant tests with two thieves acting at random), and the fork suite 4 passed with the real USDG and announcer contracts. The whole site was also used in Chrome against a local copy of the chain, with 95 checks passed: ETH and USDG arrived at one-time addresses and were moved out, one Safe withdrawal was refused before 24 hours, one was paid after 24 hours, and one was cancelled by the guardian. The simulation on `/evidence` was run separately in Chrome with the deployed contracts, with 57 checks passed at widths from 320 to 1440: the payment was accepted, the right key found it, another key did not, the Safe refused one second too early, and a silent RPC gave an error and no result. A flood of 55 Safes made by a stranger, repeated notes, damaged links and a phone browser were part of the first run.

Not run: any payment or Safe on the public network, a real wallet extension, and the browser inside a wallet app. The browser runs used a stand-in wallet or none, and their scripts are not part of this repository.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7600. Everything works without configuration. Connect with a wallet in your browser, or open `/evidence#try` for a simulation that needs none.

## Contracts

| Contract | Address |
|---|---|
| ZetcoPay | [`0x7fdfada2463cbde36a7e5ba2f5ee994963f2c3a0`](https://robinhoodchain.blockscout.com/address/0x7fdfada2463cbde36a7e5ba2f5ee994963f2c3a0) |
| ZetcoSafeFactory | [`0xc4868a26a6889ab0123c134f1065b29dfdf2ef01`](https://robinhoodchain.blockscout.com/address/0xc4868a26a6889ab0123c134f1065b29dfdf2ef01) |

`ZetcoPay` forwards ETH or USDG to a one-time address and announces it through the shared ERC-5564 announcer in the same transaction. It keeps no balance and takes no fee.

`ZetcoSafeFactory` creates a `ZetcoSafe`. A Safe has an owner, a guardian and a recovery address, and nobody can change them, the 24 hours or the limits later. The owner asks for a withdrawal and can complete it from 24 hours to 8 days after asking. The guardian can do one thing, as soon as guardian and recovery address have both confirmed: close the Safe and send everything to the recovery address.

A Safe pays out ETH and USDG only. Other tokens cannot be refused by any contract, and there is no function that takes them out again.

None of the contracts has an administrator, a pause or an upgrade. The issuer of USDG can pause USDG, freeze an address or wipe a frozen balance, and no contract here can prevent that.

Contracts already on the chain that ZETCO uses and does not own:

| Contract | Address |
|---|---|
| ERC-5564 announcer | `0x55649E01B5Df198D18D95b5cc5051630cfD45564` |
| ERC-6538 registry | `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` |
| USDG | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` |
| Multicall3, only to read many Safes at once | `0xcA11bde05977b3631167028862bE2a173976CA11` |

## Verify a deployment

```
npm run verify-deployment -- \
  --pay 0x7fdfada2463cbde36a7e5ba2f5ee994963f2c3a0 \
  --pay-tx 0xd2eb230929b8b6eaba750e42bcb29a5afa0867d1848ac69e988b264a2195c1ef \
  --factory 0xc4868a26a6889ab0123c134f1065b29dfdf2ef01 \
  --factory-tx 0x86135819e920bfe95d29a8c9877bae586deacd7be719735a86c8f9307d63f38f
```

The script reads the chain and checks that the creation transaction carries exactly the code of this repository with the expected arguments, and that the running code is what it produces. It prints PASS or FAIL for each check.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Robinhood Chain RPC.** Requests that are the same for everyone may go through this site's relay. It takes a log request that ends at the newest block only from the current range, so one request never asks for more than about 486,000 blocks. Announcements are asked for in fixed ranges of 480,000 blocks shared by all visitors; the first range a browser asks for shows roughly when it last looked. Requests that name a wallet, a one-time address or a Safe go from the browser to a public RPC. That provider can see these addresses, the connected wallet and your IP address together.
- **Simulation.** `/evidence#try` asks a public RPC what the deployed contracts would do (`eth_simulateV1`), with throwaway keys and made-up ETH. Nothing is signed or sent. It covers ETH, not USDG, and it shows no wallet and no real fee.
- **Cloudflare.** Every visit to zetco.xyz passes through Cloudflare, which sees the IP address, the pages and the requests to our server. The part of a payment link after the # is not among them.
- **Finding payments.** The browser fetches every announcement and tries each one with the viewing key. The keys never leave the browser.
- **Small crowd.** Hardly any payments of this kind are made on Robinhood Chain so far. An unusual amount or a known time can be enough to guess who was paid.
- **Payment links.** Recipient, amount and note sit behind the # sign, which browsers do not send to a server. Whoever has the link can read all of it, and a link proves nothing about who wrote it. Most wallet apps on phones drop the part after the #, so the site offers to copy the full link before you leave.
- **Payment addresses.** ERC-5564 has no protection against a wrong character. Addresses and links made here carry a check (upper and lower case, and `check=` in links) and are refused when it does not fit. Plain addresses from other wallets work after a warning.
- **Long Safe lists.** The site reads every Safe that names a wallet, shows the ones the wallet owns or has confirmed first, and says so when the list is incomplete. Any Safe also opens by its address.

## Token

$ZETCO is the ZETCO token on Robinhood Chain. Contract address: `0x7f0ace5ba624c2919539016e97bbeedd8fd00b1c`, also on https://zetco.xyz/token. Any other address with this name is not ours. 28,047,764 $ZETCO (2.80% of the supply) are in HoodLock lock 870 until 1 January 2027, 12:17 UTC: https://hoodlock.tech/proof/lock/870. It has no promised value. Payments, withdrawals and cancelling never depend on it. Token features are a Concept: larger batches and a lower price for bulk payments, and tools for teams, none of which exist yet.

## Deploy your own

Import the repository into a Next.js host with the preset Next.js and root `./`, or build the `Dockerfile`. The site runs without any variable. Behind a proxy, `TRUST_PROXY_HEADERS` and the address header are required: without them all visitors share one request limit and can block each other. Behind Cloudflare that is `TRUST_PROXY_HEADERS=1` and `CLIENT_IP_HEADER=cf-connecting-ip`.

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | your own RPC for the server | https URL |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | your own RPC for the browser, visible to visitors | https URL |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | shared rate limits over REST | https URL and token |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | the same, other names | https URL and token |
| `KV_REDIS_URL` or `REDIS_URL` | shared rate limits over Redis | redis:// or rediss:// URL |
| `STORE_KEY_PREFIX` | prefix of the keys in a shared store | text |
| `TRUST_PROXY_HEADERS` | required behind a proxy: read the visitor's address from your proxy | `1` |
| `CLIENT_IP_HEADER` | required behind Cloudflare: the header with the visitor's address | `cf-connecting-ip` |
| `TRUSTED_PROXY_HOPS` | without `CLIENT_IP_HEADER`: position from the right in X-Forwarded-For | number |

After the deploy, `/` answers 200 and `/api/health` answers JSON with `chainReachable`.

For your own contracts, use Foundry (`forge create` in `contracts/`). Deploy ZetcoPay (announcer, USDG) and ZetcoSafeFactory (USDG), write the addresses and transactions into `src/config/contracts.ts`, and run `verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test`, `npm run build` and `forge test` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, key files, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contracts, the key and address code, payment links, transaction building and the API routes are in scope; wallets, RPC providers, explorers and USDG itself are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Wallet logos in `public/wallets/` belong to their projects and only identify the wallet. The fixed values in `src/lib/stealth/sdk-vectors.json` were produced with the MIT-licensed stealth address SDK by ScopeLift. npm dependencies keep their own licenses. The ZETCO name, logo and artwork belong to the project and are not licensed for reuse as a brand.
