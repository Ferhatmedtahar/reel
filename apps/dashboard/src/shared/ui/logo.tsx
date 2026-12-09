/** A disc with a play triangle. Two shapes, `currentColor`-free so it reads the same in both themes. */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14.5" fill="var(--accent)" stroke="var(--line)" strokeWidth="2" />
      <path
        d="M12.5 10.5v11a1 1 0 0 0 1.5.86l9-5.5a1 1 0 0 0 0-1.72l-9-5.5a1 1 0 0 0-1.5.86Z"
        fill="var(--on-accent)"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {/* Placeholder name until the project is named (decided before M9). */}
      <span className="text-base font-extrabold tracking-tight">Replay</span>
    </span>
  );
}
