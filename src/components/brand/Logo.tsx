import { cn } from '@/lib/cn';

export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 512 512" className="size-9 shrink-0" role="img" aria-label="شعار تلاوة">
        <defs>
          <linearGradient id="tilawa-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#129184" />
            <stop offset="0.55" stopColor="#0f766e" />
            <stop offset="1" stopColor="#074b46" />
          </linearGradient>
          <linearGradient id="tilawa-page" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fdf8ec" />
            <stop offset="1" stopColor="#efe3c8" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="116" fill="url(#tilawa-bg)" />
        <g fill="none" stroke="#e0bb7a" strokeWidth="9" opacity="0.62">
          <rect x="130" y="130" width="252" height="252" rx="26" />
          <rect x="130" y="130" width="252" height="252" rx="26" transform="rotate(45 256 256)" />
        </g>
        <path d="M116 286c46-20 90-22 132-8v76c-42-14-86-12-132 8z" fill="url(#tilawa-page)" />
        <path d="M396 286c-46-20-90-22-132-8v76c42-14 86-12 132 8z" fill="url(#tilawa-page)" />
        <path d="M248 278h16v76h-16z" fill="#c99a4e" opacity="0.9" />
        <path d="M256 228l9 19 21 3-15 15 4 21-19-10-19 10 4-21-15-15 21-3z" fill="#e0bb7a" />
      </svg>
      {withText ? (
        <span className="flex flex-col leading-none">
          <span className="text-lg font-bold tracking-tight text-ink">تلاوة</span>
          <span className="mt-0.5 text-[0.65rem] font-medium tracking-[0.18em] text-gold">
            TILAWA
          </span>
        </span>
      ) : null}
    </span>
  );
}
