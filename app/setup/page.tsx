import fs from "node:fs";
import path from "node:path";
import Markdown from "@/components/Markdown";
import { COURSE } from "@/lib/modules";

export const metadata = { title: "Start here: set up your computer" };

export default function Setup() {
  const md = fs.readFileSync(path.join(process.cwd(), "content", "setup.md"), "utf8")
    .replaceAll("COURSE_REPO_URL", `[${COURSE.repoUrl.replace("https://", "")}](${COURSE.repoUrl})`);
  return (
    <div className="page">
      <div className="crumbs">Overview / Start here</div>
      <div className="eyebrow">Before Day 1 · about one hour, once</div>
      <h1>Start here: set up your computer</h1>
      <Markdown source={md} />
    </div>
  );
}
