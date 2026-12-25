import Link from "next/link";
import { PayApp } from "@/components/app/PayApp";
import { Lead, Section } from "@/components/site/Section";
import { EXPERIMENTAL } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/pay", title: "Pay someone | ZETCO", description: "Pay ETH or USDG to a one-time address on Robinhood Chain. Recipient and amount are shown in full before your wallet opens." });

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top last n="02" kind="Pay someone" label="One transaction" title="Pay someone" em="without learning their wallet.">
        <Lead>The money goes to an address made for this one payment. The recipient finds it with their own key.</Lead>
        <PayApp />
        <p className="zt-small zt-ruled-note">{EXPERIMENTAL} Your own address, the amount and the time are public. A payment cannot be taken back. <Link className="zt-link" href="/evidence#try">Try it first without a wallet</Link></p>
      </Section>
    </div>
  );
}
