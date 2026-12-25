"use client";

import { useEffect, useRef } from "react";
import { ASSETS } from "@/config/assets";

/*
 * The brand mark, large. Its ink parts around the pointer in small pieces and springs back to the exact mark, and the disc leans a
 * little toward the pointer. The server renders the mark as a plain picture, which stays when there is no script, no canvas or
 * reduced motion.
 */
const GRID = 64; // pieces per side
const SPRING = 0.09;
const DAMP = 0.8;
const REACH = 24; // in units of the 100-unit disc
const PUSH = 13;
const LEAN = 7;
const SWAY = 2.5; // degrees the disc moves by itself
const REST = 0.01; // a piece closer than this to its place, and as slow, is in its place

export function Badge() {
  const box = useRef<HTMLDivElement>(null);
  const disc = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const [root, plate, el] = [box.current, disc.current, canvas.current];
    const g = el?.getContext("2d");
    if (!root || !plate || !el || !g || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const n = GRID * GRID;
    const [dx, dy, vx, vy] = Array.from({ length: 4 }, () => new Float32Array(n));
    const home = (i: number) => ((i + 0.5) * 100) / GRID;
    const mark = new Image();
    const sheet = document.createElement("canvas");
    let size = 0;
    let whole = false; // the canvas shows the untouched mark
    let pointer: { x: number; y: number } | null = null;
    let [rx, ry] = [0, 0];
    let frame = 0;
    let seen = true;

    const fit = () => {
      const next = Math.round(root.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (!next || !mark.naturalWidth) return;
      size = el.width = el.height = sheet.width = sheet.height = next;
      const s = sheet.getContext("2d");
      if (!s) return;
      s.imageSmoothingQuality = "high";
      s.drawImage(mark, 0, 0, size, size);
      g.drawImage(sheet, 0, 0);
      whole = true;
      root.classList.add("live");
    };

    /** Moves every piece one step. True while at least one is out of its place. */
    const step = () => {
      let moving = false;
      for (let i = 0; i < n; i++) {
        let [tx, ty] = [0, 0];
        if (pointer) {
          const ax = home(i % GRID) - pointer.x;
          const ay = home(Math.floor(i / GRID)) - pointer.y;
          const d = Math.hypot(ax, ay);
          if (d < REACH) {
            const f = ((1 - d / REACH) ** 2 * PUSH) / (d || 1);
            tx = ax * f;
            ty = ay * f;
          }
        }
        vx[i] = (vx[i] + (tx - dx[i]) * SPRING) * DAMP;
        vy[i] = (vy[i] + (ty - dy[i]) * SPRING) * DAMP;
        dx[i] += vx[i];
        dy[i] += vy[i];
        if (!tx && !ty && Math.abs(dx[i]) + Math.abs(dy[i]) + Math.abs(vx[i]) + Math.abs(vy[i]) < REST) dx[i] = dy[i] = vx[i] = vy[i] = 0;
        else moving = true;
      }
      return moving;
    };

    const paint = (moving: boolean) => {
      if (!moving && whole) return;
      g.clearRect(0, 0, size, size);
      whole = !moving;
      if (whole) return void g.drawImage(sheet, 0, 0);
      const k = size / 100;
      const edge = (i: number) => Math.round((i * size) / GRID);
      for (let i = 0; i < n; i++) {
        const [left, top] = [edge(i % GRID), edge(Math.floor(i / GRID))];
        const [w, h] = [edge((i % GRID) + 1) - left, edge(Math.floor(i / GRID) + 1) - top];
        g.drawImage(sheet, left, top, w, h, left + dx[i] * k, top + dy[i] * k, w, h);
      }
    };

    const draw = (t: number) => {
      frame = 0;
      if (size) paint(step());
      const cap = (v: number) => Math.max(-LEAN, Math.min(LEAN, v));
      const lean = pointer
        ? { x: cap(-((pointer.y - 50) / 50) * LEAN), y: cap(((pointer.x - 50) / 50) * LEAN) }
        : { x: Math.sin(t / 1700) * SWAY, y: Math.cos(t / 2300) * SWAY };
      rx += (lean.x - rx) * 0.08;
      ry += (lean.y - ry) * 0.08;
      plate.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      tick();
    };
    const tick = () => {
      if (!frame && seen && document.visibilityState === "visible") frame = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = root.getBoundingClientRect();
      const p = { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
      pointer = p.x > -60 && p.x < 160 && p.y > -60 && p.y < 160 ? p : null;
    };
    const leave = () => (pointer = null);
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      tick();
    });
    const ro = new ResizeObserver(fit);
    mark.onload = fit;
    mark.src = ASSETS.mark;
    ro.observe(root);
    io.observe(root);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", tick);
    tick();
    return () => {
      cancelAnimationFrame(frame);
      seen = false;
      mark.onload = null;
      io.disconnect();
      ro.disconnect();
      root.classList.remove("live");
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  return (
    <div className="zt-badge" ref={box} role="img" aria-label="The ZETCO mark: a Z cut out of a dark disc" data-testid="badge">
      <div ref={disc}>
        <img src={ASSETS.mark} alt="" className="still" width={360} height={360} />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
    </div>
  );
}
