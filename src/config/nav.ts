export const ROUTES = ["/", "/receive", "/pay", "/safe", "/docs", "/limits", "/evidence", "/roadmap", "/token"] as const;

export type NavItem = { href: string; label: string };
/** Home: the sections of the page, then the documentation. */
export const HOME_NAV: NavItem[] = [
  { href: "/#purpose", label: "Why ZETCO" },
  { href: "/#architecture", label: "How it works" },
  { href: "/#payments", label: "Ways to ask" },
  { href: "/#safe", label: "Savings" },
  { href: "/#roadmap", label: "What's next" },
  { href: "/docs", label: "Handbook" },
];
/** Documentation: its own sections. */
export const DOCS_NAV: NavItem[] = [
  { href: "/docs#overview", label: "Basics" },
  { href: "/docs#keys", label: "Key file" },
  { href: "/docs#paying", label: "Paying" },
  { href: "/docs#safe", label: "Safe" },
  { href: "/docs#token", label: "Token" },
  { href: "/docs#contracts", label: "Addresses" },
  { href: "/docs#checks", label: "Self-check" },
  { href: "/docs#integration", label: "Formats" },
  { href: "/docs#builders", label: "For coders" },
  { href: "/docs#reference", label: "Functions" },
  { href: "/docs#source", label: "Code" },
];
/** Every other page: the apps, each one click away. */
export const APP_NAV: NavItem[] = [
  { href: "/receive", label: "Get paid" },
  { href: "/pay", label: "Pay someone" },
  { href: "/safe", label: "ZETCO Safe" },
  { href: "/limits", label: "Limits" },
  { href: "/evidence", label: "Evidence" },
  { href: "/docs", label: "Handbook" },
];
export type NavKind = "home" | "docs" | "app";
export const navKind = (path: string): NavKind => (path === "/" ? "home" : path === "/docs" ? "docs" : "app");
export const NAVS: Record<NavKind, NavItem[]> = { home: HOME_NAV, docs: DOCS_NAV, app: APP_NAV };

export const FOOTER: NavItem[] = [
  { href: "/receive", label: "Get paid" },
  { href: "/pay", label: "Pay someone" },
  { href: "/safe", label: "ZETCO Safe" },
  { href: "/docs", label: "Handbook" },
  { href: "/limits", label: "Limits" },
  { href: "/evidence", label: "Evidence" },
  { href: "/token", label: "Token" },
];
