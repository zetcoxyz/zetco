import type { Plan } from "./Diagram";

/* The drawings of the home page. */

const receiver = (n: string, coin: string, y: number, x = 784, w = 288) => ({ x, y, w, h: 86, left: true, lines: [{ t: `PAYMENT ${n}`, y: 23, size: 11, caps: true }, { t: coin, y: 49, size: 19 }, { t: "One-time address, used once", y: 73, soft: true }] });

/** One payer on the left, three addresses on the right. */
export const PAY_DESK: Plan = {
  w: 1080,
  h: 350,
  labels: [
    { t: "PAYER", x: 8, y: 16, size: 11.5, caps: true },
    { t: "ONE TRANSACTION", x: 396, y: 16, size: 11.5, caps: true },
    { t: "RECIPIENT", x: 784, y: 16, size: 11.5, caps: true },
  ],
  nodes: [
    { x: 8, y: 92, w: 296, h: 188, lines: [{ t: "Payment page", y: 35, size: 19 }, { t: "Reads your payment address", y: 70 }, { t: "Makes a fresh one-time address", y: 96 }, { t: "Shows recipient and amount", y: 122 }, { t: "RUNS IN THE PAYER'S BROWSER", y: 167, size: 11, caps: true, soft: true }] },
    { x: 396, y: 92, w: 316, h: 188, lines: [{ t: "ZetcoPay contract", y: 35, size: 19 }, { t: "Forwards the money at once", y: 70 }, { t: "Announces it, so you can find it", y: 96 }, { t: "Holds no balance, takes no fee", y: 122 }, { t: "NO OWNER, NO UPGRADE", y: 167, size: 11, caps: true, soft: true }] },
    receiver("1", "ETH", 38),
    receiver("2", "USDG", 143),
    receiver("3", "USDG", 248),
  ],
  wires: [
    { pts: [[304, 186, 0, 0], [387, 186, 1, 1]] },
    { pts: [[712, 166, 1, 1], [745, 166, 9, 1], [745, 81, 9, 2], [775, 81, 2, 2]] },
    { pts: [[712, 186, 1, 1], [775, 186, 3, 3]] },
    { pts: [[712, 206, 1, 1], [745, 206, 9, 1], [745, 291, 9, 4], [775, 291, 4, 4]] },
  ],
};

export const PAY_PHONE: Plan = {
  w: 340,
  h: 636,
  nodes: [
    { x: 4, y: 4, w: 332, h: 112, lines: [{ t: "Payment page", y: 34, size: 19 }, { t: "Makes a fresh one-time address", y: 62, size: 14 }, { t: "Runs in the payer's browser", y: 88, size: 14, soft: true }] },
    { x: 4, y: 160, w: 332, h: 112, lines: [{ t: "ZetcoPay contract", y: 34, size: 19 }, { t: "Forwards the money and announces it", y: 62, size: 14 }, { t: "Holds no balance, no owner", y: 88, size: 14, soft: true }] },
    receiver("1", "ETH", 328, 36, 300),
    receiver("2", "USDG", 432, 36, 300),
    receiver("3", "USDG", 536, 36, 300),
  ],
  wires: [
    { pts: [[170, 116, 0, 0], [170, 152, 1, 1]] },
    { pts: [[14, 272, 1, 1], [14, 371, 1, 2], [29, 371, 2, 2]] },
    { pts: [[14, 272, 1, 1], [14, 475, 1, 3], [29, 475, 3, 3]] },
    { pts: [[14, 272, 1, 1], [14, 579, 1, 4], [29, 579, 4, 4]] },
  ],
};

const dot = (t: string, x: number, y = 58) => ({ x, y, w: 68, h: 68, round: true, lines: [{ t, y: 45, size: 30, serif: true }] });

