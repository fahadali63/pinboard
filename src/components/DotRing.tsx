const WINDOW_DAYS = 30;

/** A ring of dots that fills as a date gets closer, over its last 30 days. */
export function DotRing({ days, dots, size, dot }: { days: number; dots: number; size: number; dot: number }) {
  const filled = Math.round(dots * Math.min(1, Math.max(0, 1 - days / WINDOW_DAYS)));
  const c = size / 2;
  return (
    <svg className="dot-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {Array.from({ length: dots }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / dots;
        return <circle key={i} className={i < filled ? 'on' : undefined} cx={c + (c - dot) * Math.cos(a)} cy={c + (c - dot) * Math.sin(a)} r={dot} />;
      })}
    </svg>
  );
}
