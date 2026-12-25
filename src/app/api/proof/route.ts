import { BRAND, CHAIN } from "@/config/brand";
import { ANNOUNCER, REGISTRY, USDG } from "@/config/chainfacts";
import { DEPLOYED, EVIDENCE_TXS, FACTORY_ADDRESS, PAY_ADDRESS, POWERS, payLive, safeLive } from "@/config/contracts";
import hashes from "@/lib/contracts/hashes.json";
import { CHECKS, LOSS, PRIVACY_LIMITS, VISIBLE } from "@/lib/copy";
import { allowPublic, tooMany } from "@/lib/guard";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/proof: what the site claims, with the address or number behind it. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 30, 600))) return tooMany();
  return ok(
    {
      project: BRAND.name,
      what: BRAND.description,
      chain: { name: CHAIN.name, id: CHAIN.id },
      contracts: {
        ZetcoPay: { deployed: payLive(), address: PAY_ADDRESS || null, deployTx: DEPLOYED.payTx || null, creationCodeSha256: hashes.ZetcoPay },
        ZetcoSafeFactory: { deployed: safeLive(), address: FACTORY_ADDRESS || null, deployTx: DEPLOYED.factoryTx || null, creationCodeSha256: hashes.ZetcoSafeFactory },
      },
      builtOn: { erc5564Announcer: ANNOUNCER, erc6538Registry: REGISTRY, usdg: USDG },
      safe: { delayHours: 24, completeWithinDays: 7, maxEth: "0.25", maxUsdg: "500" },
      powers: POWERS,
      staysPublic: VISIBLE,
      privacyLimits: PRIVACY_LIMITS,
      waysToLoseMoney: LOSS,
      tests: CHECKS,
      evidenceTxs: EVIDENCE_TXS,
    },
    10,
  );
}
