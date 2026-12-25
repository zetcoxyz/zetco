import Link from "next/link";
import { BRAND, CHAIN, LOCK, hasGithub } from "@/config/brand";
import { FOOTER } from "@/config/nav";
import { CaPill } from "@/components/site/CaPill";
import { GithubIcon, KeyIcon, LockIcon, SendIcon, XIcon } from "@/components/site/Icons";
import { Lockup } from "@/components/site/Mark";

export function SiteFooter() {
  return (
    <>
      <footer className="zt-footer">
        <div className="zt-wrap">
          <div className="zt-footer-main">
            <div className="zt-footer-links">
              {FOOTER.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
              {BRAND.hasX ? <a href={BRAND.x} target="_blank" rel="noreferrer" aria-label="ZETCO on X"><XIcon size={15} /></a> : null}
              {hasGithub ? <a href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source code"><GithubIcon size={16} /></a> : null}
            </div>
            <Link href="/" aria-label="ZETCO home" className="max-sm:order-first"><Lockup size={38} /></Link>
          </div>
          <div className="pb-7">
            <CaPill testid="footer-ca" />
            {LOCK.live ? <a className="zt-link mt-3 inline-flex items-center gap-2 text-[13px]" href={LOCK.proof} target="_blank" rel="noreferrer" data-testid="footer-lock"><LockIcon size={14} />HoodLock proof {LOCK.id}</a> : null}
          </div>
          <div className="zt-footer-bottom"><span>© 2026 {BRAND.name}</span><span>{BRAND.slogan} On {CHAIN.name}.</span><a href="#site-privacy">What this site stores</a></div>
          <p className="zt-privacy" id="site-privacy">We set no cookies and use no visitor statistics, advertising or outside fonts. Our server counts requests per network address, to stop floods, and the host may keep ordinary server logs. Every visit passes through Cloudflare, which sees your IP address. Your key file stays encrypted in this browser&apos;s storage until you remove it. The public RPC provider and the explorer see what you ask them.</p>
        </div>
      </footer>
      <Link href="/pay" className="zt-pill l" aria-label="Pay someone"><SendIcon size={15} /><span>Pay someone</span></Link>
      <Link href="/receive" className="zt-pill r" aria-label="Get paid"><KeyIcon size={15} /><span>Get paid</span></Link>
    </>
  );
}
