import type { Snapshot } from "../types/metrics";

/** Jumlah titik riwayat yang disimpan untuk grafik (sekitar 1–2 menit). */
export const HISTORY_SIZE = 60;

export interface History {
  cpu: number[];
  ram: number[];
  rx: number[];
  tx: number[];
}

export const emptyHistory = (): History => ({ cpu: [], ram: [], rx: [], tx: [] });

function append(series: number[], value: number): number[] {
  const kept =
    series.length >= HISTORY_SIZE ? series.slice(series.length - HISTORY_SIZE + 1) : series.slice();
  kept.push(value);
  return kept;
}

/** Selisih sampel terakhir dengan sampel sebelumnya; null bila data belum cukup. */
export function lastDelta(series: number[]): number | null {
  if (series.length < 2) return null;
  return series[series.length - 1] - series[series.length - 2];
}

/** Menambahkan satu snapshot ke riwayat dengan batas HISTORY_SIZE (tanpa mutasi). */
export function pushHistory(history: History, snapshot: Snapshot): History {
  return {
    cpu: append(history.cpu, snapshot.cpu.globalUsage),
    ram: append(history.ram, snapshot.memory.usedPercent),
    rx: append(history.rx, snapshot.network.rxBytesPerSec),
    tx: append(history.tx, snapshot.network.txBytesPerSec),
  };
}
