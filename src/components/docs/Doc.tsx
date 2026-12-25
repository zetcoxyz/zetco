/* The pieces the documentation is made of: numbered steps, what you send and get side by side, tables, share bars. */
import type { ReactNode } from "react";

export const Mono = ({ children }: { children: ReactNode }) => <code className="zt-pre">{children}</code>;

export function Step({ title, children }: { title: string; children?: ReactNode }) {
  return <li><strong>{title}</strong>{children}</li>;
}

export function Exchange({ ask, answer, labels = ["You send", "You get"] }: { ask: string; answer: string; labels?: [string, string] }) {
  return (
    <div className="zt-io">
      <div><small>{labels[0]}</small><pre className="zt-code">{ask}</pre></div>
      <div><small>{labels[1]}</small><pre className="zt-code">{answer}</pre></div>
    </div>
  );
}

/** On phones the cells stand below each other, so each one repeats its column. `sides`: two equal columns, no row title. */
export function Table({ head, rows, sides = false }: { head: string[]; rows: ReactNode[][]; sides?: boolean }) {
  return (
    <table className={`zt-table ${sides ? "sides" : ""}`}>
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} data-head={head[k] && (sides || (k > 0 && head.length > 2)) ? head[k] : undefined}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** One row of parts. `size` is the share of the row; `tone` is ink, silver or hatched. */
export function Bar({ name, end, parts }: { name: string; end: string; parts: { label: string; size: number; tone?: "soft" | "none" }[] }) {
  return (
    <div className="zt-bar">
      <small>{end}</small>
      <div>{parts.map((p) => <span key={p.label} className={p.tone} style={{ flex: `${p.size} 1 0` }}>{p.label}</span>)}</div>
      <b>{name}</b>
    </div>
  );
}
