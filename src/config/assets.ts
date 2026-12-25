/*
 * The brand files, both in one ink on a transparent ground. scripts/make-assets.mjs makes the icons and the share image from the same two.
 * The letters stand next to the mark at the size and distance the brand's banner gives them, as parts of the mark's height.
 */
export const ASSETS = {
  mark: "/brand/zetco-mark.webp",
  letters: "/brand/zetco-letters.webp",
} as const;

export const LOCKUP = { letters: 174 / 280, gap: 67 / 280, ratio: 970 / 174 } as const;
