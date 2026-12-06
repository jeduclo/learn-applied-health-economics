import Link from "next/link";
import { availableDays } from "@/lib/content";
import { COURSE, MODULES, PARTS } from "@/lib/modules";
import { VIDEOS } from "@/content/videos";

export default function Home() {
  const ready = new Set(availableDays());
  const videos = Object.values(VIDEOS).filter(Boolean).length;
  return (
    <div className="page">
      <section className="hero">
        <div className="eyebrow">Quebec–Ontario corridor · 100 days · ~5 h a day + 30 min French</div>
        <h1>{COURSE.title}</h1>
        <p className="lead">{COURSE.subtitle}</p>
        <Link href="/setup" className="cta">Start here: set up your computer (Codespaces or Windows) →</Link>
        <div className="stats">
          <div><b>{COURSE.totalDays}</b><span>days</span></div>
          <div><b>{MODULES.length}</b><span>modules</span></div>
          <div><b>250k</b><span>synthetic adults</span></div>
          <div><b>{ready.size}/{COURSE.totalDays}</b><span>lessons written</span></div>
          <div><b>{videos}/{COURSE.totalDays}</b><span>videos published</span></div>
        </div>
      </section>

      <section className="card">
        <h2>What you will be able to do</h2>
        <p>
          Turn Ontario and Quebec administrative health data into the evidence payers and HTA agencies ask for: clean cohorts and
          costs, causal estimates from real-world data, policy evaluations, cost-effectiveness and budget-impact models, and a
          bilingual submission dossier for CDA-AMC and INESSS.
        </p>
        <p>
          You work with one synthetic population for 100 days: <b>Corridor Health</b>, 250,000 adults with physician, hospital and
          drug-plan records shaped like the files at ICES, CIHI and RAMQ. One seeded script makes the data, so every student gets
          the same numbers and every method is checked against a known answer.
        </p>
      </section>

      {Object.entries(PARTS).map(([part, name]) => (
        <section key={part}>
          <h2 className="part-title">Part {part} · {name}</h2>
          <div className="module-grid">
            {MODULES.filter((m) => m.part === Number(part)).map((m) => {
              const days = m.lastDay - m.firstDay + 1;
              const done = Array.from({ length: days }, (_, i) => m.firstDay + i).filter((d) => ready.has(d)).length;
              return (
                <Link key={m.slug} href={`/module/${m.slug}`} className="module-card" style={{ ["--c" as string]: m.color }}>
                  <div className="mc-top"><span className="mc-num">Module {m.number}</span><span>Days {m.firstDay}–{m.lastDay}</span></div>
                  <h3>{m.title}</h3>
                  <p>{m.summary}</p>
                  <div className="mc-progress"><div style={{ width: `${(100 * done) / days}%` }} /></div>
                  <div className="mc-foot">{done}/{days} lessons written · Capstone: {m.capstone}</div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      <p className="footer-note">Corridor Health is a synthetic population. All people, prices, fees and course codes are invented.</p>
    </div>
  );
}
