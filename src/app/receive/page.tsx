import { ReceiveApp } from "@/components/app/ReceiveApp";
import { Lead, Section } from "@/components/site/Section";
import { EXPERIMENTAL } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/receive", title: "Get paid | ZETCO", description: "Create a payment address in your browser, share a link or QR code, and find payments that arrive at one-time addresses." });

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top last n="01" kind="Get paid" label="Keys stay here" title="Get paid" em="at a new address each time.">
        <Lead>Your browser makes the keys, finds your payments and signs when you move them. We cannot see or restore any of it.</Lead>
        <ReceiveApp />
        <p className="zt-small zt-ruled-note">{EXPERIMENTAL} Amounts, times and the payer&apos;s wallet stay public. Moving money to your main wallet links the two.</p>
      </Section>
    </div>
  );
}
