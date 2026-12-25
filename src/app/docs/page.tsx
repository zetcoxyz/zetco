import Link from "next/link";
import { ArrowRight } from "@/components/site/Icons";
import { Section } from "@/components/site/Section";
import { Bar, Exchange, Mono, Step, Table } from "@/components/docs/Doc";
import { LOCK, BRAND, CHAIN, DOMAIN_LIVE, TOKEN, explorerAddress, hasGithub } from "@/config/brand";
import { ANNOUNCER, MULTICALL, REGISTRY, USDG } from "@/config/chainfacts";
import { DEPLOYED, EVIDENCE_TXS, FACTORY_ADDRESS, PAY_ADDRESS, POWERS, contractsSentence, notTried, payLive, safeLive } from "@/config/contracts";
import { CHECKS, GAS } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";
import { ANNOUNCEMENT_TOPIC } from "@/lib/stealth/note";

export const metadata = pageMeta({ path: "/docs", title: "Handbook | ZETCO", description: "Keys, payments, the Safe, contracts, payment links and formats of ZETCO, step by step." });

const n = (v: number) => v.toLocaleString("en-US");
const Address = ({ a }: { a: string }) => (a ? <a className="zt-link zt-hash" href={explorerAddress(a)} target="_blank" rel="noreferrer">{a}</a> : <>Not deployed yet</>);
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a className="zt-link" href={href} target="_blank" rel="noreferrer">{children}</a>;

