import type { ReactNode } from "react";

// A panel section: a header band in the section's colour (its class sets the colours), then its body.
export function Section(p: { title: string; className?: string; lead?: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className={`sec ${p.className ?? ""}`}>
      <header>
        {p.lead && <div className="lead">{p.lead}</div>}
        <h2>{p.title}</h2>
        {p.extra && <div className="extra">{p.extra}</div>}
      </header>
      {p.children}
    </section>
  );
}
