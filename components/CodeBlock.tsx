"use client";
import { useRef, useState, type ReactNode } from "react";

export default function CodeBlock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(ref.current?.innerText ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="code-wrap">
      <button type="button" className="copy-btn" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}
