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

const DANGER_BUTTON = {
  border: "1px solid color-mix(in srgb, var(--bad) 55%, transparent)",
  color: "var(--bad)",
};
const NEUTRAL_BUTTON = {
  border: "1px solid var(--border)",
  color: "var(--muted)",
};
/**
 * Tabel proses dengan kunci baris. Klik baris membekukan daftar dari refresh
 * berikutnya, sehingga PID yang hendak dihentikan tidak bergeser saat user
 * masih memutuskan. Kunci dilepas setelah aksi selesai atau dibatalkan.
 */
export function ProcessTable({ processes, totalCount }: { processes: ProcessInfo[]; totalCount: number }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState<SortKey>>({ key: "cpu", dir: "desc" });
  const [selected, setSelected] = useState<ProcessInfo | null>(null);
  const [frozen, setFrozen] = useState<ProcessInfo[] | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [killing, setKilling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const locked = selected !== null && frozen !== null;
  const source = locked ? frozen! : processes;
  const stillPresent = selected ? processes.some((p) => p.pid === selected.pid) : true;

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? source.filter((p) => p.name.toLowerCase().includes(needle) || String(p.pid).includes(needle))
      : source;
    const compare = COMPARATORS[sort.key];
    const direction = dirMultiplier(sort.dir);
    return [...filtered].sort((a, b) => direction * compare(a, b)).slice(0, MAX_ROWS);
  }, [source, query, sort]);

  const onSort = (key: SortKey) =>
    setSort((current) => nextSort(current, key, key === "name" || key === "pid" ? "asc" : "desc"));

  const releaseLock = useCallback(() => {
    setSelected(null);
    setFrozen(null);
    setConfirmOpen(false);
  }, []);

  const lock = (process: ProcessInfo) => {
    // Klik baris yang sama lagi = lepas kunci.
    if (selected?.pid === process.pid) {
      releaseLock();
      return;
    }
    setSelected(process);
    // Salin daftar saat ini; refresh berikutnya tak akan mengubah baris yang terlihat.
    setFrozen([...processes]);
    setConfirmOpen(false);
    setActionError(null);
  };

  const confirmKill = async () => {
    if (!selected) return;
    setKilling(true);
    setActionError(null);
    try {
      await invoke("kill_process", { pid: selected.pid });
      releaseLock();
    } catch (e) {
      setActionError(String(e));
      releaseLock();
    } finally {
      setKilling(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[11px]" style={{ color: "var(--muted)" }}>
          {rows.length}/{locked ? source.length : totalCount} proses · {locked ? "terkunci · klik lagi untuk batal" : "klik baris untuk mengunci · klik judul untuk urut"}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!locked || killing}
            onClick={() => setConfirmOpen(true)}
            className="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40"
            style={DANGER_BUTTON}
          >
            Hentikan
          </button>
          <button
            type="button"
            disabled={!locked || killing}
            onClick={releaseLock}
            className="rounded-md px-1.5 py-0.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40"
            style={NEUTRAL_BUTTON}
          >
            Batal
          </button>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama / PID…"
            className="field w-40 px-2 py-1 text-xs"
          />
        </div>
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
              <th
                className="w-[88px] whitespace-nowrap px-2 py-1 text-right text-[10px] font-medium uppercase tracking-wider"
                style={{ color: "var(--muted)" }}
              >
                Aksi
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const isSelected = selected?.pid === p.pid;
              return (
                <tr
                  key={p.pid}
                  tabIndex={0}
                  aria-selected={isSelected}
                  title="Klik untuk mengunci baris ini"
                  onClick={() => lock(p)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      lock(p);
                    }
                  }}
                  className="cursor-pointer hover:bg-[var(--track)]"
                  style={{
                    borderTop: "1px solid var(--border)",
                    ...(isSelected ? { background: "color-mix(in srgb, var(--accent) 12%, transparent)" } : {}),
                  }}
                >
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
                  <td className="w-[88px] whitespace-nowrap px-2 py-0.5 text-right">
                    {isSelected && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmOpen(true);
                        }}
                        className="rounded-md px-2 py-0.5 text-[11px] font-medium transition"
                        style={DANGER_BUTTON}
                      >
                        Hentikan
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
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

      {confirmOpen && selected && (
        <ConfirmDialog
          title="Hentikan proses?"
          confirmLabel="Ya, hentikan"
          busy={killing}
          onConfirm={confirmKill}
          onCancel={() => setConfirmOpen(false)}
        >
          <p>
            Proses <span className="font-medium" style={{ color: "var(--fg)" }}>{selected.name || "tanpa nama"}</span>{" "}
            (PID {selected.pid}) akan dihentikan paksa. Pekerjaan yang belum disimpan di proses tersebut bisa hilang.
          </p>
          {!stillPresent && (
            <p className="mt-2" style={{ color: "var(--bad)" }}>
              Proses ini sudah tidak ada di data terbaru. Aksi akan gagal bila PID sudah berhenti.
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
