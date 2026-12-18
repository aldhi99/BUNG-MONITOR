import { useCallback, useState, type ReactNode } from "react";
import { BarChart } from "../components/charts/BarChart";
import { DonutChart } from "../components/charts/DonutChart";
import { PortTable } from "../components/PortTable";
import { ProcessTable } from "../components/ProcessTable";
import { Sparkline } from "../components/Sparkline";
import { StatusBadge } from "../components/StatusBadge";
import { Bar, Panel, Pill, TabPills, type Tone } from "../components/ui";
import { AboutActions } from "../components/AboutCard";
import { HistoryPanel } from "../components/HistoryPanel";
import { IconButton, IconGear } from "../components/icons";
import { APP_NAME } from "../lib/appinfo";
import bmLogo from "../assets/bm-logo.jpeg";
import { formatBytes, formatPercent, formatRate, formatUptime } from "../lib/format";
import { lastDelta } from "../lib/history";
import type { DiskMetrics, Snapshot } from "../types/metrics";
import type { LayoutProps, Tab } from "../types/ui";

// Warna grafik (hex agar bisa dipakai di atribut SVG). Warna teks dan permukaan memakai variabel tema.
const C = {
  accent: "#f26b3a",
  ok: "#22c55e",
  ram: "#a78bfa",
  disk: "#fbbf24",
  net: "#38bdf8",
};

/**
 * Satu layout untuk semua template. Template hanya mengubah permukaan kartu
 * (lihat `.panel` di index.css), sehingga struktur halaman selalu sama.
 */
