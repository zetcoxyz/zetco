import Link from "next/link";

export default function NotFound() {
  return (
    <section className="zt-wrap zt-close">
      <p className="zt-eyebrow">404</p>
      <h1 className="mt-6">There is no page here.</h1>
      <p>The address may be mistyped.</p>
      <Link href="/" className="zt-tlink">Back to the start</Link>
    </section>
  );
}
