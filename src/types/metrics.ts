// Tipe ini mencerminkan struct serde (camelCase) di src-tauri/src/metrics.rs dan config.rs.

export interface CpuMetrics {
  brand: string;
  logicalCores: number;
  globalUsage: number;
  perCore: number[];
}

export interface MemoryMetrics {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usedPercent: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
}

export interface DiskMetrics {
  mountPoint: string;
  fileSystem: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usedPercent: number;
  removable: boolean;
}

export interface NetworkMetrics {
  rxBytesPerSec: number;
  txBytesPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpuPercent: number;
  memoryBytes: number;
}

export interface PortInfo {
  protocol: "TCP" | "UDP";
  localAddr: string;
  localPort: number;
  remoteAddr: string | null;
  remotePort: number | null;
  /** State TCP (LISTEN, ESTABLISHED, ...) atau "-" untuk UDP. */
  state: string;
  pid: number | null;
  processName: string | null;
}

export interface Snapshot {
  timestampMs: number;
  hostname: string;
  os: string;
  uptimeSecs: number;
  cpu: CpuMetrics;
  memory: MemoryMetrics;
  disks: DiskMetrics[];
  network: NetworkMetrics;
  processCount: number;
  processes: ProcessInfo[];
  ports: PortInfo[];
  portError: string | null;
}

export interface AlertConfig {
  enabled: boolean;
  cpuPercent: number;
  ramPercent: number;
  diskPercent: number;
  cooldownSecs: number;
}

export interface Config {
  intervalMs: number;
  alerts: AlertConfig;
}

export type ConnectionStatus = "connecting" | "live" | "stale" | "error";
