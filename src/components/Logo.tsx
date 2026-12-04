interface LogoProps {
  size?: number;
  className?: string;
  withWordmark?: boolean;
}

/**
 * VOICE MASTER AI brand mark — a microphone silhouette merged with a sound
 * waveform, rendered as a self-contained SVG so it scales crisply everywhere.
 */
export function LogoMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="vm-mark" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8b5cf6" />
          <stop offset="0.55" stopColor="#4f7cff" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="14" fill="url(#vm-mark)" />
      <rect x="1" y="1" width="46" height="46" rx="14" fill="url(#vm-mark)" opacity="0.35" />
      <g stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round">
        <path d="M24 12.5v23" opacity="0.95" />
        <path d="M18 17.5v13" opacity="0.85" />
        <path d="M30 17.5v13" opacity="0.85" />
        <path d="M12.5 21v6" opacity="0.7" />
        <path d="M35.5 21v6" opacity="0.7" />
      </g>
      <circle cx="24" cy="24" r="3.4" fill="#ffffff" />
    </svg>
  );
}

export function Logo({ size = 40, className = '', withWordmark = true }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <LogoMark size={size} />
      {withWordmark && (
        <span className="leading-tight">
          <span className="block font-display text-[15px] font-extrabold tracking-[0.14em] text-slate-900 dark:text-white">
            VOICE MASTER
          </span>
          <span className="block bg-gradient-to-r from-brand-500 via-blue-500 to-cyan-400 bg-clip-text text-[11px] font-bold tracking-[0.42em] text-transparent">
            AI
          </span>
        </span>
      )}
    </span>
  );
}

export default Logo;