export default function Page() {
  return (
    <div className="zt-wrap">
      <Section top n="00" kind="Handbook" label="Fixed in the contracts" title="The ZETCO handbook.">
        <div className="zt-tiles">
          <div><span>Coins</span><strong>2</strong><small>ETH and USDG</small></div>
          <div><span>Fee to ZETCO</span><strong>0</strong><small>you pay the network fee</small></div>
          <div><span>Chain id</span><strong>{CHAIN.id}</strong><small>{CHAIN.name}</small></div>
          <div><span>Wait in the Safe</span><strong>24 hours</strong><small>for every withdrawal</small></div>
          <div><span>Time to complete</span><strong>7 days</strong><small>then the request is void</small></div>
          <div><span>Safe limit</span><strong>0.25 ETH</strong><small>and 500 USDG in deposits</small></div>
        </div>
        <p className="zt-small">{contractsSentence()}</p>
        <div className="zt-papers three">
          <Link className="zt-paper" href="/receive"><span className="zt-idx">Money in</span><strong>Get paid</strong><ArrowRight size={18} /></Link>
          <Link className="zt-paper" href="/pay"><span className="zt-idx">Money out</span><strong>Pay someone</strong><ArrowRight size={18} /></Link>
          <Link className="zt-paper" href="/safe"><span className="zt-idx">Money kept</span><strong>Open a Safe</strong><ArrowRight size={18} /></Link>
        </div>
      </Section>

      <Section n="01" kind="Basics" id="overview" label="The short version" title="What ZETCO does for you.">
        <ul className="zt-list">
          <li>Every payment lands at an address made for it. Amounts, times and the paying wallet stay public.</li>
          <li>You share a payment address, a link or a QR code. The payer&apos;s browser calculates the one-time address from it, following ERC-5564.</li>
          <li>A Safe keeps ETH and USDG behind a wait of 24 hours. Once guardian and recovery address have confirmed, the guardian can cancel at any time and send everything to a recovery address.</li>
        </ul>
        <div className="zt-cards">
          <div className="zt-card"><span className="zt-idx">Money in</span><h3>Get paid</h3><dl><div><dt>Needs</dt><dd>A browser</dd></div><div><dt>Holds the keys</dt><dd>You</dd></div><div><dt>Contract</dt><dd>None</dd></div></dl></div>
          <div className="zt-card"><span className="zt-idx">Money out</span><h3>Pay someone</h3><dl><div><dt>Needs</dt><dd>A wallet</dd></div><div><dt>Transactions</dt><dd>One</dd></div><div><dt>Contract</dt><dd>ZetcoPay</dd></div></dl></div>
          <div className="zt-card"><span className="zt-idx">Money kept</span><h3>ZETCO Safe</h3><dl><div><dt>Needs</dt><dd>Three addresses</dd></div><div><dt>Wait</dt><dd>24 hours</dd></div><div><dt>Contract</dt><dd>ZetcoSafe</dd></div></dl></div>
        </div>
        <h3 className="zt-h3">Life of a withdrawal</h3>
        <div className="zt-bars">
          <Bar name="Owner" end="8 days" parts={[{ label: "Wait", size: 1 }, { label: "Complete the withdrawal, 7 days", size: 7, tone: "soft" }]} />
          <Bar name="Guardian" end="any time" parts={[{ label: "Can cancel and close it", size: 1 }]} />
          <Bar name="After day 8" end="no end" parts={[{ label: "Void. The money stays, the owner asks again", size: 1, tone: "none" }]} />
        </div>
        <ul className="zt-list">
          <li>ETH and USDG each have their own request. One never holds up the other.</li>
          <li>The owner may take a request back before it is paid. The money stays in the Safe.</li>
          <li>When the guardian cancels, the Safe closes for good and both coins go to the recovery address.</li>
        </ul>
        <h3 className="zt-h3">The chain it runs on</h3>
        <Table head={["Name", "Chain id", "Public RPC", "Look things up"]} rows={[[CHAIN.name, CHAIN.id, <span key="r" className="zt-hash">{CHAIN.publicRpc}</span>, <Out key="e" href={CHAIN.explorer}>Blockscout</Out>]]} />
        <p className="zt-plain">The site offers to add the network when you connect a wallet.</p>
      </Section>

      <Section n="02" kind="Token" id="token" label={TOKEN.isLive ? "Launched" : "Not launched yet"} title={`You never need ${BRAND.symbol}.`}>
        <Table head={["Question", "Short answer", "Where it is fixed"]} rows={[
          ["Contract address", TOKEN.isLive ? <span key="ca" className="zt-hash">{BRAND.ca}</span> : "None yet. Any token with this name today is not ours", <Link key="t" className="zt-link" href="/token">Token page</Link>],
          ...(LOCK.live ? [["Token lock", `${LOCK.amount} ${BRAND.symbol} (${LOCK.share}) until ${LOCK.until}`, <a key="l" className="zt-link" href={LOCK.proof} target="_blank" rel="noreferrer">HoodLock proof</a>]] : []),
          ["Needed to pay or be paid", "No", "ZetcoPay knows no token but USDG"],
          ["Needed to withdraw or cancel", "No", "ZetcoSafe knows no token but USDG"],
          ["Claim on money or fees", "None", "There is no fee to share"],
        ]} />
        <h3 className="zt-h3">What a payment costs</h3>
        <p className="zt-plain">ZETCO takes nothing. The network charges for each transaction, and these people pay it.</p>
        <Table head={["Step", "Who pays", "How"]} rows={[
          ["Make a payment address", "Nobody", "No transaction"],
          ["Pay ETH or USDG", "The payer", "One transaction. USDG first needs a signed permit, which is free"],
          ["Move ETH on", "The one-time address", "Everything goes out, minus the highest possible fee. A tiny rest stays"],
          ["Move USDG with a little ETH beside it", "The one-time address", "The payer added 0.00002 ETH for this"],
          ["Move USDG alone", "The receiving wallet", "It sends a permission the one-time address signed (EIP-3009)"],
          ["Create a Safe, ask, complete", "The owner", "One transaction each"],
        ]} />
        <ul className="zt-list">
          <li>Every move is public and links the two addresses. Moving several payments to one place links all of them.</li>
          <li>The 0.00002 ETH is a suggestion on the payment page. The payer can leave it out.</li>
        </ul>
        <h3 className="zt-h3">Token features (Concept)</h3>
        <Table head={["Feature", "State", "Depends on"]} rows={[
          ["Larger batches in bulk payments", "Concept", "Bulk payments, which are planned"],
          ["A lower price for bulk payments", "Concept", "Bulk payments ever carrying a fee"],
          ["Tools for teams that pay many people", "Concept", "Bulk payments, which are planned"],
        ]} />
      </Section>

      <Section n="03" kind="Addresses" id="contracts" label="Robinhood Chain" title="Our contracts, and shared ones.">
        <p className="zt-plain">ZETCO holds none of your money. These are the contracts behind the site, besides the Safes people create. Each one opens on the explorer.</p>
        <Table head={["Contract", "Address", "Whose"]} rows={[
          ["ZetcoPay", <Address key="a" a={PAY_ADDRESS} />, "Ours, no owner"],
          ["ZetcoSafeFactory", <Address key="a" a={FACTORY_ADDRESS} />, "Ours, no owner"],
          ["ERC-5564 announcer", <Address key="a" a={ANNOUNCER} />, "Shared"],
          ["ERC-6538 registry", <Address key="a" a={REGISTRY} />, "Shared"],
          ["USDG", <Address key="a" a={USDG} />, "Its issuer"],
          ["Multicall3", <Address key="a" a={MULTICALL} />, "Shared, reads only"],
        ]} />
        <p className="zt-plain">Our two addresses come from one place in the code, so every page shows the same ones.</p>
        <ul className="zt-list">
          <li>ZetcoPay forwards a payment in the same transaction. It has no function that pays out a balance, so a token sent straight to it is stuck.</li>
          <li>Each Safe is its own contract. The factory remembers which Safes it made, so the site can refuse a look-alike.</li>
        </ul>
      </Section>

      <Section n="04" kind="Who sees what" id="privacy" label="Chain, payer, server" title="What others learn about you.">
        <Table sides head={["Everyone can read", "Not written on the chain"]} rows={[
          ["The amount and the time of each payment", "Whom a payment is for. You and the payer know"],
          ["The wallet that paid", "Your payment address, unless you register or publish it"],
          ["The one-time address and its balance", "The note in a payment link"],
          ["Every move out of it, with the destination", "Your keys and your password"],
          ["A Safe: its three addresses, balance and requests", ""],
        ]} />
        <ul className="zt-list">
          <li>This does not hide payments. Strangers do not see that one is yours, as long as nothing else gives it away.</li>
          <li>Whoever paid you knows that the address is yours, and can tell others.</li>
          <li>A thief with only the viewing key could list your payments but not take them.</li>
          <li>Moving money takes both keys. The spending key alone cannot even find a payment.</li>
          <li>The public RPC provider sees which addresses your browser asks about, together with your IP address.</li>
          <li>Our server sees requests that are the same for every visitor. It sees no wallet, address or Safe.</li>
          <li>Hardly any payments of this kind exist on this chain so far. Time and amount alone can be enough for a guess. <Link className="zt-link" href="/limits">All limits</Link>.</li>
        </ul>
      </Section>

      <Section n="05" kind="Key file" id="keys" label="In your browser" title="Make it, test it, keep it.">
        <ol className="zt-ol">
          <Step title="Choose a password">on <Link className="zt-link" href="/receive">Get paid</Link>. At least 12 characters, and no simple pattern. You need no wallet.</Step>
          <Step title="Download the key file">and keep a second copy. Without it and its password, payments you have not moved are lost.</Step>
          <Step title="Open it once.">The site shows your payment address only after the file and the password have worked.</Step>
          <Step title="Send it out:">the address, a link or a QR code. Come back, unlock and look for payments whenever you like.</Step>
        </ol>
        <ul className="zt-list">
          <li>Nobody can reset the password or send you the file again. We never had either.</li>
          <li>On a shared computer, remove the keys from the browser when you are done. Other open tabs let go of them too.</li>
          <li>The file stays readable without this site. Its format is described under <a className="zt-link" href="#integration">Formats</a>.</li>
        </ul>
      </Section>

      <Section n="06" kind="Paying" id="paying" label="ETH or USDG" title="Pay someone.">
        <ol className="zt-ol">
          <Step title="Open the link">you received, or paste a payment address on <Link className="zt-link" href="/pay">Pay someone</Link>.</Step>
          <Step title="Compare">the recipient and the amount. If the page says the address carries no check, compare every group of it with the recipient.</Step>
          <Step title="On a phone">copy the full link first and paste it into the browser of your wallet app. Most wallet apps drop the part after the # sign.
            <pre className="zt-code">{`${BRAND.url}/pay#to=st:robinhoodchain:0x...\n                    &asset=USDG&amount=25&note=Invoice%207&check=...`}</pre>
          </Step>
          <Step title="Connect and confirm.">For ETH, one transaction. For USDG, first a signed permit for exactly this amount.</Step>
        </ol>
        <Table head={["Page", "What it takes"]} rows={[[<Link key="p" className="zt-link" href="/pay">{BRAND.domain}/pay</Link>, "A link, a payment address, or a wallet address that is in the ERC-6538 registry"]]} />
        <h3 className="zt-h3">Before you confirm</h3>
        <ul className="zt-list">
          <li>A payment cannot be taken back. A link proves nothing about who wrote it.</li>
          <li>Your wallet, the amount and the time become public. The page repeats this before you pay.</li>
          <li>Paying to a plain wallet address only works when that wallet has registered a payment address.</li>
          <li>The amount in a link is checked together with the recipient. A link with a changed amount is refused.</li>
        </ul>
      </Section>

      <Section n="07" kind="Safe" id="safe" label="Experimental, small limits" title="Set up a Safe and run it.">
        <div className="zt-tiles">
          <div><span>Wait</span><strong>24 hours</strong><small>by chain time</small></div>
          <div><span>Then open for</span><strong>7 days</strong><small>later the request is void</small></div>
          <div><span>ETH limit</span><strong>0.25</strong><small>for deposits</small></div>
          <div><span>USDG limit</span><strong>500</strong><small>for deposits</small></div>
          <div><span>Roles</span><strong>3</strong><small>owner, guardian, recovery</small></div>
          <div><span>Can be changed</span><strong>Nothing</strong><small>make a new Safe instead</small></div>
        </div>
        <ol className="zt-ol">
          <Step title="Name a guardian and a recovery address">on <Link className="zt-link" href="/safe">ZETCO Safe</Link>. All three addresses must differ, and are best kept on different devices.</Step>
          <Step title="Let both confirm once.">Before that the Safe refuses deposits. A mistyped address shows up while it is still empty.</Step>
          <Step title="Deposit">ETH and USDG only. Any other token stays there for good.</Step>
          <Step title="Ask, wait, complete.">If the request is not yours, the guardian cancels. Everything goes to the recovery address and the Safe closes.</Step>
        </ol>
        <ul className="zt-list">
          <li>Nobody sends you a message about a withdrawal yet. Notifications are planned. Until then somebody has to look at the Safe every day.</li>
          <li>A thief with the owner key gets the money after 24 hours if the guardian does nothing.</li>
          <li>A thief holding both the guardian key and the recovery one takes everything at once. Keep those two far apart.</li>
          <li>If the owner and the guardian key are both lost, the money cannot be moved by anyone.</li>
          <li>Anyone can name your wallet in a Safe of their own. Check the owner before you pay in: only the owner can withdraw.</li>
        </ul>
      </Section>

      <Section n="08" kind="What you need" id="devices" label="Any current browser" title="A browser, sometimes a wallet.">
        <p className="zt-plain">Keys, links and searches run in the browser. Only sending a transaction needs a wallet or a little ETH.</p>
        <Table head={["", "Getting paid", "Paying", "Safe owner", "Guardian"]} rows={[
          ["Uses", "Browser", "Browser and wallet", "Browser and wallet", "Browser and wallet"],
          ["Needs a wallet", "Only to collect USDG that came without ETH", "Yes", "Yes", "Yes"],
          ["ETH for fees", "Normally none", "A little", "A little", "A little, kept ready"],
          ["Must keep", "Key file and password", "Nothing of ours", "Wallet key, link of the Safe", "Wallet key"],
          ["Must look", "When expecting money", "Before confirming", "Every day", "Every day"],
        ]} />
        <h3 className="zt-h3">Gas and tests</h3>
        <Table head={["On a copy of the chain", "What we got"]} rows={[
          ["Pay ETH", `${n(GAS.payEth)} gas`],
          ["Pay USDG with a permit and a little ETH", `${n(GAS.payUsdg)} gas`],
          ["Create a Safe", `${n(GAS.createSafe)} gas`],
          ["Ask for a withdrawal", `${n(GAS.request)} gas`],
          ["Complete a withdrawal", `${n(GAS.complete)} gas`],
          ["Guardian cancels", `${n(GAS.cancel)} gas`],
          ["Deploy ZetcoPay", `${n(GAS.deployPay)} gas`],
          ["Deploy ZetcoSafeFactory", `${n(GAS.deployFactory)} gas`],
          ["Contract tests passed", String(CHECKS.contractTests)],
          ["Tests with the real USDG and announcer", String(CHECKS.forkTests)],
          ["Site tests passed", String(CHECKS.siteTests)],
          ["Checks in a real browser", String(CHECKS.browserChecks)],
        ]} />
        <ul className="zt-list">
          <li>Gas is the highest value in our own test run on {CHECKS.date}. On the public network a data fee is added.</li>
          <li>Opening the key file takes about 64 MB of memory for a moment. That is what makes guessing the password slow.</li>
          <li>Not tried yet: {notTried(EVIDENCE_TXS.length)}.</li>
        </ul>
      </Section>

      <Section n="09" kind="Self-check" id="checks" label="No wallet needed" title="Test our claims yourself.">
        <ol className="zt-ol">
          <Step title="Try a payment and a Safe.">The <Link className="zt-link" href="/evidence#try">simulation</Link> asks the deployed contracts what they would do with throwaway keys. Nothing is sent.</Step>
          <Step title="Run the calculation.">The <Link className="zt-link" href="/evidence">Evidence</Link> page repeats the example published with ERC-5564 in your browser and says whether the result is the same.</Step>
          <Step title="Read the claims as data.">Contracts, powers, limits, risks and test numbers in one answer.
            <pre className="zt-code">{`curl -s ${BRAND.url}/api/proof`}</pre>
          </Step>
          <Step title="Compare the code.">With the source code at hand, the script checks that a deployed contract is exactly what the repository builds.
            <pre className="zt-code">{`npm install\nnpm run verify-deployment -- \\\n  --pay ${DEPLOYED.pay || "0x..."} \\\n  --pay-tx ${DEPLOYED.payTx || "0x..."} \\\n  --factory ${DEPLOYED.factory || "0x..."} \\\n  --factory-tx ${DEPLOYED.factoryTx || "0x..."}`}</pre>
          </Step>
          <Step title="Repeat the tests.">
            <pre className="zt-code">{"npm test\ncd contracts && bash setup.sh && forge test"}</pre>
          </Step>
          <Step title="Ask the server how it is."><Mono>chainReachable</Mono> is true when our server reached the network with the right chain id.
            <Exchange ask={`curl -s ${BRAND.url}/api/health`} answer={`{\n  "ok": true,\n  "chainReachable": true,\n  "chainId": ${CHAIN.id},\n  "latestBlock": ...,\n  "payDeployed": ${payLive()},\n  "safeFactoryDeployed": ${safeLive()}\n}`} />
          </Step>
        </ol>
        {DOMAIN_LIVE ? null : <p className="zt-plain">{BRAND.domain} does not open this site yet. Until it does, replace the address in these commands with the one you are reading this on.</p>}
      </Section>

      <Section n="10" kind="Formats" id="integration" label="Links and formats" title="Addresses, links and files.">
        <p className="zt-plain">Use this when your own shop or tool asks for money and has to notice that it came. None of it needs our server.</p>
        <ol className="zt-ol">
          <Step title="Payment address.">One per recipient. It holds two public keys, 33 bytes each.
            <pre className="zt-code">{"st:robinhoodchain:0x<spending public key><viewing public key>"}</pre>
            <ul className="zt-list">
              <li>Capital letters carry a check, as in ERC-55. Take the 132 lower-case digits as text: d1 = keccak256(text), d2 = keccak256(d1), d3 = keccak256(d2).</li>
              <li>The letter at position i is a capital when hex digit i of d1 d2 d3 is 8 or more. A mixed spelling that does not fit is refused.</li>
              <li>An address in one case only is a plain ERC-5564 address. It works after a warning.</li>
            </ul>
          </Step>
          <Step title="Make a link.">Leave out <Mono>amount</Mono> to let the payer choose. A note has at most 80 characters.
            <Exchange labels={["Fields", "Link"]} ask={"to      payment address\nasset   ETH or USDG\namount  decimal number\nnote    plain text\ncheck   8 hex digits"} answer={`${BRAND.url}/pay\n  #to=st:robinhoodchain:0x...\n  &asset=USDG\n  &amount=25\n  &note=Invoice%207\n  &check=...`} />
          </Step>
          <Step title="Calculate the check.">The first 8 digits of a hash over all fields. Address in lower case, amount in the smallest unit or empty.
            <Exchange labels={["Input", "Check"]} ask={"address|asset|amount|note"} answer={"keccak256(input), digits 1 to 8"} />
            <ul className="zt-list">
              <li>It finds mistakes. It does not prove who wrote the link.</li>
              <li>A field that appears twice, or one that does not belong, makes the site refuse the whole link.</li>
            </ul>
          </Step>
          <Step title="Find payments.">Read all notes of the announcer and try each one with the viewing key. The first byte of the metadata, the view tag, sorts most of them out quickly.
            <Exchange ask={`{"method":"eth_getLogs",\n "params":[{\n  "address":"${ANNOUNCER.slice(0, 10)}...",\n  "topics":["${ANNOUNCEMENT_TOPIC.slice(0, 10)}...",\n            "0x00...01"],\n  "fromBlock":"0x...",\n  "toBlock":"0x..."}]}`} answer={'{"result":[{\n  "topics":["...", scheme,\n            one-time address,\n            caller],\n  "data":"ephemeral key, metadata",\n  "blockNumber":"0x...",\n  "transactionHash":"0x..."}]}'} />
            <ul className="zt-list">
              <li>Trust amounts only when the caller is ZetcoPay. It writes what really moved. Anybody can write a note with any other caller.</li>
              <li>Count one payment per transaction. A stranger may repeat a note.</li>
              <li>The official RPC refuses ranges of more than 500,000 blocks.</li>
            </ul>
          </Step>
          <Step title="Read the metadata.">One byte of view tag, then blocks of 56 bytes. ETH added to a USDG payment is a second block.
            <Table head={["Bytes", "What they hold"]} rows={[
              [<Mono key="1">4</Mono>, "Selector: 0xeeeeeeee for ETH, 0xa9059cbb for a token"],
              [<Mono key="2">20</Mono>, "Token address, or 0xEeee...EEeE for ETH"],
              [<Mono key="3">32</Mono>, "Amount in the smallest unit"],
            ]} />
          </Step>
          <Step title="Key file.">JSON. scrypt (N 65536, r 8, p 1) turns the password into an AES-256-GCM key. The encrypted part holds the spending key and the viewing key, 32 bytes each.
            <pre className="zt-code">{'{ "format": "zetco-keys", "version": 1, "metaAddress", "fromBlock",\n  "kdf": "scrypt", "n", "r", "p", "salt", "iv", "data" }'}</pre>
            <ul className="zt-list">
              <li>The authenticated text is <Mono>zetco-keys|1|payment address|first block</Mono>, so a changed file does not open.</li>
              <li>With this you can open the file without our site, also if the site is gone.</li>
            </ul>
          </Step>
        </ol>
      </Section>

      <Section n="11" kind="For coders" id="builders" label="ZetcoPay" title="Pay from your own code.">
        <p className="zt-plain">Any wallet or contract can call ZetcoPay. The transaction carries the money and the note together.</p>
        <Table head={["Function", "Sends", "Before it"]} rows={[
          [<Mono key="1">payETH</Mono>, "The ETH sent along", "Nothing"],
          [<Mono key="2">payUSDG</Mono>, "USDG, plus any ETH sent along", "An approval"],
          [<Mono key="3">payUSDGWithPermit</Mono>, "USDG, plus any ETH sent along", "A signed EIP-2612 permit"],
        ]} />
        <ol className="zt-ol">
          <Step title="Make a random number">r for this one payment, and never use it again. Its public point is the <Mono>ephemeralPubKey</Mono>, 33 bytes.</Step>
          <Step title="Calculate the address.">Hash the shared point in its compressed form, 33 bytes. ZETCO also finds payments made with the 64-byte form.</Step>
          <Step title="Call the contract.">
            <pre className="zt-code">{"payETH(address stealth, bytes ephemeralPubKey, bytes1 viewTag) payable"}</pre>
          </Step>
          <Step title="Check the receipt.">For USDG, look for the Transfer event. A green receipt alone does not prove that money moved in every USDG call.</Step>
        </ol>
        <Table head={["Point", "How it is handled"]} rows={[
          ["Scheme", "ERC-5564 scheme 1: secp256k1 with view tags"],
          ["Address with code", "Refused, a one-time address is always fresh"],
          ["Amount of zero", "Refused"],
          ["Balance kept", "None"],
        ]} />
      </Section>

      <Section n="12" kind="Functions" id="reference" label="Functions and routes" title="Every function and route.">
        <h3 className="zt-h3">ZetcoSafe</h3>
        <Table head={["Function", "What it is for"]} rows={[
          [<Mono key="1">confirm</Mono>, "Guardian and recovery address, once each"],
          [<Mono key="2">ready</Mono>, "True when both confirmed and the Safe is open"],
          [<Mono key="3">receive</Mono>, "Takes ETH up to the limit, from anyone"],
          [<Mono key="4">depositUSDG</Mono>, "Takes approved USDG up to the limit, from anyone"],
          [<Mono key="5">requestWithdrawal</Mono>, "Owner: fixes coin, destination and amount, starts the wait"],
          [<Mono key="6">cancelRequest</Mono>, "Owner: takes the request back"],
          [<Mono key="7">completeWithdrawal</Mono>, "Owner: pays out, from 24 hours to 8 days after asking"],
          [<Mono key="8">cancelToRecovery</Mono>, "Guardian: closes the Safe and sends everything to recovery"],
          [<Mono key="9">recover</Mono>, "Anyone, after closing: pushes what is left to recovery"],
          [<Mono key="10">requestOf</Mono>, "Destination, amount and times of an open request"],
        ]} />
        <h3 className="zt-h3">ZetcoSafeFactory</h3>
        <Table head={["Function", "What it is for"]} rows={[
          [<Mono key="1">createSafe</Mono>, "A new Safe owned by the caller"],
          [<Mono key="2">isSafe</Mono>, "True only for Safes made here"],
          [<Mono key="3">safeCount</Mono>, "Number of Safes made"],
          [<Mono key="4">safesCountOf</Mono>, "Number of Safes that name an address"],
          [<Mono key="5">safesOf</Mono>, "Those Safes, newest first, in pages"],
        ]} />
        <h3 className="zt-h3">This site</h3>
        <Table head={["Address", "What comes back"]} rows={[
          [<Mono key="1">GET /api/proof</Mono>, "Contracts, powers, limits, risks, tests and transactions as JSON"],
          [<Mono key="2">GET /api/health</Mono>, "Server state, chain id, newest block, what is deployed"],
          [<Mono key="3">POST /api/rpc</Mono>, "Relay for chain reads that are the same for everyone. Refuses anything that names a wallet"],
          [<Mono key="4">GET /llms.txt</Mono>, "The same facts as plain text"],
        ]} />
      </Section>

      <Section n="13" kind="Code" id="source" label={hasGithub ? "Open to read" : "Not public yet"} title="Where everything is kept.">
        <Table head={["Folder", "What is inside"]} rows={[
          [<Mono key="1">contracts/</Mono>, "The three contracts and their tests"],
          [<Mono key="2">src/lib/stealth/</Mono>, "One-time addresses, key file and payment links, with test values"],
          [<Mono key="3">src/app/</Mono>, "Pages and routes of this site"],
          [<Mono key="4">src/config/</Mono>, "Addresses, limits and names in one place"],
          [<Mono key="5">scripts/</Mono>, "Checks of a deployment, tools for builds and tests"],
        ]} />
        <ul className="zt-list">
          <li>{hasGithub ? <>The repository is <Out href={BRAND.github}>public</Out>, under the MIT License.</> : "The repository will be opened under the MIT License. Until then nobody outside the team can read or build the code."}</li>
          <li>Curve arithmetic, hashes and scrypt come from the noble libraries, with fixed versions. Encryption is the browser&apos;s own.</li>
        </ul>
      </Section>

      <Section n="14" kind="Powers" id="powers" label="As the contracts enforce it" title="Who can do what.">
        <Table head={["Who", "What they can do"]} rows={POWERS.map((p) => [p.who, p.can])} />
        <p className="zt-plain">The rules are fixed when a contract is deployed. A better version would be a new contract, and nobody could move your money into it for you.</p>
        <ul className="zt-list">
          <li>ZETCO cannot move or freeze your money. The issuer of USDG can freeze USDG, also in a Safe.</li>
          <li>Nobody outside the team has reviewed the contracts yet. A mistake in them could not be repaired after deployment.</li>
        </ul>
      </Section>

      <Section last n="15" kind="Go deeper" id="links" label="On other sites" title="Sources we build on.">
        <div className="zt-papers three">
          <a className="zt-paper" href={CHAIN.explorer} target="_blank" rel="noreferrer"><span className="zt-idx">Robinhood Chain</span><strong>Block explorer</strong><ArrowRight size={18} /></a>
          <a className="zt-paper" href="https://eips.ethereum.org/EIPS/eip-5564" target="_blank" rel="noreferrer"><span className="zt-idx">Standard</span><strong>ERC-5564</strong><ArrowRight size={18} /></a>
          <a className="zt-paper" href="https://eips.ethereum.org/EIPS/eip-6538" target="_blank" rel="noreferrer"><span className="zt-idx">Standard</span><strong>ERC-6538</strong><ArrowRight size={18} /></a>
        </div>
      </Section>
    </div>
  );
}
