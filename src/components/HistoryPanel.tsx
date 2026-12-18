import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { formatBytes, formatPercent } from "../lib/format";
import { Panel, Pill, type Tone } from "./ui";
import { REPORT_PERIODS, type Report, type SeriesPoint, type Summary } from "../types/report";

const CPU_COLOR = "#f26b3a";
const RAM_COLOR = "#a78bfa";
/** Laporan disegarkan ulang berkala selama tab ini terbuka. */
const REFRESH_MS = 30_000;

const VIEW_W = 600;
const VIEW_H = 120;

type PeriodKey = Report["period"];

/** Laporan riwayat: pilih periode, lalu bandingkan dengan periode sebelumnya. */
export function HistoryPanel() {
  const [period, setPeriod] = useState<PeriodKey>("24h");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const next = await invoke<Report>("get_report", { period });
        if (!cancelled) {
          setReport(next);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [period]);

  const hint = REPORT_PERIODS.find((p) => p.key === period)?.hint ?? "";

  return (
    <Panel className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Riwayat & perbandingan</h2>
          <p className="text-[11px]" style={{ color: "var(--muted)" }}>
            Dicatat tiap 1 menit · {hint}
          </p>
        </div>
        <div role="tablist" className="flex flex-wrap gap-1.5">
          {REPORT_PERIODS.map((p) => {
            const active = p.key === period;
            return (
              <button
                key={p.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(p.key)}
                className="rounded-full border px-3 py-1 text-xs font-medium transition"
                style={
                  active
                    ? { background: "var(--accent)", borderColor: "transparent", color: "#ffffff" }
                    : { borderColor: "var(--border)", color: "var(--muted)", background: "transparent" }
                }
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p className="text-xs" style={{ color: "var(--bad)" }}>
          Riwayat gagal dimuat: {error}
        </p>
      )}

      {!report && !error && <p className="text-xs" style={{ color: "var(--muted)" }}>Memuat laporan…</p>}

      {report && report.current.samples === 0 && (
        <div className="rounded-lg p-4 text-xs" style={{ border: "1px dashed var(--border)", color: "var(--muted)" }}>
          Belum ada data untuk periode ini. Log dicatat setiap 1 menit selama aplikasi berjalan, jadi data akan
          muncul setelah beberapa menit.
        </div>
      )}

      {report && report.current.samples > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <CompareCard
              label="CPU rata-rata"
              value={formatPercent(report.current.cpuAvg ?? 0, 1)}
              sub={`maks ${formatPercent(report.current.cpuMax ?? 0, 1)}`}
              current={report.current.cpuAvg}
              previous={report.previous.cpuAvg}
              unit="pp"
            />
            <CompareCard
              label="RAM rata-rata"
              value={formatPercent(report.current.ramAvg ?? 0, 1)}
              sub={`maks ${formatPercent(report.current.ramMax ?? 0, 1)}`}
              current={report.current.ramAvg}
              previous={report.previous.ramAvg}
              unit="pp"
            />
            <CompareCard
              label="Disk tertinggi"
              value={formatPercent(report.current.diskMax ?? 0, 1)}
              sub="pemakaian maksimum"
              current={report.current.diskMax}
              previous={report.previous.diskMax}
              unit="pp"
            />
            <CompareCard
              label="Jaringan total"
              value={formatBytes(total(report.current))}
              sub={`↓ ${formatBytes(report.current.rxBytes)} · ↑ ${formatBytes(report.current.txBytes)}`}
              current={total(report.current)}
              previous={total(report.previous)}
              unit="%"
            />
          </div>

          <OverlayChart title="CPU" color={CPU_COLOR} report={report} pick={(p) => p.cpu} />
          <OverlayChart title="RAM" color={RAM_COLOR} report={report} pick={(p) => p.ram} />

          <ProcessCompare report={report} />
        </>
      )}
    </Panel>
  );
}

/**
 * Grafik garis dua periode yang saling menimpa. Sumbu X = waktu sejak awal periode,
 * sehingga "jam ke-3 hari ini" bisa langsung dibandingkan dengan "jam ke-3 kemarin".
 */
function OverlayChart({
  title,
  color,
  report,
  pick,
}: {
  title: string;
  color: string;
  report: Report;
  pick: (p: SeriesPoint) => number;
}) {
  const current = useMemo(() => toPath(report.series, pick, report), [report, pick]);
  const previous = useMemo(() => toPath(report.previousSeries, pick, report), [report, pick]);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    f,
    label: formatTick(report.currentFrom + Math.round(f * report.periodSecs), report.periodSecs),
  }));

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
        <span className="font-semibold" style={{ color: "var(--fg)" }}>
          Grafik {title}: periode ini vs sebelumnya
        </span>
        <span className="flex flex-wrap gap-3">
          <Legend color={color} solid label={`Periode ini (${formatRange(report.currentFrom, report.periodSecs)})`} />
          <Legend color="var(--muted)" solid={false} label={`Sebelumnya (${formatRange(report.previousFrom, report.periodSecs)})`} />
        </span>
      </div>

      <div className="flex gap-2">
        <div className="flex h-[120px] flex-col justify-between text-right text-[10px] tabular-nums" style={{ color: "var(--muted)" }}>
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div className="min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="none"
            className="h-[120px] w-full rounded-md"
            style={{ background: "var(--track)" }}
            role="img"
            aria-label={`Grafik ${title} dua periode`}
          >
            <line x1="0" x2={VIEW_W} y1={VIEW_H / 2} y2={VIEW_H / 2} stroke="var(--border)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <path d={previous} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" opacity="0.8" />
            <path d={current} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          <div className="mt-1 flex justify-between text-[10px] tabular-nums" style={{ color: "var(--muted)" }}>
            {ticks.map((t) => (
              <span key={t.f}>{t.label}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Ubah titik data menjadi path SVG. Titik di-plot di tengah bucket-nya. */
function toPath(points: SeriesPoint[], pick: (p: SeriesPoint) => number, report: Report): string {
  if (points.length === 0) return "";
  return points
    .map((p, i) => {
      const x = ((p.offsetSecs + report.bucketSecs / 2) / report.periodSecs) * VIEW_W;
      const clamped = Math.min(Math.max(pick(p), 0), 100);
      const y = VIEW_H - (clamped / 100) * VIEW_H;
      const cx = Math.min(Math.max(x, 0), VIEW_W).toFixed(1);
      return `${i === 0 ? "M" : "L"}${cx},${y.toFixed(1)}`;
    })
    .join(" ");
}

function Legend({ color, solid, label }: { color: string; solid: boolean; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="18" height="6" aria-hidden>
        <line x1="0" x2="18" y1="3" y2="3" stroke={color} strokeWidth="2" strokeDasharray={solid ? undefined : "4 3"} />
      </svg>
      {label}
    </span>
  );
}

/** Tabel proses dengan dua batang per baris: periode ini (berwarna) vs sebelumnya (abu-abu). */
function ProcessCompare({ report }: { report: Report }) {
  const previousByName = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of report.previousTopProcesses) map.set(p.name, p.avgCpu);
    return map;
  }, [report.previousTopProcesses]);

  const maxCpu = Math.max(
    1,
    ...report.topProcesses.map((p) => p.avgCpu),
    ...report.previousTopProcesses.map((p) => p.avgCpu),
  );

  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold">Proses terberat: periode ini vs sebelumnya</h3>
      {report.topProcesses.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--muted)" }}>Belum ada data proses.</p>
      ) : (
        <div className="overflow-hidden rounded-lg" style={{ border: "1px solid var(--border)" }}>
          <table className="w-full text-xs">
            <thead style={{ background: "var(--card-solid)" }}>
              <tr style={{ color: "var(--muted)" }}>
                <th className="px-2 py-1.5 text-left font-medium">Nama</th>
                <th className="px-2 py-1.5 text-left font-medium">CPU rata-rata</th>
                <th className="px-2 py-1.5 text-right font-medium">Selisih</th>
                <th className="px-2 py-1.5 text-right font-medium">RAM maks</th>
              </tr>
            </thead>
            <tbody>
              {report.topProcesses.map((p) => {
                const prev = previousByName.get(p.name);
                const delta = prev === undefined ? null : p.avgCpu - prev;
                const tone: Tone = delta === null ? "neutral" : delta > 0 ? "bad" : "good";
                return (
                  <tr key={p.name} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="max-w-[200px] truncate px-2 py-1.5" title={p.name}>{p.name || "—"}</td>
                    <td className="px-2 py-1.5">
                      <DualBar now={p.avgCpu} before={prev ?? null} max={maxCpu} />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {delta === null ? (
                        <span style={{ color: "var(--muted)" }}>baru</span>
                      ) : (
                        <Pill tone={tone}>
                          {delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} {Math.abs(delta).toFixed(1)} pp
                        </Pill>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{p.maxMemoryMb} MB</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="px-2 py-1.5 text-[10px]" style={{ color: "var(--muted)", borderTop: "1px solid var(--border)" }}>
            Batang berwarna = periode ini, abu-abu = periode sebelumnya. "baru" berarti proses ini tidak masuk daftar
            periode sebelumnya.
          </p>
        </div>
      )}
    </div>
  );
}

function DualBar({ now, before, max }: { now: number; before: number | null; max: number }) {
  const width = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="flex min-w-[160px] flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "var(--track)" }}>
          <div className="h-full rounded-full" style={{ width: width(now), background: CPU_COLOR }} />
        </div>
        <span className="w-12 text-right tabular-nums">{formatPercent(now, 1)}</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "var(--track)" }}>
          {before !== null && (
            <div className="h-full rounded-full" style={{ width: width(before), background: "var(--muted)", opacity: 0.6 }} />
          )}
        </div>
        <span className="w-12 text-right tabular-nums" style={{ color: "var(--muted)" }}>
          {before === null ? "—" : formatPercent(before, 1)}
        </span>
      </div>
    </div>
  );
}

