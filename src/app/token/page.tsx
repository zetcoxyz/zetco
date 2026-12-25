import { CaPill } from "@/components/site/CaPill";
import { Lead, Section } from "@/components/site/Section";
import { BRAND, CHAIN, LOCK, TOKEN, explorerAddress } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} token | ZETCO`, description: `The ${BRAND.symbol} token on Robinhood Chain: its address, and what works without it.` });

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top last n="01" kind="Token" label={TOKEN.isLive ? "Launched" : "Not launched yet"} title={`The ${BRAND.symbol} token.`} em="Nothing here requires it.">
        <Lead>{TOKEN.isLive ? "This is the only token address of this project. Compare it before you buy anything." : "The token has not launched. Any token with this name that you find today is not ours."}</Lead>
        <CaPill testid="token-ca" />
        <div className="zt-tiles">
          <div><span>Name</span><strong>{BRAND.name}</strong><small>the ZETCO token</small></div>
          <div><span>Ticker</span><strong>{BRAND.symbol}</strong><small>one address only</small></div>
          <div><span>Chain id</span><strong>{CHAIN.id}</strong><small>{CHAIN.name}</small></div>
        </div>
        {LOCK.live ? (
          <div id="lock" data-testid="token-lock">
            <h3 className="zt-h3">Token lock</h3>
            <p>{LOCK.amount} {BRAND.symbol}, {LOCK.share} of the supply, went into a HoodLock contract and cannot leave it before {LOCK.until}. The rest of the supply is not part of this lock.</p>
            <p className="mt-3">
              <a className="zt-link" href={LOCK.proof} target="_blank" rel="noreferrer">Proof of lock {LOCK.id} on HoodLock</a>{" · "}
              <a className="zt-link" href={explorerAddress(LOCK.locker)} target="_blank" rel="noreferrer">Locker contract</a>
            </p>
            <p className="zt-small mt-3">HoodLock is a separate service. Its page says that the date can be moved later, never earlier. A lock says nothing about the price.</p>
          </div>
        ) : null}
        <h3 className="zt-h3">Works without the token</h3>
        <ul className="zt-list">
          <li>Creating a payment address, receiving, finding and moving payments.</li>
          <li>Paying someone and making payment links.</li>
          <li>Creating a Safe, withdrawing from it and cancelling. No token will ever be a condition for these.</li>
        </ul>
        <h3 className="zt-h3">Token features (Concept)</h3>
        <ul className="zt-list">
          <li>Concept: larger batches in bulk payments, once bulk payments exist.</li>
          <li>Concept: a lower price for bulk payments, should they ever carry a fee.</li>
          <li>Concept: tools for teams that pay many people.</li>
        </ul>
        <p className="zt-small mt-5">None of these features exist. The token carries no claim on money or fees.</p>
      </Section>
    </div>
  );
}
