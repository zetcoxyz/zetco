import { Lead, Section } from "@/components/site/Section";
import { POWERS } from "@/config/contracts";
import { LOSS, PRIVACY_LIMITS, VISIBLE, type Point } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/limits", title: "What stays public, and how money can be lost | ZETCO", description: "Amounts, times and the sender's address stay visible. This page lists every limit of ZETCO in plain words." });

const Rules = ({ items }: { items: Point[] }) => (
  <div className="zt-plan">{items.map((v, i) => <article key={v.title} style={{ gridTemplateColumns: "minmax(0, 1fr) 30px" }}><div className="num">{i + 1}</div><div className="txt" style={{ gridColumn: 1 }}><h3>{v.title}</h3><p>{v.body}</p></div></article>)}</div>
);

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top n="01" kind="Public record" label="Read before use" title="What everyone" em="can still see.">
        <Lead>ZETCO separates payments from your wallet. It does not hide them.</Lead>
        <Rules items={VISIBLE} />
      </Section>
      <Section n="02" kind="Guessing" label="Privacy limits" title="Other ways" em="to connect you."><Rules items={PRIVACY_LIMITS} /></Section>
      <Section n="03" kind="Loss" label="Money at risk" title="How money" em="can be lost for good."><Rules items={LOSS} /></Section>
      <Section last n="04" kind="Powers" label="As the contracts enforce it" title="Who can do what.">
        <table className="zt-table"><thead><tr><th>Who</th><th>What they can do</th></tr></thead><tbody>{POWERS.map((p) => <tr key={p.who}><td>{p.who}</td><td>{p.can}</td></tr>)}</tbody></table>
      </Section>
    </div>
  );
}
