"use client";

import { useEffect, useRef } from "react";

/*
 * Line diagrams that give way to the pointer. A node moves up to 9 px away from it; every wire point follows the node it is tied to,
 * so arrows stay attached. Without script or with reduced motion the drawing simply stands still.
 */
export type Line = { t: string; y: number; size?: number; soft?: boolean; caps?: boolean; serif?: boolean };
export type Node = { x: number; y: number; w: number; h: number; round?: boolean; plain?: boolean; left?: boolean; lines: Line[] };
/** x, y, and the node whose movement each coordinate follows. */
export type Pt = [number, number, number, number];
export type Wire = { pts: Pt[]; dash?: boolean };
export type Label = { t: string; x: number; y: number; size?: number; caps?: boolean; end?: boolean; mid?: boolean; turn?: boolean };
export type Plan = { w: number; h: number; nodes: Node[]; wires: Wire[]; labels?: Label[] };

const REACH = 190;
const GIVE = 9;

const path = (w: Wire, off: { x: number; y: number }[]) => w.pts.map(([x, y, nx, ny], i) => `${i ? "L" : "M"}${(x + (off[nx]?.x ?? 0)).toFixed(1)} ${(y + (off[ny]?.y ?? 0)).toFixed(1)}`).join("");
const CAPS = { letterSpacing: "0.09em" } as const;

export function Diagram({ desk, phone, id, title }: { desk: Plan; phone?: Plan; id: string; title: string }) {
  return (
    <div className="zt-fig" data-testid={`fig-${id}`}>
      <Drawing plan={desk} id={`${id}-d`} title={title} className={phone ? "desk" : ""} />
      {phone ? <Drawing plan={phone} id={`${id}-p`} title={title} className="phone" /> : null}
    </div>
  );
}

function Drawing({ plan, id, title, className }: { plan: Plan; id: string; title: string; className: string }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = svg.current;
    const fig = el?.parentElement;
    if (!el || !fig) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) fig.classList.add("on");
      seen = e.isIntersecting;
      if (seen) tick();
    }, { threshold: 0.15 });
    let seen = false;
    let frame = 0;
    const nodes = [...el.querySelectorAll<SVGGElement>("[data-node]")];
    const wires = [...el.querySelectorAll<SVGPathElement>("[data-wire]")];
    const off = plan.nodes.map(() => ({ x: 0, y: 0 }));
    let p: { x: number; y: number } | null = null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = () => {
      frame = 0;
      let busy = false;
      plan.nodes.forEach((n, i) => {
        const [cx, cy] = [n.x + n.w / 2, n.y + n.h / 2];
        let [tx, ty] = [0, 0];
        if (p) {
          const [dx, dy] = [cx - p.x, cy - p.y];
          const d = Math.hypot(dx, dy);
          if (d < REACH) {
            const f = ((1 - d / REACH) * GIVE) / Math.max(d, 24);
            [tx, ty] = [dx * f, dy * f];
          }
        }
        off[i].x += (tx - off[i].x) * 0.16;
        off[i].y += (ty - off[i].y) * 0.16;
        if (Math.abs(tx - off[i].x) + Math.abs(ty - off[i].y) > 0.02) busy = true;
        nodes[i]?.setAttribute("transform", `translate(${off[i].x.toFixed(2)} ${off[i].y.toFixed(2)})`);
      });
      plan.wires.forEach((w, i) => wires[i]?.setAttribute("d", path(w, off)));
      if (busy) tick();
    };
    const tick = () => {
      if (!still && seen && !frame && document.visibilityState === "visible") frame = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      p = { x: ((e.clientX - r.left) / r.width) * plan.w, y: ((e.clientY - r.top) / r.height) * plan.h };
      const at = p;
      plan.nodes.forEach((n, i) => nodes[i]?.classList.toggle("hot", at.x > n.x && at.x < n.x + n.w && at.y > n.y && at.y < n.y + n.h));
      tick();
    };
    const leave = () => {
      p = null;
      nodes.forEach((n) => n.classList.remove("hot"));
      tick();
    };
    io.observe(el);
    if (!still) {
      el.addEventListener("pointermove", move, { passive: true });
      el.addEventListener("pointerleave", leave);
    }
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [plan]);

  return (
    <svg ref={svg} viewBox={`0 0 ${plan.w} ${plan.h}`} className={className} role="img" aria-label={title}>
      <defs>
        <marker id={`a-${id}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M1 1.5L8.5 5L1 8.5" fill="none" stroke="#17191d" strokeWidth="1.3" />
        </marker>
      </defs>
      {plan.wires.map((w, i) => <path key={i} data-wire className={`wire ${w.dash ? "dash" : ""}`} pathLength={w.dash ? undefined : 1} d={path(w, [])} markerEnd={`url(#a-${id})`} />)}
      {plan.nodes.map((n, i) => (
        <g key={i} data-node>
          {n.round ? <circle className="box" cx={n.x + n.w / 2} cy={n.y + n.h / 2} r={n.w / 2} style={{ fill: "var(--color-paper)" }} /> : <rect className="box" x={n.x} y={n.y} width={n.w} height={n.h} style={n.plain ? { fill: "transparent" } : undefined} />}
          {n.lines.map((l) => (
            <text key={l.t} x={n.left ? n.x + 16 : n.x + n.w / 2} y={n.y + l.y} textAnchor={n.left ? "start" : "middle"} fontSize={l.size ?? 13} style={{ ...(l.soft || l.caps ? { fill: "#383a40" } : {}), ...(l.caps ? CAPS : {}), ...(l.serif ? { fontFamily: "var(--font-serif)" } : {}) }}>
              {l.t}
            </text>
          ))}
        </g>
      ))}
      {plan.labels?.map((l) => (
        <text key={l.t + l.x + l.y} x={l.x} y={l.y} fontSize={l.size ?? 13} textAnchor={l.end ? "end" : l.mid ? "middle" : "start"} transform={l.turn ? `rotate(90 ${l.x} ${l.y})` : undefined} style={{ fill: "#5e6067", ...(l.caps ? CAPS : {}) }}>
          {l.t}
        </text>
      ))}
    </svg>
  );
}
