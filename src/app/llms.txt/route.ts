import { BRAND, CHAIN, LOCK, TOKEN, hasGithub } from "@/config/brand";
import { FACTORY_ADDRESS, PAY_ADDRESS, POWERS, contractsSentence, payLive, safeLive } from "@/config/contracts";
import { EXPERIMENTAL, LOSS, PRIVACY_LIMITS, VISIBLE, stages } from "@/lib/copy";

export function GET() {
  const list = (items: { title: string; body: string }[]) => items.map((i) => `- ${i.title}: ${i.body}`).join("\n");
  const text = `# ${BRAND.name}

> ${BRAND.description}

${contractsSentence()} ${EXPERIMENTAL}

Network: ${CHAIN.name} (${CHAIN.id})
ZetcoPay: ${PAY_ADDRESS || "not deployed yet"}
ZetcoSafeFactory: ${FACTORY_ADDRESS || "not deployed yet"}
${BRAND.symbol} token: ${TOKEN.isLive ? BRAND.ca : "not launched yet"}${LOCK.live ? `\nToken lock: ${LOCK.amount} ${BRAND.symbol} (${LOCK.share} of the supply) until ${LOCK.until}, ${LOCK.proof}` : ""}

Facts as JSON: ${BRAND.url}/api/proof
Evidence page: ${BRAND.url}/evidence
Simulation of a payment and a Safe, no wallet needed, nothing is sent: ${BRAND.url}/evidence#try
Handbook: ${BRAND.url}/docs
Apps: ${BRAND.url}/receive, ${BRAND.url}/pay, ${BRAND.url}/safe${BRAND.hasX ? `\nX: ${BRAND.x}` : ""}${hasGithub ? `\nSource code, MIT License: ${BRAND.github}` : ""}

## What stays public
${list(VISIBLE)}

## Other privacy limits
${list(PRIVACY_LIMITS)}

## How money can be lost
${list(LOSS)}

## Who can do what
${POWERS.map((p) => `- ${p.who}: ${p.can}`).join("\n")}

## State of the work
${stages(payLive() && safeLive()).map((s) => `- ${s.title} (${s.state}): ${s.body}`).join("\n")}
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
