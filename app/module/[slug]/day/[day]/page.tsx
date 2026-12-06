import Link from "next/link";
import { notFound } from "next/navigation";
import LessonTabs from "@/components/LessonTabs";
import Markdown from "@/components/Markdown";
import TimePlan from "@/components/TimePlan";
import Video from "@/components/Video";
import { getDay } from "@/lib/content";
import { COURSE, getModule, MODULES, moduleForDay } from "@/lib/modules";
import { VIDEOS } from "@/content/videos";

export function generateStaticParams() {
  return MODULES.flatMap((m) =>
    Array.from({ length: m.lastDay - m.firstDay + 1 }, (_, i) => ({ slug: m.slug, day: String(m.firstDay + i) })),
  );
}

export const dynamicParams = false;

function inlineCode(s: string) {
  return s.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}

function titleOf(d: number) {
  return getDay(d)?.title ?? moduleForDay(d)?.days[d] ?? `Day ${d}`;
}

export async function generateMetadata({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  return { title: `Day ${day}: ${titleOf(Number(day))}` };
}

export default async function DayPage({ params }: { params: Promise<{ slug: string; day: string }> }) {
  const { slug, day: dayParam } = await params;
  const n = Number(dayParam);
  const m = getModule(slug);
  if (!m || moduleForDay(n)?.slug !== slug) notFound();
  const day = getDay(n);
  const prev = n > 1 ? n - 1 : null;
  const next = n < COURSE.totalDays ? n + 1 : null;
  const link = (d: number) => `/module/${moduleForDay(d)!.slug}/day/${d}`;
  return (
    <div className="page" style={{ ["--c" as string]: m.color }}>
      <div className="crumbs">
        <Link href="/">Overview</Link> / <Link href={`/module/${m.slug}`}>Module {m.number}</Link> / Day {n}
      </div>
      <div className="module-head">
        <div className="eyebrow">Module {m.number} · {m.short} · Day {n} of {COURSE.totalDays}</div>
        <h1>{titleOf(n)}</h1>
        {day?.intro && <div className="lead"><Markdown source={day.intro} /></div>}
      </div>
      {n === 1 && (
        <p className="setup-note">New here? <Link href="/setup">Set up your computer first</Link>: about an hour, once, in GitHub Codespaces or on Windows.</p>
      )}
      <Video url={VIDEOS[n]} day={n} />
      {day ? (
        <>
          {day.checklist.length > 0 && (
            <section className="card outcomes">
              <h2>By the end of today you can</h2>
              <ul>{day.checklist.map((c) => <li key={c}>{inlineCode(c.replace(/^I can /, "").replace(/^I /, ""))}</li>)}</ul>
            </section>
          )}
          <TimePlan plan={day.plan} />
          {day.sections.length > 0 && (
            <section className="card toc">
              <h2>In this lesson</h2>
              <ul>{day.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ul>
            </section>
          )}
          <LessonTabs
            lesson={<Markdown source={day.lesson} />}
            french={day.french ? <Markdown source={"## Bloc français (30 min)\n\n" + day.french} /> : null}
          />
        </>
      ) : (
        <section className="card">
          <h2>Notes soon</h2>
          <p>This lesson is part of Module {m.number}: <b>{m.title}</b>. Its notes will appear here when they are published.</p>
          <p className="muted">{m.summary}</p>
        </section>
      )}
      <nav className="pager">
        {prev ? <Link href={link(prev)}>← Day {prev}: {titleOf(prev)}</Link> : <span />}
        {next ? <Link href={link(next)}>Day {next}: {titleOf(next)} →</Link> : <span />}
      </nav>
    </div>
  );
}
