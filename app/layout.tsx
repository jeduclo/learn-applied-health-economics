import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";
import AppShell from "@/components/AppShell";
import type { SidebarData } from "@/components/Sidebar";
import { availableDays, getDay } from "@/lib/content";
import { COURSE, MODULES, PARTS } from "@/lib/modules";

export const metadata: Metadata = {
  title: { default: COURSE.title, template: `%s · ${COURSE.title}` },
  description: COURSE.subtitle,
};

// Dark is the default; a saved choice wins.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}})();`;

function sidebarData(): SidebarData {
  return {
    title: COURSE.title,
    total: COURSE.totalDays,
    written: availableDays(),
    parts: Object.entries(PARTS).map(([id, title]) => ({
      id: Number(id),
      title,
      modules: MODULES.filter((m) => m.part === Number(id)).map((m) => ({
        n: m.number,
        slug: m.slug,
        short: m.short,
        colour: m.color,
        first: m.firstDay,
        days: Array.from({ length: m.lastDay - m.firstDay + 1 }, (_, i) => getDay(m.firstDay + i)?.title ?? m.days[m.firstDay + i]),
      })),
    })),
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppShell data={sidebarData()}>{children}</AppShell>
      </body>
    </html>
  );
}
