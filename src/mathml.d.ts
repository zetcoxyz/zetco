import "react";

/* The few MathML elements the formulas use; React renders them but does not type them. */
type M = React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      math: M;
      mi: M;
      mo: M;
    }
  }
}