/** Kartu perbandingan: nilai periode ini, selisih, dan nilai periode sebelumnya. */
function CompareCard({
  label,
  value,
  sub,
  current,
  previous,
  unit,
}: {
  label: string;
  value: string;
  sub: string;
  current: number | null;
  previous: number | null;
  /** "pp" = selisih poin persen, "%" = perubahan persen. */
  unit: "pp" | "%";
}) {
  const delta = diff(current, previous, unit);
  const tone: Tone = delta === null ? "neutral" : delta > 0 ? "bad" : "good";

  return (
    <div className="panel flex flex-col gap-1.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px]" style={{ color: "var(--muted)" }}>{label}</span>
        {delta !== null && (
          <Pill tone={tone}>
            {delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} {Math.abs(delta).toFixed(1)}
            {unit === "pp" ? " pp" : "%"}
          </Pill>
        )}
      </div>
      <p className="truncate text-lg font-semibold tabular-nums">{value}</p>
      <p className="truncate text-[10px]" style={{ color: "var(--muted)" }}>
        {sub}
        {previous !== null && ` · sebelumnya ${unit === "pp" ? formatPercent(previous, 1) : formatBytes(previous)}`}
      </p>
    </div>
  );
}

function total(s: Summary): number {
  return s.rxBytes + s.txBytes;
}

/** Selisih antara periode ini dan sebelumnya. null bila periode sebelumnya tidak punya data. */
function diff(current: number | null, previous: number | null, unit: "pp" | "%"): number | null {
  if (current === null || previous === null) return null;
  if (unit === "pp") return current - previous;
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/** Label sumbu: jam:menit untuk periode pendek, tanggal untuk periode panjang. */
function formatTick(unixSecs: number, periodSecs: number): string {
  const d = new Date(unixSecs * 1000);
  if (periodSecs <= 86_400) {
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

/** Rentang waktu singkat untuk legenda. */
function formatRange(fromSecs: number, periodSecs: number): string {
  const from = new Date(fromSecs * 1000);
  const to = new Date((fromSecs + periodSecs) * 1000);
  const fmt: Intl.DateTimeFormatOptions =
    periodSecs <= 86_400
      ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }
      : { day: "2-digit", month: "short", year: "numeric" };
  return `${from.toLocaleString("id-ID", fmt)} – ${to.toLocaleString("id-ID", fmt)}`;
}
