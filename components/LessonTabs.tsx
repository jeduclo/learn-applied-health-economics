"use client";
import { useState, type ReactNode } from "react";

export default function LessonTabs({ lesson, french }: { lesson: ReactNode; french: ReactNode | null }) {
  const [tab, setTab] = useState<"lesson" | "french">("lesson");
  if (!french) return <>{lesson}</>;
  return (
    <div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "lesson"} className={tab === "lesson" ? "on" : ""} onClick={() => setTab("lesson")}>Written lesson</button>
        <button role="tab" aria-selected={tab === "french"} className={tab === "french" ? "on" : ""} onClick={() => setTab("french")}>Bloc français · 30 min</button>
      </div>
      <div hidden={tab !== "lesson"}>{lesson}</div>
      <div hidden={tab !== "french"}>{french}</div>
    </div>
  );
}
