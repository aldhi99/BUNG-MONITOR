// Mencerminkan struct serde (camelCase) di src-tauri/src/history.rs.

export interface Summary {
  samples: number;
  cpuAvg: number | null;
  cpuMax: number | null;
  ramAvg: number | null;
  ramMax: number | null;
  diskMax: number | null;
  rxBytes: number;
  txBytes: number;
}

export interface SeriesPoint {
  /** Detik sejak awal periode (awal bucket). */
  offsetSecs: number;
  cpu: number;
  ram: number;
}

export interface ProcessAggregate {
  name: string;
  avgCpu: number;
  maxMemoryMb: number;
}

export interface Report {
  period: "1h" | "24h" | "7d" | "30d" | "90d";
  generatedAt: number;
  /** Awal periode ini dan periode sebelumnya, unix detik. */
  currentFrom: number;
  previousFrom: number;
  periodSecs: number;
  bucketSecs: number;
  current: Summary;
  previous: Summary;
  series: SeriesPoint[];
  previousSeries: SeriesPoint[];
  topProcesses: ProcessAggregate[];
  previousTopProcesses: ProcessAggregate[];
}

export const REPORT_PERIODS: { key: Report["period"]; label: string; hint: string }[] = [
  { key: "1h", label: "1 jam", hint: "vs 1 jam sebelumnya" },
  { key: "24h", label: "24 jam", hint: "vs 24 jam sebelumnya" },
  { key: "7d", label: "7 hari", hint: "vs 7 hari sebelumnya" },
  { key: "30d", label: "1 bulan", hint: "vs 30 hari sebelumnya" },
  { key: "90d", label: "3 bulan", hint: "vs 90 hari sebelumnya" },
];
