/* Display helpers. Amounts arrive as integers and are formatted without floating-point drift. */

function decimal(v: bigint, decimals: number, max: number, min = 0): string {
  const base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, "0").slice(0, max).replace(/0+$/, "").padEnd(min, "0");
  const whole = (v / base).toLocaleString("en-US");
  return frac ? `${whole}.${frac}` : whole;
}

export const ethFromWei = (wei: string | bigint, digits = 6) => decimal(BigInt(wei), 18, digits);


export const utc = (t: number) => new Date(t * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
