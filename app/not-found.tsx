import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page">
      <h1>Page not found</h1>
      <p>This lesson isn&apos;t published yet. <Link href="/">Back to the modules</Link>.</p>
    </div>
  );
}
