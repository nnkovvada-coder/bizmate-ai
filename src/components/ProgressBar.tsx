interface ProgressBarProps {
  value: number;
  max: number;
  label: string;
  tone?: 'accent' | 'warning' | 'danger' | 'neutral';
  className?: string;
}

const FILL_CLASS: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  accent: 'fill-[#5235B8]',
  warning: 'fill-[#B45309]',
  danger: 'fill-[#B91C1C]',
  neutral: 'fill-[#6C657C]',
};

export function ProgressBar({
  value,
  max,
  label,
  tone = 'accent',
  className = 'h-1.5',
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.max(0, Math.min(safeMax, value));
  const pct = (clamped / safeMax) * 100;

  return (
    <div
      className={`w-full rounded-full overflow-hidden bg-[#EBE5F7] ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={safeMax}
    >
      <svg
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        className="w-full h-full block"
        aria-hidden="true"
      >
        {pct > 0 && <rect x="0" y="0" width={pct} height="10" className={FILL_CLASS[tone]} />}
      </svg>
    </div>
  );
}
