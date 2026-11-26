import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "@/components/Markdown";
import { availableDays, getDay, moduleIntro } from "@/lib/content";
import { getModule, MODULES, PARTS } from "@/lib/modules";

export function generateStaticParams() {
  return MODULES.map((m) => ({ slug: m.slug }));
}

export default async function ModulePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = getModule(slug);
  if (!m) notFound();
  const ready = new Set(availableDays());
  const intro = moduleIntro(m.number)?.replace(/^# .*\n+/, "");
  const days = Array.from({ length: m.lastDay - m.firstDay + 1 }, (_, i) => m.firstDay + i);
  return (
    <div className="page" style={{ ["--c" as string]: m.color }}>
      <div className="crumbs"><Link href="/">Overview</Link> / Module {m.number}</div>
      <div className="module-head">
        <div className="eyebrow">Module {m.number} · Part {m.part} · {PARTS[m.part]} · Days {m.firstDay}–{m.lastDay}</div>
        <h1>{m.title}</h1>
        <p className="lead">{m.summary}</p>
      </div>
      <div className="two-col">
        <section className="card">
          <h2>Tools</h2>
          <div className="chips">{m.tools.map((t) => <span key={t} className="chip">{t}</span>)}</div>
        </section>
        <section className="card">
          <h2>Module capstone</h2>
          <p style={{ margin: 0 }}>{m.capstone}</p>
        </section>
      </div>
      <h2>The {days.length} days</h2>
      <div className="day-list">
        {days.map((d) => {
          const has = ready.has(d);
          return (
            <Link key={d} href={`/module/${m.slug}/day/${d}`} className={`day-card ${has ? "" : "soon"}`}>
              <div className="dc-num">Day {d}</div>
              <div className="dc-title">{getDay(d)?.title ?? m.days[d]}</div>
              <div className="dc-status">{has ? "Lesson ready" : "Notes soon"}</div>
            </Link>
          );
        })}
      </div>
      {intro && (
        <section className="card">
          <h2>About this module</h2>
          <Markdown source={intro} />
        </section>
      )}
    </div>
  );
}