export function DashboardLayout({
  snapshot,
  history,
  status,
  error,
  configError,
  tab,
  onTab,
  settingsOpen,
  settingsDisabled,
  onToggleSettings,
}: LayoutProps) {
  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Ringkasan" },
    { id: "processes", label: `Proses${snapshot ? ` · ${snapshot.processCount}` : ""}` },
    { id: "ports", label: `Port${snapshot ? ` · ${snapshot.ports.length}` : ""}` },
    { id: "history", label: "Riwayat" },
  ];

  const message = error ?? configError;
  const disk = snapshot ? worstDisk(snapshot) : null;

  // Popover info dan panel Pengaturan tidak boleh terbuka bersamaan.
  const [infoOpen, setInfoOpen] = useState(false);
  const openInfo = useCallback(
    (next: boolean) => {
      if (next && settingsOpen) onToggleSettings();
      setInfoOpen(next);
    },
    [settingsOpen, onToggleSettings],
  );
  const toggleSettings = () => {
    setInfoOpen(false);
    onToggleSettings();
  };

  return (
    <div className="relative flex h-screen flex-col overflow-hidden" style={{ background: "var(--bg)", color: "var(--fg)" }}>
      <Backdrop />

      <nav className="panel relative z-40 m-3 mb-0 flex items-center gap-4 py-2.5">
        <img src={bmLogo} alt="" aria-hidden className="h-7 w-7 shrink-0 rounded-lg object-cover" />
        <span className="min-w-0 truncate text-sm font-semibold tracking-wide">{APP_NAME}</span>
        <span className="hidden min-w-0 truncate text-xs lg:block" style={{ color: "var(--muted)" }}>
          {snapshot ? `${snapshot.hostname} · ${snapshot.os}` : "Menunggu data…"}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {/* Saat live tidak ada badge; badge hanya tampil bila koneksi bermasalah. */}
          {status !== "live" && <StatusBadge status={status} />}
          {/* Urutan kiri ke kanan: Pengaturan, Info, Traktir kopi. */}
          <IconButton label="Pengaturan" active={settingsOpen} onClick={toggleSettings} disabled={settingsDisabled}>
            <IconGear />
          </IconButton>
          <AboutActions open={infoOpen} onOpenChange={openInfo} />
        </div>
      </nav>

      {message && (
        <div
          role="alert"
          title={message}
          className="relative z-10 mx-3 mt-2 truncate rounded-xl px-3 py-2 text-xs"
          style={{ background: "color-mix(in srgb, var(--bad) 14%, transparent)", color: "var(--bad)" }}
        >
          {message}
        </div>
      )}

      <div className="scroll-area relative z-10 grid min-h-0 flex-1 grid-cols-1 grid-rows-[max-content_max-content] gap-4 overflow-y-auto p-3 xl:grid-cols-[minmax(0,1fr)_280px] xl:grid-rows-1 xl:overflow-hidden">
        <main className={`flex min-h-max flex-col gap-4 p-2 xl:min-h-0 ${
          tab === "history" ? "overflow-visible xl:scroll-area xl:overflow-y-auto" : "overflow-visible xl:overflow-hidden"
        }`}>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold tracking-tight">Monitor sistem</h1>
            <TabPills tabs={tabs} active={tab} onChange={onTab} />
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi
              label="CPU"
              value={snapshot ? formatPercent(snapshot.cpu.globalUsage, 1) : "—"}
              sub={snapshot ? `${snapshot.cpu.logicalCores} thread` : "—"}
              delta={lastDelta(history.cpu)}
              series={history.cpu}
              color={C.accent}
              max={100}
            />
            <Kpi
              label="Memori"
              value={snapshot ? formatPercent(snapshot.memory.usedPercent, 1) : "—"}
              sub={snapshot ? `${formatBytes(snapshot.memory.usedBytes)} / ${formatBytes(snapshot.memory.totalBytes)}` : "—"}
              delta={lastDelta(history.ram)}
              series={history.ram}
              color={C.ram}
              max={100}
            />
            <Kpi
              label="Disk tertinggi"
              value={disk ? formatPercent(disk.usedPercent, 1) : "—"}
              sub={disk ? disk.mountPoint : "—"}
              delta={null}
              series={[]}
              color={C.disk}
            />
            <Kpi
              label="Jaringan ↓"
              value={snapshot ? formatRate(snapshot.network.rxBytesPerSec) : "—"}
              sub={snapshot ? `↑ ${formatRate(snapshot.network.txBytesPerSec)}` : "—"}
              delta={null}
              series={history.rx}
              color={C.net}
            />
          </div>

          {!snapshot && (
            <Panel>
              <p className="text-sm" style={{ color: "var(--muted)" }}>Menunggu data pertama dari sistem…</p>
            </Panel>
          )}

          {snapshot && tab === "overview" && <Overview snapshot={snapshot} history={history} />}

          {snapshot && tab === "processes" && (
            <Panel className="flex min-h-[420px] flex-col xl:min-h-0 xl:flex-1">
              <ProcessTable processes={snapshot.processes} totalCount={snapshot.processCount} />
            </Panel>
          )}

          {snapshot && tab === "ports" && (
            <Panel className="flex min-h-[420px] flex-col xl:min-h-0 xl:flex-1">
              <PortTable ports={snapshot.ports} error={snapshot.portError} />
            </Panel>
          )}

          {tab === "history" && <HistoryPanel />}
        </main>

        <aside className="flex min-h-max flex-col gap-4 overflow-visible p-2 xl:min-h-0 xl:overflow-hidden">
          <Panel className="shrink-0">
            <CardTitle title="Info sistem" />
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <Info k="Host" v={snapshot?.hostname ?? "—"} />
              <Info k="Nyala" v={snapshot ? formatUptime(snapshot.uptimeSecs) : "—"} />
              <Info k="Core" v={snapshot ? String(snapshot.cpu.logicalCores) : "—"} />
              <Info k="Proses" v={snapshot ? String(snapshot.processCount) : "—"} />
              <Info k="Total terima" v={snapshot ? formatBytes(snapshot.network.totalRxBytes) : "—"} />
              <Info k="Total kirim" v={snapshot ? formatBytes(snapshot.network.totalTxBytes) : "—"} />
            </dl>
            {snapshot && (
              <p className="mt-3 truncate text-[11px]" style={{ color: "var(--muted)" }} title={snapshot.cpu.brand}>
                {snapshot.cpu.brand}
              </p>
            )}
          </Panel>

          <Panel className="flex flex-col xl:min-h-0 xl:flex-1 xl:overflow-hidden">
            <CardTitle title="Disk" />
            <div className="overflow-visible xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
              <ul className="flex flex-col gap-3">
                {snapshot?.disks.map((d) => <DiskRow key={d.mountPoint} disk={d} />)}
                {snapshot && snapshot.disks.length === 0 && (
                  <li className="text-xs" style={{ color: "var(--muted)" }}>Tidak ada disk terdeteksi.</li>
                )}
              </ul>
            </div>
          </Panel>

          <Panel className="shrink-0">
            <CardTitle title="Proses teratas (CPU)" />
            <ul className="flex flex-col gap-2 text-xs">
              {snapshot &&
                [...snapshot.processes]
                  .sort((a, b) => b.cpuPercent - a.cpuPercent)
                  .slice(0, 5)
                  .map((p) => (
                    <li key={p.pid} className="flex items-center justify-between gap-2">
                      <span className="truncate" title={p.name}>{p.name || "—"}</span>
                      <Pill tone={p.cpuPercent >= 50 ? "bad" : "neutral"}>{formatPercent(p.cpuPercent, 1)}</Pill>
                    </li>
                  ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function worstDisk(snapshot: Snapshot): DiskMetrics | null {
  return snapshot.disks.reduce<DiskMetrics | null>(
    (worst, d) => (!worst || d.usedPercent > worst.usedPercent ? d : worst),
    null,
  );
}

function Overview({ snapshot, history }: { snapshot: Snapshot; history: LayoutProps["history"] }) {
  const { memory } = snapshot;
  return (
    <div className="flex min-h-max flex-col gap-4 xl:min-h-0 xl:flex-1">
      <div className="grid gap-4 lg:grid-cols-2 xl:min-h-0 xl:flex-[3]">
        <Panel className="flex flex-col xl:min-h-0 xl:overflow-hidden">
          <CardTitle title="Penggunaan per core" right={<Pill>{formatPercent(snapshot.cpu.globalUsage, 1)} total</Pill>} />
          <div className="h-[150px] xl:h-full xl:min-h-0">
            <BarChart values={snapshot.cpu.perCore} accent={C.accent} height="100%" />
          </div>
        </Panel>

        <Panel className="flex flex-col xl:min-h-0 xl:overflow-hidden">
          <CardTitle title="Memori" right={<Pill>{formatBytes(memory.totalBytes)}</Pill>} />
          <div className="flex items-center gap-5 xl:min-h-0 xl:flex-1">
            <div className="relative h-[150px] w-[150px] shrink-0 xl:aspect-square xl:h-full xl:w-auto xl:max-h-[150px]">
              <DonutChart
                size={150}
                thickness={16}
                slices={[
                  { label: "Terpakai", value: memory.usedBytes, color: C.accent },
                  { label: "Tersedia", value: memory.availableBytes, color: C.ok },
                ]}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-semibold tabular-nums">{formatPercent(memory.usedPercent, 0)}</span>
                <span className="text-[10px]" style={{ color: "var(--muted)" }}>terpakai</span>
              </div>
            </div>
            <ul className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
              <Legend color={C.accent} label="Terpakai" value={formatBytes(memory.usedBytes)} />
              <Legend color={C.ok} label="Tersedia" value={formatBytes(memory.availableBytes)} />
              <Legend label="Swap" value={`${formatBytes(memory.swapUsedBytes)} / ${formatBytes(memory.swapTotalBytes)}`} />
            </ul>
          </div>
        </Panel>
      </div>

      <Panel className="flex flex-col gap-5 xl:min-h-0 xl:flex-[2] xl:overflow-hidden">
        <CardTitle title="Riwayat CPU & RAM" right={<span className="text-[11px]" style={{ color: "var(--muted)" }}>{history.cpu.length} sampel terakhir</span>} />
        <div className="relative h-44 xl:h-full xl:min-h-0">
          <Sparkline values={history.cpu} max={100} color={C.accent} className="absolute inset-0 h-full w-full" />
          <Sparkline values={history.ram} max={100} color={C.ram} className="absolute inset-0 h-full w-full" />
        </div>
        <div className="mt-2 flex gap-4 text-[11px]" style={{ color: "var(--muted)" }}>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: C.accent }} />CPU</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: C.ram }} />RAM</span>
        </div>
      </Panel>
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  delta,
  series,
  color,
  max,
}: {
  label: string;
  value: string;
  sub: string;
  delta: number | null;
  series: number[];
  color: string;
  max?: number;
}) {
  const tone: Tone = delta === null ? "neutral" : delta > 0 ? "bad" : "good";
  return (
    <Panel className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs" style={{ color: "var(--muted)" }}>{label}</span>
        {delta !== null && (
          <Pill tone={tone}>
            {delta > 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)} pp
          </Pill>
        )}
      </div>
      <div className="truncate text-2xl font-semibold tabular-nums">{value}</div>
      <div className="truncate text-[11px]" style={{ color: "var(--muted)" }}>{sub}</div>
      <div className="h-10">
        <Sparkline values={series} max={max} color={color} className="h-full w-full" />
      </div>
    </Panel>
  );
}

function CardTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="truncate text-sm font-semibold">{title}</h2>
      {right}
    </div>
  );
}

function Legend({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <li className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2" style={{ color: "var(--muted)" }}>
        {color && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />}
        {label}
      </span>
      <span className="tabular-nums">{value}</span>
    </li>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wider" style={{ color: "var(--muted)" }}>{k}</dt>
      <dd className="truncate" title={v}>{v}</dd>
    </div>
  );
}

function DiskRow({ disk }: { disk: DiskMetrics }) {
  return (
    <li className="flex flex-col gap-1">
      <div className="flex justify-between gap-2 text-xs">
        <span className="truncate">{disk.mountPoint}</span>
        <span className="shrink-0 tabular-nums" style={{ color: "var(--muted)" }}>
          {formatBytes(disk.usedBytes)} / {formatBytes(disk.totalBytes)}
        </span>
      </div>
      <Bar percent={disk.usedPercent} color={disk.usedPercent >= 90 ? C.accent : C.disk} />
    </li>
  );
}

/** Lingkaran blur di belakang panel; terlihat jelas pada template Glass. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full opacity-25 blur-3xl" style={{ background: C.accent }} />
      <div className="absolute -bottom-32 right-0 h-96 w-96 rounded-full opacity-15 blur-3xl" style={{ background: "#14b8a6" }} />
      <div className="absolute left-1/3 top-1/2 h-72 w-72 rounded-full opacity-10 blur-3xl" style={{ background: C.ram }} />
    </div>
  );
}