/** How moving money on joins two addresses again. */
export const LINK_DESK: Plan = {
  w: 1240,
  h: 372,
  labels: [
    { t: "Payer", x: 60, y: 40, mid: true, size: 14 },
    { t: "Known wallet", x: 60, y: 160, mid: true, size: 14 },
    { t: "One-time address", x: 609, y: 40, mid: true, size: 14 },
    { t: "Nobody's name on it", x: 609, y: 160, mid: true, size: 14 },
    { t: "Your main wallet", x: 1150, y: 40, mid: true, size: 14 },
    { t: "Now joined to the rest", x: 1150, y: 160, mid: true, size: 14 },
    { t: "Both steps are written down for everyone.", x: 609, y: 205, mid: true, size: 13 },
    { t: "WAITING HELPS A LITTLE. THE RECORD STAYS.", x: 1240, y: 366, size: 12.5, caps: true, end: true },
  ],
  nodes: [
    dot("P", 26),
    { x: 201, y: 36, w: 276, h: 110, plain: true, lines: [{ t: "PAYMENT", y: 30, size: 12, caps: true, soft: true }, { t: "25 USDG at 14:02", y: 58, size: 19 }, { t: "Amount and time in public", y: 87, size: 14, soft: true }] },
    dot("1", 575),
    { x: 741, y: 36, w: 276, h: 110, plain: true, lines: [{ t: "MOVING ON", y: 30, size: 12, caps: true, soft: true }, { t: "25 USDG at 14:09", y: 58, size: 19 }, { t: "This step makes the link", y: 87, size: 14, soft: true }] },
    dot("W", 1116),
    { x: 201, y: 244, w: 816, h: 86, plain: true, lines: [{ t: "Public record of Robinhood Chain", y: 35, size: 19 }, { t: "Sender, one-time address, amount, time and every later move", y: 64, size: 14, soft: true }] },
  ],
  wires: [
    { pts: [[103, 92, 0, 0], [192, 91, 1, 1]] },
    { pts: [[486, 91, 1, 1], [566, 92, 2, 2]] },
    { pts: [[652, 92, 2, 2], [731, 91, 3, 3]] },
    { pts: [[1026, 91, 3, 3], [1107, 92, 4, 4]] },
    { pts: [[339, 146, 1, 1], [339, 235, 1, 5]] },
    { pts: [[879, 146, 3, 3], [879, 235, 3, 5]] },
  ],
};

export const LINK_PHONE: Plan = {
  w: 340,
  h: 660,
  labels: [
    { t: "Payer", x: 220, y: 42, size: 14 },
    { t: "One-time address", x: 220, y: 280, size: 14 },
    { t: "Your main wallet", x: 220, y: 518, size: 14 },
  ],
  nodes: [
    dot("P", 136, 4),
    { x: 24, y: 108, w: 292, h: 98, plain: true, lines: [{ t: "PAYMENT", y: 27, size: 12, caps: true, soft: true }, { t: "25 USDG at 14:02", y: 53, size: 19 }, { t: "Amount and time in public", y: 79, size: 14, soft: true }] },
    dot("1", 136, 242),
    { x: 24, y: 346, w: 292, h: 98, plain: true, lines: [{ t: "MOVING ON", y: 27, size: 12, caps: true, soft: true }, { t: "25 USDG at 14:09", y: 53, size: 19 }, { t: "This step makes the link", y: 79, size: 14, soft: true }] },
    dot("W", 136, 480),
    { x: 4, y: 580, w: 332, h: 76, plain: true, lines: [{ t: "Public record", y: 31, size: 19 }, { t: "Both steps, readable by everyone", y: 57, size: 14, soft: true }] },
  ],
  wires: [
    { pts: [[170, 72, 0, 0], [170, 100, 1, 1]] },
    { pts: [[170, 206, 1, 1], [170, 234, 2, 2]] },
    { pts: [[170, 310, 2, 2], [170, 338, 3, 3]] },
    { pts: [[170, 444, 3, 3], [170, 472, 4, 4]] },
  ],
};

const box = (y: number, t: string, s: string) => ({ x: 6, y, w: 300, h: 78, lines: [{ t, y: 33, size: 20 }, { t: s, y: 59, size: 13.5, soft: true }], plain: true });

/** The Safe: the guardian's way out runs down the right side. */
export const SAFE_PLAN: Plan = {
  w: 400,
  h: 520,
  labels: [
    { t: "Owner asks", x: 156, y: 114, mid: true, size: 13.5 },
    { t: "24 hours pass", x: 156, y: 254, mid: true, size: 13.5 },
    { t: "Guardian cancels", x: 376, y: 262, size: 13, turn: true },
    { t: "Paid out or cancelled, never both.", x: 156, y: 510, mid: true, size: 13.5 },
  ],
  nodes: [box(6, "ZETCO Safe", "Up to 0.25 ETH and 500 USDG"), box(146, "Open request", "Destination and amount fixed"), box(286, "Paid out", "To the destination of the request"), box(402, "Recovery address", "Fixed when the Safe was made")],
  wires: [
    { pts: [[156, 122, 0, 0], [156, 138, 1, 1]] },
    { pts: [[156, 262, 1, 1], [156, 278, 2, 2]] },
    { pts: [[306, 185, 1, 1], [360, 185, 9, 1], [360, 441, 9, 3], [315, 441, 3, 3]] },
  ],
};
