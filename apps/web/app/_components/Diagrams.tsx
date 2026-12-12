// Tiny diagrams in the logo's language: lines and squares, currentColor, no fills except the block.

const box = { fill: "none", stroke: "currentColor", strokeWidth: 2 } as const;

/** 01: Alice writes; a block of her deposit sits in the realm. */
export function StepPost() {
  return (
    <svg viewBox="0 0 160 72" width="160" height="72" aria-hidden className="text-white">
      <rect x="4" y="22" width="28" height="28" {...box} />
      <text x="18" y="66" textAnchor="middle" className="fill-[var(--ash)] font-mono text-[9px]">alice</text>
      <path d="M40 36h44" stroke="currentColor" strokeWidth="2" strokeDasharray="3 4" />
      <path d="M80 31l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M118 8H96v56h56V30" {...box} strokeLinecap="square" />
      <rect x="112" y="40" width="16" height="16" fill="currentColor" />
      <text x="124" y="72" textAnchor="middle" className="fill-[var(--ash)] font-mono text-[9px]">realm</text>
    </svg>
  );
}

/** 02: a moderator deletes the post; the block is cut loose. */
export function StepDelete() {
  return (
    <svg viewBox="0 0 160 72" width="160" height="72" aria-hidden className="text-white">
      <rect x="4" y="22" width="28" height="28" {...box} />
      <path d="M10 28l16 16M26 28L10 44" stroke="currentColor" strokeWidth="2" />
      <text x="18" y="66" textAnchor="middle" className="fill-[var(--ash)] font-mono text-[9px]">mod</text>
      <path d="M40 36h44" stroke="currentColor" strokeWidth="2" />
      <path d="M80 31l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M118 8H96v56h56V30" {...box} strokeLinecap="square" />
      <rect x="112" y="40" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
      <text x="124" y="72" textAnchor="middle" className="fill-[var(--ash)] font-mono text-[9px]">realm</text>
    </svg>
  );
}

/** 03: the refund lands with the moderator, not with Alice. */
export function StepRefund() {
  return (
    <svg viewBox="0 0 160 72" width="160" height="72" aria-hidden className="text-white">
      <rect x="4" y="22" width="28" height="28" {...box} />
      <rect x="12" y="30" width="12" height="12" fill="currentColor" />
      <text x="18" y="66" textAnchor="middle" className="fill-[var(--ash)] font-mono text-[9px]">mod</text>
      <path d="M44 36h48" stroke="currentColor" strokeWidth="2" strokeDasharray="3 4" />
      <path d="M50 31l-6 5 6 5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="112" y="22" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
      <text x="126" y="66" textAnchor="middle" className="fill-[var(--ash)] font-mono text-[9px]">alice</text>
    </svg>
  );
}
