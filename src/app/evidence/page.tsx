import { Checks } from "@/components/app/Checks";
import { Trial } from "@/components/app/Trial";
import { Lead, Section } from "@/components/site/Section";
import { explorerAddress, explorerTx } from "@/config/brand";
import { DEPLOYED, EVIDENCE_TXS, FACTORY_ADDRESS, PAY_ADDRESS, contractsSentence, notTried } from "@/config/contracts";
import hashes from "@/lib/contracts/hashes.json";
import { CHECKS } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/evidence", title: "Evidence | ZETCO", description: "Try a payment and a Safe withdrawal as a simulation, and check the calculation and the contracts in your browser, without a wallet." });

export default function Page() {
  const rows: [string, string, string, string][] = [
    ["ZetcoPay", PAY_ADDRESS, DEPLOYED.payTx, hashes.ZetcoPay],
    ["ZetcoSafeFactory", FACTORY_ADDRESS, DEPLOYED.factoryTx, hashes.ZetcoSafeFactory],
  ];
  return (
    <div className="zt-wrap">
      <Section top n="01" id="try" kind="Try it" label="Simulation, no wallet needed" title="Try a payment" em="without any money.">
        <Lead>Four clicks. The deployed contracts answer, and nothing is sent.</Lead>
        <Trial />
      </Section>
      <Section n="02" kind="Evidence" label="No wallet needed" title="Check it yourself," em="on this page.">
        <Lead>Two checks that run when you click. If one fails, it says so.</Lead>
        <Checks />
        <p className="zt-small zt-ruled-note">The same facts for programs: <a className="zt-link" href="/api/proof" data-testid="proof-link">/api/proof</a> answers as JSON with contracts, powers, limits, test numbers and transactions.</p>
      </Section>
      <Section n="03" kind="Contracts" label="Robinhood Chain" title="The contracts.">
        <Lead>{contractsSentence()}</Lead>
        <table className="zt-table [&_td:first-child]:sm:whitespace-nowrap">
          <thead><tr><th>Contract</th><th>Address</th><th>sha256 of the creation code</th></tr></thead>
          <tbody>{rows.map(([n, a, t, h]) => <tr key={n}><td>{n}</td><td>{a ? <><a className="zt-link zt-hash" href={explorerAddress(a)}>{a}</a>{t ? <> <a className="zt-link" href={explorerTx(t)}>transaction</a></> : null}</> : "Not deployed yet"}</td><td><span className="zt-hash">{h}</span></td></tr>)}</tbody>
        </table>
        {EVIDENCE_TXS.length ? <ul className="zt-list">{EVIDENCE_TXS.map((t) => <li key={t.hash}>{t.what} <a className="zt-link zt-hash" href={explorerTx(t.hash)}>{t.hash}</a></li>)}</ul> : <p>There are no team transactions to show yet. They will be listed here, and only real ones.</p>}
      </Section>
      <Section last n="04" kind="Tests" label={CHECKS.date} title="What we ran." em="And what nobody ran yet.">
        <div className="zt-tiles">
          <div><span>Contract tests</span><strong>{CHECKS.contractTests}</strong><small>thieves, limits, random orders of calls</small></div>
          <div><span>On a chain copy</span><strong>{CHECKS.forkTests}</strong><small>with the real USDG and announcer</small></div>
          <div><span>Site tests</span><strong>{CHECKS.siteTests}</strong><small>including the published example</small></div>
        </div>
        <p>We also used the whole site in a real browser against a copy of the chain, and {CHECKS.browserChecks} checks passed. ETH and USDG reached one-time addresses and were moved out. In the Safe, one withdrawal was refused before 24 hours, one was paid after 24 hours, and one was cancelled by the guardian.</p>
        <p data-testid="not-run"><b>Nobody has run these yet:</b> {notTried(EVIDENCE_TXS.length)}.</p>
        <p>These are our own tests. Nobody outside the team has reviewed the contracts or this site.</p>
      </Section>
    </div>
  );
}
