// The course mark: a health cross with a survival curve stepping across it (also app/icon.svg).
export default function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0b0f17" />
      <path d="M24 9h16v15h15v16H40v15H24V40H9V24h15z" fill="#4f9cf9" />
      <path d="M9 15h15v14h14v14h17" fill="none" stroke="#0b0f17" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M9 15h15v14h14v14h17" fill="none" stroke="#f5a524" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
