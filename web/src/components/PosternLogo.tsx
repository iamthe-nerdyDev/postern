export function PosternMark({
  className,
  strokeWidth = 3.4,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      
      <path d="M24 4 L44 24 L24 44 L4 24 Z" />
      
      <path d="M7 21 L24 31 L41 21" />
      
      <path d="M19 36 v-3 a5 5 0 0 1 10 0 v3" />
    </svg>
  );
}

export function PosternLogo({
  className,
  markClassName = "size-6",
}: {
  className?: string;
  markClassName?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 text-text-primary ${className ?? ""}`}>
      <PosternMark className={markClassName} />
      <span className="font-sans text-title-3-semibold tracking-[-0.02em]">Postern</span>
    </span>
  );
}
