"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/config/brand";
import { NAVS, navKind } from "@/config/nav";
import { payLive, safeLive } from "@/config/contracts";
import { ChevronLeft } from "@/components/site/Icons";
import { Lockup } from "@/components/site/Mark";
import { NavWallet } from "@/components/wallet/WalletButton";

/** The id of the section being read: the last one that entered the upper third of the window. Empty above the first. */
function useSection(ids: string): string {
  const [at, setAt] = useState("");
  useEffect(() => {
    const parts = ids.split(",").flatMap((id) => (id ? (document.getElementById(id) ?? []) : []));
    if (!parts.length) return;
    const io = new IntersectionObserver(
      (seen) => {
        const hit = seen.find((e) => e.isIntersecting);
        if (hit) setAt(hit.target.id);
        else if (parts[0].getBoundingClientRect().top > 0) setAt("");
      },
      { rootMargin: "-15% 0px -65%" },
    );
    parts.forEach((p) => io.observe(p));
    return () => io.disconnect();
  }, [ids]);
  return at;
}

/*
 * One header, three lists: the home page and the documentation list their own sections, every other page lists the apps. The state of
 * the contracts stands at the far right; the wallet stands next to it where a wallet is used.
 */
export function SiteHeader() {
  const path = usePathname();
  const kind = navKind(path);
  const items = NAVS[kind].map((n) => {
    const [page, id = ""] = n.href.split("#");
    return { ...n, id: page === path ? id : "" };
  });
  const section = useSection(items.map((n) => n.id).filter(Boolean).join());
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const on = payLive() && safeLive();
  const close = () => setOpenAt(null);
  return (
    <header className={`zt-header ${kind} ${open ? "open" : ""}`}>
      <div className="zt-wrap zt-header-in">
        {kind === "docs" ? <Link href="/" className="zt-home" aria-label="Back to the ZETCO home page"><ChevronLeft size={16} /><span>{BRAND.domain}</span></Link> : null}
        {kind === "docs" ? <a href="#top" className="zt-brand" aria-label="Top of the page"><Lockup /></a> : <Link href="/" className="zt-brand" aria-label="ZETCO home"><Lockup /></Link>}
        <button type="button" className="zt-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpenAt(open ? null : path)}>
          {open ? "Close" : "Menu"} <span className="zt-lines" aria-hidden="true" />
        </button>
        <nav className="zt-nav" id="site-nav" aria-label={kind === "docs" ? "Sections" : "Main"}>
          {items.map((n) =>
            n.id ? (
              <a key={n.href} href={`#${n.id}`} onClick={close} aria-current={section === n.id ? "location" : undefined}>{n.label}</a>
            ) : (
              <Link key={n.href} href={n.href} onClick={close} aria-current={path === n.href ? "page" : undefined}>{n.label}</Link>
            ),
          )}
        </nav>
        <div className="zt-tail">
          <a href={kind === "home" ? "#roadmap" : "/roadmap"} className="zt-status" data-testid="site-status"><span className={`zt-dot ${on ? "" : "off"}`} />{on ? "Deployed" : kind === "docs" ? "Not live" : "Not deployed"}</a>
          {kind === "docs" ? null : <NavWallet onlyConnected={kind === "home"} />}
        </div>
      </div>
    </header>
  );
}
