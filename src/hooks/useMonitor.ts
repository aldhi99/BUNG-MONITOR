import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { emptyHistory, pushHistory, type History } from "../lib/history";
import type { ConnectionStatus, Config, Snapshot } from "../types/metrics";

const EVENT_METRICS = "metrics";
const EVENT_METRICS_ERROR = "metrics-error";
const DEFAULT_INTERVAL_MS = 2000;

export interface MonitorState {
  snapshot: Snapshot | null;
  history: History;
  config: Config | null;
  status: ConnectionStatus;
  /** Pesan error dari pembacaan metrik (null bila normal). */
  error: string | null;
  /** Pesan error saat menyimpan konfigurasi. */
  configError: string | null;
  saveConfig: (next: Config) => Promise<boolean>;
}

/**
 * Menghubungkan UI ke backend: mendengarkan event "metrics",
 * menyimpan riwayat, dan menghitung status koneksi.
 */
export function useMonitor(): MonitorState {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<History>(emptyHistory);
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    const applySnapshot = (next: Snapshot) => {
      setSnapshot(next);
      setHistory((prev) => pushHistory(prev, next));
      setError(null);
      setLastUpdate(Date.now());
    };

    const subscribe = async () => {
      const unMetrics = await listen<Snapshot>(EVENT_METRICS, (event) =>
        applySnapshot(event.payload),
      );
      const unError = await listen<string>(EVENT_METRICS_ERROR, (event) =>
        setError(event.payload),
      );
      if (disposed) {
        unMetrics();
        unError();
        return;
      }
      unlisteners.push(unMetrics, unError);
    };

    subscribe().catch((e) => setError(`Gagal berlangganan event: ${String(e)}`));

    // Muat snapshot terakhir (bila poller sudah berjalan) dan konfigurasi awal.
    invoke<Snapshot | null>("get_snapshot")
      .then((initial) => {
        if (!disposed && initial) applySnapshot(initial);
      })
      .catch((e) => setError(String(e)));

    invoke<Config>("get_config")
      .then((loaded) => {
        if (!disposed) setConfig(loaded);
      })
      .catch((e) => setConfigError(String(e)));

    const clock = window.setInterval(() => setNow(Date.now()), 1000);

    return () => {
      disposed = true;
      window.clearInterval(clock);
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  const saveConfig = useCallback(async (next: Config): Promise<boolean> => {
    try {
      const saved = await invoke<Config>("set_config", { config: next });
      setConfig(saved);
      setConfigError(null);
      return true;
    } catch (e) {
      setConfigError(String(e));
      return false;
    }
  }, []);

  const intervalMs = config?.intervalMs ?? DEFAULT_INTERVAL_MS;
  const status = deriveStatus({ error, lastUpdate, now, intervalMs });

  return { snapshot, history, config, status, error, configError, saveConfig };
}

function deriveStatus(args: {
  error: string | null;
  lastUpdate: number | null;
  now: number;
  intervalMs: number;
}): ConnectionStatus {
  const { error, lastUpdate, now, intervalMs } = args;
  if (error) return "error";
  if (lastUpdate === null) return "connecting";
  // Dianggap tertunda bila tidak ada data lebih dari 3 interval (+1 detik toleransi).
  if (now - lastUpdate > intervalMs * 3 + 1000) return "stale";
  return "live";
}
