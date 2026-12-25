import Link from "next/link";
import { ArrowRight, ArrowUp } from "@/components/site/Icons";
import { Lead, Row, Section } from "@/components/site/Section";
import { Badge } from "@/components/home/Badge";
import { Diagram } from "@/components/home/Diagram";
import { LINK_DESK, LINK_PHONE, PAY_DESK, PAY_PHONE, SAFE_PLAN } from "@/components/home/plans";
import { BRAND } from "@/config/brand";
import { payLive, safeLive } from "@/config/contracts";
import { EXPERIMENTAL, stages } from "@/lib/copy";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

export default function Home() {
  const on = payLive() && safeLive();
  return (
    <>
      <div className="zt-wrap">
        <section className="zt-hero">
          <div className="zt-hero-copy">
            <p className="zt-eyebrow"><span className="zt-square" />Payments and savings on Robinhood Chain</p>
            <h1>Get paid without<br /><em>exposing your wallet.</em></h1>
            <p className="zt-hero-intro">Share one payment address, and every payer sends to a different one. Only your keys open them. Savings can sit in a Safe where each withdrawal takes a day.</p>
            <div className="zt-actions">
              <Link href="/receive" className="zt-btn">Create a payment address</Link>
              <Link href="/evidence#try" className="zt-tlink">Try it without a wallet <ArrowRight size={14} /></Link>
            </div>
            <p className="zt-hero-status"><span className={`zt-dot ${on ? "" : "off"}`} />{on ? "Contracts deployed on Robinhood Chain" : "Contracts tested, not deployed yet"}</p>
          </div>
          <Badge />
          <div className="zt-foot"><span>One address per payment</span><span>{BRAND.slogan}</span></div>
        </section>
      </div>

      <div className="zt-wrap">
        <Section n="01" kind="Why ZETCO" id="purpose" aside={<>Look up your own wallet.<br />Everyone else can too.</>} title="Your customers can see" em="more than their bill.">
          <div className="zt-cols">
            <p>Give someone your wallet address and they can read your balance, your income and everyone who ever paid you. So can everyone they pass it to. An invoice should ask for one amount, not open the whole account.</p>
            <p>ZETCO gives each payer a different address. Two customers cannot tell from the addresses alone that they paid the same person. That holds until you bring the money together. Savings get a second protection: time.</p>
          </div>
          <div className="zt-objective"><i>What this does, and what it does not</i><p>It separates your payments from your wallet and from each other. It does not hide amounts, times or the wallet that pays.</p></div>
          <div className="zt-principles"><span>Keys stay with you</span><span>No account to open</span><span>No fee to ZETCO</span></div>
        </Section>

        <Section n="02" kind="How it works" id="architecture" label="ERC-5564 and ERC-6538" title="One address to share." em="A new one for each payment.">
          <Lead>Three parts work together: keys that never leave your browser, addresses used once, and contracts nobody can change.</Lead>
          <Row mark="A" title={<>The payer&apos;s page <br />makes a new address</>}>
            <p>The payer&apos;s page combines your payment address with a random number it uses once. The result is an ordinary address on Robinhood Chain that nobody has seen before. The money goes there, not to your wallet.</p>
            <div className="zt-eq"><span>(1)</span>
              <math aria-label="P equals S plus hash of r V times G"><mi>P</mi><mo>=</mo><mi>S</mi><mo>+</mo><mi>hash</mi><mo>(</mo><mi>r</mi><mi>V</mi><mo>)</mo><mi>G</mi></math>
            </div>
            <p className="zt-small">S and V are the two public keys in your payment address. r is the payer&apos;s random number. P is the one-time address.</p>
          </Row>
          <Row mark="B" title={<>Four keys, and <br />what each one does</>}>
            <p>Two private keys are made in your browser and encrypted with your password, in a file you keep. The other two are public and safe to show.</p>
            <div className="zt-stack">
              <div><small>finds payments, cannot move them</small><strong>Viewing key</strong><span>01</span></div>
              <div><small>moves money, with the viewing key</small><strong>Spending key</strong><span>02</span></div>
              <div><small>what you hand to a payer</small><strong>Payment address</strong><span>03</span></div>
              <div><small>holds one payment</small><strong>One-time address</strong><span>04</span></div>
            </div>
            <p>We never receive the private keys or the password. That also means nobody can restore them for you, so the file has to open once before your address appears.</p>
            <p className="zt-small">The key file format is written down in the handbook, so it opens without this site.</p>
          </Row>
          <div className="zt-inset" data-reveal="">
            <div className="zt-inset-head">
              <div><span className="zt-tag">Three equations</span></div>
              <div><p className="zt-eyebrow">How the match is made</p><h3>The note beside the money</h3><p>Each payment writes a short public note with the amount and the one-time address. Everyone can read the note. Only you and the payer can tell whom it is for.</p></div>
            </div>
            <div className="zt-notes">
              <div className="zt-note">
                <span className="zt-idx">First, the payer</span><h4>Leaves the note</h4>
                <p className="first">The page turns its random number into a public point and stores it with the payment.</p>
                <div className="zt-eq note"><span>(2)</span><math aria-label="R equals r G"><mi>R</mi><mo>=</mo><mi>r</mi><mi>G</mi></math></div>
                <p>R does not say whom the payment is for. r is made anew for every payment and is never stored.</p>
                <a href="https://eips.ethereum.org/EIPS/eip-5564" target="_blank" rel="noreferrer">Read ERC-5564</a>
              </div>
              <div className="zt-note">
                <span className="zt-idx">Then, you</span><h4>Find the payment</h4>
                <p className="first">Your browser tries every note with the viewing key and keeps the ones that fit.</p>
                <div className="zt-eq note"><span>(3)</span><math aria-label="v R equals r V"><mi>v</mi><mi>R</mi><mo>=</mo><mi>r</mi><mi>V</mi></math></div>
                <p>Both sides reach the same secret without sending it. All visitors download the same notes, so the request does not name you.</p>
                <a href="https://eips.ethereum.org/EIPS/eip-6538" target="_blank" rel="noreferrer">Read ERC-6538</a>
              </div>
              <div className="zt-note">
                <span className="zt-idx">Last, you</span><h4>Open the address</h4>
                <p className="first">The secret and your spending key s give the private key of that one address.</p>
                <div className="zt-eq note"><span>(4)</span><math aria-label="p equals s plus hash of v R"><mi>p</mi><mo>=</mo><mi>s</mi><mo>+</mo><mi>hash</mi><mo>(</mo><mi>v</mi><mi>R</mi><mo>)</mo></math></div>
                <p>It takes both of your keys to calculate p. The payer knows the address but cannot open it.</p>
                <Link href="/evidence">Run the check yourself</Link>
              </div>
            </div>
          </div>
          <Row mark="C" title={<>Who pays the fee <br />when money moves on</>}>
            <p>A new address holds no ETH, so it could not pay to send USDG on. Normally the payer adds a very small amount of ETH to a USDG payment, and the one-time address pays its own fee. A payment in ETH pays its fee out of itself.</p>
            <div className="zt-eq"><span>(5)</span>
              <math aria-label="m equals b minus g times f"><mi>m</mi><mo>=</mo><mi>b</mi><mo>−</mo><mi>g</mi><mo>·</mo><mi>f</mi></math>
            </div>
            <p className="zt-small">Moving ETH. m arrives, b is the balance, g the gas limit and f the highest price per gas. What the network does not charge stays behind.</p>
            <p>Without that ETH, the one-time address signs a permission, and the wallet that receives the USDG sends it and pays. Both ways were tested with the real USDG token on a copy of Robinhood Chain. The issuer of USDG can still freeze any address.</p>
          </Row>
        </Section>

        <Section n="03" kind="Ways to ask" id="payments" label="ETH and USDG" title="Ask by link, by code" em="or by plain address." last>
          <Lead>The payer compares the recipient, sends one transaction, and the money goes straight to an address made for it.</Lead>
          <div className="zt-cards" data-reveal="">
            <div className="zt-card"><span className="zt-idx">In a message</span><h3>Link</h3><dl><div><dt>Carries</dt><dd>Amount and note</dd></div><div><dt>Our server</dt><dd>Gets nothing after #</dd></div></dl></div>
            <div className="zt-card"><span className="zt-idx">Face to face</span><h3>QR code</h3><dl><div><dt>Carries</dt><dd>The same link</dd></div><div><dt>Made</dt><dd>In your browser</dd></div></dl></div>
            <div className="zt-card"><span className="zt-idx">For other wallets</span><h3>Address</h3><dl><div><dt>Carries</dt><dd>Your public keys</dd></div><div><dt>Typing errors</dt><dd>Caught by a check</dd></div></dl></div>
          </div>
          <div className="zt-callout" data-reveal=""><span className="zt-idx">Fee to ZETCO</span><strong>0</strong><p>The payment contract has no owner and no way to take a fee. You pay only the fee of the network.</p></div>
          <Diagram id="pay" title="A payer's browser makes a one-time address, the ZetcoPay contract forwards the money, and three payments land at three different addresses." desk={PAY_DESK} phone={PAY_PHONE} />
        </Section>
      </div>

      <section className="zt-band" id="visible">
        <div className="zt-wrap">
          <div className="zt-band-head">
            <div className="title"><p className="zt-eyebrow">What stays public</p><h2>Moving the money<br /><em>can give you away.</em></h2></div>
            <div className="intro"><span className="zt-tag">Read before use</span><p>Amounts, times and the paying wallet stay on the public record. When you move money from a one-time address to your main wallet, everyone can see that the two belong together.</p></div>
          </div>
          <Diagram id="link" title="A payer pays a one-time address. Moving that money to a main wallet joins the two on the public record." desk={LINK_DESK} phone={LINK_PHONE} />
          <div className="zt-explain"><p>The amounts and times in this drawing are examples. The payer always knows which one-time address is yours and can tell others.</p></div>
          <div className="zt-method">
            <div className="steps">
              <p className="zt-eyebrow">One payment, start to end</p>
              <ol className="zt-steps">
                <li><strong>A new address.</strong> The payer&apos;s browser calculates it from yours.</li>
                <li><strong>The payment.</strong> One transaction sends ETH or USDG there. For USDG, a signed permit for exactly this amount comes first.</li>
                <li><strong>The note.</strong> The same transaction writes it, so no payment arrives without one.</li>
                <li><strong>The search.</strong> Your browser reads the notes and recognises yours. You can be offline until then.</li>
                <li><strong>The onward move.</strong> You send the money on. This is the step that ties the address to the destination.</li>
              </ol>
            </div>
            <div className="eq">
              <h3>What connects payments</h3>
              <div className="zt-eq note bare"><span>(6)</span><math aria-label="link equals same amount or close time or same destination"><mi>link</mi><mo>=</mo><mi>amount</mi><mo>+</mo><mi>time</mi><mo>+</mo><mi>destination</mi></math></div>
              <p>Any of these clues can be enough to connect payments. Hardly anybody uses one-time addresses on Robinhood Chain so far, so the crowd you stand in is small.</p>
              <p className="zt-small"><Link className="zt-link" href="/limits">All limits on one page</Link></p>
            </div>
          </div>
        </div>
      </section>

      <div className="zt-wrap">
        <Section n="05" kind="Savings" id="safe" label="0.25 ETH and 500 USDG at most" title="Every withdrawal" em="waits a full day.">
          <div className="zt-safe">
            <div className="words" data-reveal="">
              <p className="lead">For 24 hours after a request, a second key can still stop it.</p>
              <p>A ZETCO Safe holds ETH and USDG only. You name a guardian and a recovery address when you create it. The guardian can do one thing: close the Safe and send everything in it to that recovery address.</p>
              <p>Nobody can change the wait, the guardian or the recovery address afterwards. A thief with your main key cannot, and neither can you or ZETCO.</p>
              <div className="mt-6">
                <div className="zt-rule"><span>01</span><p>The owner asks. Destination and amount are fixed from then on.</p></div>
                <div className="zt-rule"><span>02</span><p>24 hours pass. The owner may take the request back, the guardian may cancel it.</p></div>
                <div className="zt-rule"><span>03</span><p>The owner completes it within the next 7 days. Later it is void.</p></div>
              </div>
            </div>
            <div className="fig"><Diagram id="safe" title="A Safe, an open request after the owner asks, and two ends: paid out after 24 hours, or everything to the recovery address when the guardian cancels." desk={SAFE_PLAN} /></div>
          </div>
          <p className="zt-small zt-ruled-note">{EXPERIMENTAL} Nobody is notified of a withdrawal request yet, so somebody has to look. If nobody does, a thief with the main key gets the money after 24 hours. <Link className="zt-link" href="/safe">Open the ZETCO Safe page</Link></p>
        </Section>

        <Section n="06" kind="Payment links" id="links" label="Link and QR code" title="An invoice" em="our server never reads.">
          <div className="zt-cols">
            <p>Put the amount and a short note into a link. Everything sits behind the # sign, the part of a web address that browsers keep to themselves. The payer sees the full recipient and the amount before a wallet opens.</p>
            <p>The note is never written to the chain. The link is not encrypted, so whoever gets it can read all of it. It proves nothing about who wrote it: compare the recipient before you pay.</p>
          </div>
          <div className="zt-apps"><span>An invoice with a number</span><span>A code at the counter</span><span>An open amount for tips</span></div>
          <p className="zt-small sm:text-right">Our server sees that somebody opened the page /pay, and from which IP address. It does not see the link&apos;s content. <Link className="zt-link" href="/pay">Pay a link</Link></p>
        </Section>

        <Section n="07" kind="What's next" id="roadmap" label="State of the work" title="What is built," em="and what comes later.">
          <Lead>Planned items do not exist yet. They have no date, and nothing on this site depends on them.</Lead>
          <div className="zt-plan">
            {stages(on).map((s, i) => (
              <article key={s.title} data-reveal="">
                <div className="num">{ROMAN[i]}</div>
                <div className="txt"><h3>{s.title}</h3><p>{s.body}</p></div>
                <div className={`state ${s.tone}`}>{s.state}</div>
              </article>
            ))}
          </div>
          <div className="zt-papers">
            <Link className="zt-paper" href="/evidence"><span className="zt-idx">Evidence</span><strong>Try and check it without a wallet</strong><ArrowRight size={18} /></Link>
            <Link className="zt-paper" href="/docs"><span className="zt-idx">Handbook</span><strong>Every step and format</strong><ArrowRight size={18} /></Link>
          </div>
          <p className="zt-plain">Every way we know to lose money here is on the <Link className="zt-link" href="/limits">limits page</Link>. Read it before you use ZETCO with real money.</p>
        </Section>

        <section className="zt-close" data-reveal="">
          <p className="zt-eyebrow">ZETCO on Robinhood Chain</p>
          <h2>Pay quietly.<br /><em>Store safely.</em></h2>
          <p>A new address for each payment,<br />and a day to stop a withdrawal.</p>
          <a href="#top" className="zt-tlink">Top of the page <ArrowUp size={14} /></a>
        </section>
      </div>
    </>
  );
}
