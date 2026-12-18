export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
}

/** Donut chart SVG: setiap irisan digambar sebagai lingkaran dengan dash array. */
export function DonutChart({ slices, size = 150, thickness = 16 }: DonutChartProps) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  let offset = 0;
  const arcs = slices.map((slice) => {
    const length = total > 0 ? (Math.max(0, slice.value) / total) * circumference : 0;
    const arc = (
      <circle
        key={slice.label}
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={slice.color}
        strokeWidth={thickness}
        strokeDasharray={`${length} ${circumference - length}`}
        strokeDashoffset={-offset}
      />
    );
    offset += length;
    return arc;
  });

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label="Diagram donat">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--track)" strokeWidth={thickness} />
      {arcs}
    </svg>
  );
}
