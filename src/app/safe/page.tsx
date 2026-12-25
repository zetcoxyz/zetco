import { SafeApp } from "@/components/app/SafeApp";
import { Lead, Section } from "@/components/site/Section";
import { EXPERIMENTAL } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/safe", title: "ZETCO Safe | A 24 hour wait on every withdrawal", description: "Keep up to 0.25 ETH and 500 USDG in a contract where every withdrawal waits 24 hours and a guardian can send everything to a recovery address." });

const CASES: [string, string, string][] = [
  ["The owner key", "Can ask for a withdrawal and take it after 24 hours if nobody acts", "Guardian cancels, everything goes to recovery"],
  ["The guardian key", "Can close the Safe, which sends everything to your recovery address", "Nothing is lost; make a new Safe"],
  ["The recovery key", "Can do nothing alone", "Withdraw to a new Safe, keep the guardian from cancelling"],
  ["Guardian and recovery", "Takes everything at once", "Nothing. Keep these two far apart"],
  ["Owner and guardian", "Needs the 24 hours. The guardian key alone would only fill your recovery address", "Take the request back, or close the Safe with your copy of the guardian key"],
  ["Owner and recovery", "Waits 24 hours, or is paid at once if the guardian cancels", "Take requests back while you withdraw to a new Safe"],
  ["All three", "Takes everything", "Nothing. Do not keep all three under one seed phrase"],
];

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top n="03" kind="Savings" label="0.25 ETH and 500 USDG at most" title="ZETCO Safe." em="A day to notice, a key to stop it.">
        <Lead>A Safe holds ETH and USDG, nothing else. Every withdrawal waits 24 hours. Once guardian and recovery address have confirmed, the guardian can cancel at any time and send everything to the recovery address you chose at the start.</Lead>
        <SafeApp />
        <p className="zt-small zt-ruled-note">{EXPERIMENTAL} Any other coin or token sent to a Safe stays there for good. Everything about a Safe is public: its three addresses, its balance and its requests.</p>
      </Section>
      <Section last n="04" kind="Stolen or lost keys" label="Every row is tested" title="What a thief can do." em="And what you can do then.">
        <table className="zt-table">
          <thead><tr><th>Stolen</th><th>The thief</th><th>Your answer</th></tr></thead>
          <tbody>{CASES.map((c) => <tr key={c[0]}>{c.map((t) => <td key={t}>{t}</td>)}</tr>)}</tbody>
        </table>
        <div className="zt-cols">
          <p>If you lose the owner key, ask the guardian to cancel: the money goes to your recovery address. If you lose the guardian key, withdraw within the normal wait and make a new Safe.</p>
          <p>If the owner and the guardian key are both lost, nobody can move the money. If the recovery key is lost, the guardian must not cancel, because the money would go to an address nobody can use.</p>
        </div>
      </Section>
    </div>
  );
}
