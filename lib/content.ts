// Read lesson notes at build time and split them into days.
//
// Each file in content/notes/ may hold a module introduction (anything before the
// first "# DAY n" heading) and one or more days. A day's "## Bloc français" section
// is shown in its own tab.

import fs from "node:fs";
import path from "node:path";

const NOTES = path.join(process.cwd(), "content", "notes");
const DATA = path.join(process.cwd(), "content", "data");

export type Section = { id: string; title: string };
export type Block = { start: number; end: number; label: string; kind: "lesson" | "project" | "break" | "commit" | "french" };
export type Day = {
  day: number;
  title: string;
  intro: string;
  lesson: string;
  french: string | null;
  sections: Section[];
  plan: Block[];
  checklist: string[];
  file: string;
};

let cache: { days: Map<number, Day>; intros: Map<number, string> } | null = null;

function isFence(line: string) {
  return /^\s*(```|~~~)/.test(line);
}

export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function splitFile(file: string, text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const chunks: { day: number | null; title: string; lines: string[] }[] = [
    { day: null, title: "", lines: [] },
  ];
  let inFence = false;
  for (const line of lines) {
    if (isFence(line)) inFence = !inFence;
    const m = !inFence && line.match(/^# DAY (\d+)\s+[—-]\s+(.+)$/);
    if (m) {
      chunks.push({ day: Number(m[1]), title: m[2].trim(), lines: [] });
      continue;
    }
    chunks[chunks.length - 1].lines.push(line);
  }
  return chunks.map((c) => ({ ...c, body: c.lines.join("\n").trim().replace(/\n---\s*$/, "").trim() }));
}

function toMinutes(t: string) {
  const [h, m] = t.trim().split(":").map(Number);
  return h * 60 + m;
}

function kindOf(label: string): Block["kind"] {
  const l = label.toLowerCase();
  if (l.startsWith("break") || l.startsWith("pause")) return "break";
  if (l.startsWith("bloc français") || l.includes("french")) return "french";
  if (l.includes("commit")) return "commit";
  if (l.includes("mini-project") || l.includes("mini-projet") || l.includes("capstone")) return "project";
  return "lesson";
}

// The "| Time | Block |" table becomes a chart on the page, so it is lifted out of the text.
function takePlan(body: string) {
  const plan: Block[] = [];
  const table = body.match(/^\| Time \| Block \|\n\|[-| ]+\|\n(?:\|.*\|(?:\n|$))+/m);
  if (!table) return { plan, body };
  for (const m of table[0].matchAll(/^\|\s*(\d+:\d\d)\s*[–-]\s*(\d+:\d\d)\s*\|\s*(.+?)\s*\|\s*$/gm)) {
    plan.push({ start: toMinutes(m[1]), end: toMinutes(m[2]), label: m[3], kind: kindOf(m[3]) });
  }
  return { plan, body: body.replace(table[0], "").replace(/\n{3,}/g, "\n\n") };
}

function splitDay(raw: string) {
  const { plan, body } = takePlan(raw);
  // separate the French block and collect "## n.k" sections for the side menu
  const lines = body.split("\n");
  let inFence = false;
  let frenchAt = -1;
  const sections: Section[] = [];
  lines.forEach((line, i) => {
    if (isFence(line)) inFence = !inFence;
    if (inFence) return;
    if (/^## Bloc français/.test(line) && frenchAt < 0) frenchAt = i;
    const s = line.match(/^## (.+)$/);
    if (s && frenchAt < 0) sections.push({ id: slugify(s[1]), title: s[1].replace(/\s*\(\d+ min\)\s*$/, "") });
  });
  const lesson = (frenchAt >= 0 ? lines.slice(0, frenchAt) : lines).join("\n").trim();
  const french = frenchAt >= 0 ? lines.slice(frenchAt + 1).join("\n").trim() : null;
  // first paragraph = intro shown under the title
  const firstBlank = lesson.indexOf("\n\n");
  const intro = firstBlank > 0 ? lesson.slice(0, firstBlank).trim() : "";
  const rest = firstBlank > 0 ? lesson.slice(firstBlank).trim() : lesson;
  const checklist: string[] = [];
  const cl = lesson.match(/### Day \d+ checklist\n([\s\S]*)$/);
  if (cl) for (const line of cl[1].split("\n")) {
    const item = line.match(/^- \[[ x]\] (.+)$/);
    if (item) checklist.push(item[1]);
  }
  return { intro, lesson: rest.replace(/^---\s*\n/, ""), french, sections, plan, checklist };
}

function load() {
  if (cache) return cache;
  const days = new Map<number, Day>();
  const intros = new Map<number, string>();
  if (fs.existsSync(NOTES)) {
    for (const file of fs.readdirSync(NOTES).filter((f) => f.endsWith(".md")).sort()) {
      const chunks = splitFile(file, fs.readFileSync(path.join(NOTES, file), "utf8"));
      for (const c of chunks) {
        if (c.day === null) {
          const mod = file.match(/^Module(\d+)_/);
          if (mod && c.body) {
            const n = Number(mod[1]);
            intros.set(n, [intros.get(n), c.body].filter(Boolean).join("\n\n"));
          }
          continue;
        }
        days.set(c.day, { day: c.day, title: c.title, file, ...splitDay(c.body) });
      }
    }
  }
  cache = { days, intros };
  return cache;
}

export function getDay(day: number): Day | undefined {
  return load().days.get(day);
}

export function availableDays(): number[] {
  return [...load().days.keys()].sort((a, b) => a - b);
}

export function moduleIntro(moduleNumber: number): string | undefined {
  return load().intros.get(moduleNumber);
}

export function dataScript(): string {
  const p = path.join(DATA, "make_data.py");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}
