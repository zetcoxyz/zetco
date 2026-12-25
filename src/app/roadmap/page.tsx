import { Lead, Section } from "@/components/site/Section";
import { payLive, safeLive } from "@/config/contracts";
import { stages } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/roadmap", title: "What's next | ZETCO", description: "What is built, what waits for deployment, and what is only planned." });

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top last n="01" kind="What's next" label="State of the work" title="What is built." em="What is still planned.">
        <Lead>Planned items do not exist yet. They have no date, and nothing on this site depends on them.</Lead>
        <div className="zt-plan">{stages(payLive() && safeLive()).map((s, i) => <article key={s.title}><div className="num">{i + 1}</div><div className="txt"><h3>{s.title}</h3><p>{s.body}</p></div><div className={`state ${s.tone}`}>{s.state}</div></article>)}</div>
      </Section>
    </div>
  );
}
