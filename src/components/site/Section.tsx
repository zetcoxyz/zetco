/* A numbered section: the body on the left, its number and kind in the rail on the right. */
type Props = { n: string; kind: string; label?: string; aside?: React.ReactNode; title: string; em?: string; id?: string; top?: boolean; last?: boolean; children: React.ReactNode };

export function Section({ n, kind, label, aside, title, em, id, top = false, last = false, children }: Props) {
  const H = top ? "h1" : "h2";
  return (
    <section className={`zt-sec ${last ? "last" : ""}`} id={id}>
      <div className="zt-rail"><b>{n}</b><span>{kind}</span></div>
      <div className="zt-body">
        <div className="zt-head" data-reveal={top ? undefined : ""}>
          <div>{label ? <span className="zt-tag">{label}</span> : aside ? <p className="aside">{aside}</p> : null}</div>
          <H>{title}{em ? <><br /><em>{em}</em></> : null}</H>
        </div>
        {children}
      </div>
    </section>
  );
}

export const Lead = ({ children }: { children: React.ReactNode }) => <p className="zt-lead"><span>{children}</span></p>;

export function Row({ mark, title, children }: { mark: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="zt-row" data-reveal="">
      <div className="label"><span>{mark}</span><h3>{title}</h3></div>
      <div className="content">{children}</div>
    </div>
  );
}
