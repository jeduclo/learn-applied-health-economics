// Lists which days have a video URL in content/videos.ts.
import fs from "node:fs";
const src = fs.readFileSync(new URL("../content/videos.ts", import.meta.url), "utf8");
const set = [...src.matchAll(/^\s*(\d+):\s*"(https?:[^"]+)"/gm)].map((m) => Number(m[1]));
console.log(set.length ? `Videos set for days: ${set.join(", ")}` : "No video URLs set yet (all 100 slots empty).");
