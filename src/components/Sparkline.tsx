interface SparklineProps {
  values: number[];
  /** Nilai maksimum sumbu Y. Bila tidak diisi, diambil dari data (minimal 1). */
  max?: number;
  color: string;
  className?: string;
}

const WIDTH = 120;
const HEIGHT = 40;

/** Grafik area ringan berbasis SVG, tanpa dependensi chart eksternal. */
export function Sparkline({ values, max, color, className }: SparklineProps) {
  const yMax = max ?? Math.max(1, ...values);
  // Id unik per warna + panjang data agar gradien tidak bentrok antar grafik.
  const gradientId = `spark-${color.replace(/[^a-z0-9]/gi, "")}`;

  if (values.length < 2) {
    return (
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className={className} style={{ color: "var(--muted)" }}>
        <line x1="0" y1={HEIGHT - 1} x2={WIDTH} y2={HEIGHT - 1} stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" />
      </svg>
    );
  }

  const step = WIDTH / (values.length - 1);
  const points = values.map((value, index) => {
    const clamped = Math.min(Math.max(value, 0), yMax);
    const x = index * step;
    const y = HEIGHT - (clamped / yMax) * (HEIGHT - 2) - 1;
    return [x, y] as const;
  });

  const line = points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const area = `${line} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
