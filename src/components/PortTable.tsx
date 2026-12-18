import { useMemo, useState, type ReactNode } from "react";
import { dirMultiplier, nextSort, type SortState } from "../lib/sort";
import type { PortInfo } from "../types/metrics";
import { SortHeader } from "./SortHeader";

type SortKey = "protocol" | "local" | "remote" | "state" | "pid" | "process";
type ProtocolFilter = "all" | "TCP" | "UDP";
type StateFilter = "all" | "LISTEN" | "ESTABLISHED";

const MAX_ROWS = 200;

const COMPARATORS: Record<SortKey, (a: PortInfo, b: PortInfo) => number> = {
  protocol: (a, b) => a.protocol.localeCompare(b.protocol),
  local: (a, b) => a.localPort - b.localPort || a.localAddr.localeCompare(b.localAddr),
  remote: (a, b) => (a.remotePort ?? 0) - (b.remotePort ?? 0),
  state: (a, b) => a.state.localeCompare(b.state),
  pid: (a, b) => (a.pid ?? 0) - (b.pid ?? 0),
  process: (a, b) => (a.processName ?? "").localeCompare(b.processName ?? ""),
};

export function PortTable({ ports, error }: { ports: PortInfo[]; error: string | null }) {
  const [query, setQuery] = useState("");
  const [protocol, setProtocol] = useState<ProtocolFilter>("all");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [sort, setSort] = useState<SortState<SortKey>>({ key: "local", dir: "asc" });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = ports.filter((p) => {
      if (protocol !== "all" && p.protocol !== protocol) return false;
      if (stateFilter !== "all" && p.state !== stateFilter) return false;
      if (!needle) return true;
      return (
        String(p.localPort).includes(needle) ||
        String(p.remotePort ?? "").includes(needle) ||
        String(p.pid ?? "").includes(needle) ||
        (p.processName ?? "").toLowerCase().includes(needle)
      );
    });
    const compare = COMPARATORS[sort.key];
    const direction = dirMultiplier(sort.dir);
    return [...filtered].sort((a, b) => direction * compare(a, b)).slice(0, MAX_ROWS);
  }, [ports, query, protocol, stateFilter, sort]);

  const onSort = (key: SortKey) => setSort((current) => nextSort(current, key, "asc"));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="truncate text-[11px]" style={{ color: "var(--muted)" }}>
          {rows.length}/{ports.length} socket · klik judul untuk urut
        </p>
        <div className="flex items-center gap-1.5">
          <Select value={protocol} onChange={(v) => setProtocol(v as ProtocolFilter)} label="Protokol">
            <option value="all">Semua</option>
            <option value="TCP">TCP</option>
            <option value="UDP">UDP</option>
          </Select>
          <Select value={stateFilter} onChange={(v) => setStateFilter(v as StateFilter)} label="State">
            <option value="all">Semua state</option>
            <option value="LISTEN">LISTEN</option>
            <option value="ESTABLISHED">ESTABLISHED</option>
          </Select>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Port / PID / proses…"
            className="field w-36 px-2 py-1 text-xs"
          />
        </div>
      </div>

      {error && (
        <p className="truncate text-[11px]" style={{ color: "var(--bad)" }} title={error}>
          {error}
        </p>
      )}

      <div className="scroll-area min-h-0 flex-1 overflow-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
        <table className="w-full text-xs">
          <thead className="sticky top-0" style={{ background: "var(--card-solid)" }}>
            <tr>
              <SortHeader label="Proto" sortKey="protocol" sort={sort} onSort={onSort} />
              <SortHeader label="Lokal" sortKey="local" sort={sort} onSort={onSort} />
              <SortHeader label="Remote" sortKey="remote" sort={sort} onSort={onSort} />
              <SortHeader label="State" sortKey="state" sort={sort} onSort={onSort} />
              <SortHeader label="PID" sortKey="pid" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Proses" sortKey="process" sort={sort} onSort={onSort} />
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr
                key={`${p.protocol}-${p.localAddr}-${p.localPort}-${p.remoteAddr}-${p.remotePort}-${i}`}
                className="hover:bg-[var(--track)]"
                style={{ borderTop: "1px solid var(--border)" }}
              >
                <td className="px-2 py-0.5" style={{ color: "var(--muted)" }}>{p.protocol}</td>
                <td className="whitespace-nowrap px-2 py-0.5 font-mono tabular-nums">
                  {p.localAddr}:<span style={{ color: "var(--accent)" }}>{p.localPort}</span>
                </td>
                <td className="whitespace-nowrap px-2 py-0.5 font-mono tabular-nums" style={{ color: "var(--muted)" }}>
                  {p.remoteAddr && p.remotePort !== null ? `${p.remoteAddr}:${p.remotePort}` : "—"}
                </td>
                <td className="whitespace-nowrap px-2 py-0.5" style={{ color: p.state === "LISTEN" ? "var(--ok)" : undefined }}>
                  {p.state}
                </td>
                <td className="px-2 py-0.5 text-right tabular-nums" style={{ color: "var(--muted)" }}>{p.pid ?? "—"}</td>
                <td className="max-w-[140px] truncate px-2 py-0.5" title={p.processName ?? ""}>
                  {p.processName ?? "—"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-4 text-center" style={{ color: "var(--muted)" }}>
                  Tidak ada port yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Select({
  value,
  onChange,
  label,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field px-1.5 py-1 pr-6 text-xs">
      {children}
    </select>
  );
}
