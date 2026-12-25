import { ASSETS, LOCKUP } from "@/config/assets";

/** The mark and the name beside it. The link around it carries the accessible name. */
export function Lockup({ size = 30 }: { size?: number }) {
  const height = size * LOCKUP.letters;
  return (
    <span className="zt-lockup" style={{ gap: size * LOCKUP.gap }}>
      <img src={ASSETS.mark} alt="" width={size} height={size} />
      <img src={ASSETS.letters} alt="" className="zt-letters" width={Math.round(height * LOCKUP.ratio)} height={Math.round(height)} />
    </span>
  );
}
