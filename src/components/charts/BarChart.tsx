interface BarChartProps {
  /** Nilai dalam persen (0–100). */
  values: number[];
  /** Tinggi area batang; bisa angka (px) atau nilai CSS seperti `"100%"`. */
  height?: number | string;
  accent?: string;
}

/** Grafik batang vertikal; batang tertinggi diberi warna aksen. */
export function BarChart({ values, height = 150, accent = "var(--accent)" }: BarChartProps) {
  if (values.length === 0) {
    return <p className="text-xs" style={{ color: "var(--muted)" }}>Data core belum tersedia.</p>;
  }

  const peakIndex = values.reduce((best, v, i) => (v > values[best] ? i : best), 0);
  const showLabels = values.length <= 16;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      <div className="flex min-h-0 flex-1 items-end gap-1.5" style={{ height }}>
        {values.map((value, i) => {
          const clamped = Math.min(Math.max(value, 0), 100);
          return (
            <div key={i} className="flex h-full flex-1 flex-col justify-end" title={`Core ${i}: ${clamped.toFixed(0)}%`}>
              <div
                className="w-full rounded-t-md transition-[height] duration-500"
                style={{
                  height: `${clamped}%`,
                  minHeight: 2,
                  background: i === peakIndex ? accent : "var(--track)",
                }}
              />
            </div>
          );
        })}
      </div>
      {showLabels && (
        <div className="flex shrink-0 gap-1.5">
          {values.map((_, i) => (
            <span key={i} className="flex-1 text-center text-[9px]" style={{ color: "var(--muted)" }}>
              C{i}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
