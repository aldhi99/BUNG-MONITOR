import { useCallback, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { formatBytes, formatPercent } from "../lib/format";
import { dirMultiplier, nextSort, type SortState } from "../lib/sort";
import type { ProcessInfo } from "../types/metrics";
import { ConfirmDialog } from "./ConfirmDialog";
import { SortHeader } from "./SortHeader";

type SortKey = "pid" | "name" | "cpu" | "memory";

const MAX_ROWS = 150;

const COMPARATORS: Record<SortKey, (a: ProcessInfo, b: ProcessInfo) => number> = {
  pid: (a, b) => a.pid - b.pid,
  name: (a, b) => a.name.localeCompare(b.name),
  cpu: (a, b) => a.cpuPercent - b.cpuPercent,
  memory: (a, b) => a.memoryBytes - b.memoryBytes,
};

export function ProcessTable({ processes, totalCount }: { processes: ProcessInfo[]; totalCount: number }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState<SortKey>>({ key: "cpu", dir: "desc" });
  // Proses yang dipilih untuk dihentikan; dialog konfirmasi tampil bila tidak null.
  const [target, setTarget] = useState<ProcessInfo | null>(null);
  const [killing, setKilling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? processes.filter((p) => p.name.toLowerCase().includes(needle) || String(p.pid).includes(needle))
      : processes;
    const compare = COMPARATORS[sort.key];
    const direction = dirMultiplier(sort.dir);
    return [...filtered].sort((a, b) => direction * compare(a, b)).slice(0, MAX_ROWS);
  }, [processes, query, sort]);

  const onSort = (key: SortKey) =>
    setSort((current) => nextSort(current, key, key === "name" || key === "pid" ? "asc" : "desc"));

  const cancelKill = useCallback(() => setTarget(null), []);

  const confirmKill = async () => {
    if (!target) return;
    setKilling(true);
    setActionError(null);
    try {
      await invoke("kill_process", { pid: target.pid });
      setTarget(null);
    } catch (e) {
      setActionError(String(e));
      setTarget(null);
    } finally {
      setKilling(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[11px]" style={{ color: "var(--muted)" }}>
          {rows.length}/{totalCount} proses · klik judul untuk urut
        </p>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama / PID…"
          className="field w-40 px-2 py-1 text-xs"
        />
      </div>

      {actionError && (
        <p className="truncate text-[11px]" style={{ color: "var(--bad)" }} title={actionError}>
          {actionError}
        </p>
      )}

      <div className="scroll-area min-h-0 flex-1 overflow-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
        <table className="w-full text-xs">
          <thead className="sticky top-0" style={{ background: "var(--card-solid)" }}>
            <tr>
              <SortHeader label="PID" sortKey="pid" sort={sort} onSort={onSort} />
              <SortHeader label="Nama" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="CPU" sortKey="cpu" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="RAM" sortKey="memory" sort={sort} onSort={onSort} align="right" />
              <th className="px-2 py-1 text-right text-[10px] font-medium uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                Aksi
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.pid} className="hover:bg-[var(--track)]" style={{ borderTop: "1px solid var(--border)" }}>
                <td className="px-2 py-0.5 tabular-nums" style={{ color: "var(--muted)" }}>{p.pid}</td>
                <td className="max-w-[180px] truncate px-2 py-0.5" title={p.name}>
                  {p.name || "—"}
                </td>
                <td
                  className="px-2 py-0.5 text-right tabular-nums"
                  style={{ color: p.cpuPercent >= 50 ? "var(--bad)" : undefined }}
                >
                  {formatPercent(p.cpuPercent, 1)}
                </td>
                <td className="px-2 py-0.5 text-right tabular-nums">{formatBytes(p.memoryBytes)}</td>
                <td className="px-2 py-0.5 text-right">
                  <button
                    type="button"
                    onClick={() => setTarget(p)}
                    className="rounded-md px-2 py-0.5 text-[11px] font-medium transition"
                    style={{
                      border: "1px solid color-mix(in srgb, var(--bad) 55%, transparent)",
                      color: "var(--bad)",
                    }}
                  >
                    Hentikan
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-2 py-4 text-center" style={{ color: "var(--muted)" }}>
                  Tidak ada proses yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {target && (
        <ConfirmDialog
          title="Hentikan proses?"
          confirmLabel="Ya, hentikan"
          busy={killing}
          onConfirm={confirmKill}
          onCancel={cancelKill}
        >
          <p>
            Proses <span className="font-medium" style={{ color: "var(--fg)" }}>{target.name || "tanpa nama"}</span>{" "}
            (PID {target.pid}) akan dihentikan paksa. Pekerjaan yang belum disimpan di proses tersebut bisa hilang.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
