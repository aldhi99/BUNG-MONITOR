import { useState, type ReactNode } from "react";
import { BACKGROUND_PRESETS, DEFAULT_APPEARANCE, TEMPLATES, type Appearance } from "../lib/appearance";
import type { Config } from "../types/metrics";

const INTERVAL_OPTIONS = [
  { value: 1000, label: "1 detik" },
  { value: 2000, label: "2 detik" },
  { value: 5000, label: "5 detik" },
];

interface SettingsPanelProps {
  config: Config;
  error: string | null;
  onSave: (next: Config) => Promise<boolean>;
  appearance: Appearance;
  onSaveAppearance: (next: Appearance) => void;
}

/**
 * Semua perubahan (tampilan dan konfigurasi) disimpan dalam draf dan
 * baru diterapkan ketika tombol Simpan ditekan.
 */
export function SettingsPanel({ config, error, onSave, appearance, onSaveAppearance }: SettingsPanelProps) {
  const [draftConfig, setDraftConfig] = useState<Config>(config);
  const [draftAppearance, setDraftAppearance] = useState<Appearance>(appearance);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const configDirty = JSON.stringify(draftConfig) !== JSON.stringify(config);
  const appearanceDirty = JSON.stringify(draftAppearance) !== JSON.stringify(appearance);
  const dirty = configDirty || appearanceDirty;

  const setAlert = <K extends keyof Config["alerts"]>(key: K, value: Config["alerts"][K]) =>
    setDraftConfig((prev) => ({ ...prev, alerts: { ...prev.alerts, [key]: value } }));

  const handleSave = async () => {
    setSaving(true);
    // Tampilan dan konfigurasi independen: tampilan tetap diterapkan meski simpan konfigurasi gagal.
    const configOk = configDirty ? await onSave(draftConfig) : true;
    if (appearanceDirty) onSaveAppearance(draftAppearance);
    setSaving(false);
    if (configOk) setSavedAt(Date.now());
  };

  const handleCancel = () => {
    setDraftConfig(config);
    setDraftAppearance(appearance);
  };

  return (
    <section className="panel panel-solid scroll-area flex max-h-[calc(100vh-6rem)] flex-col gap-4 overflow-y-auto p-4 text-xs">
      <Group title="Tampilan">
        <div className="grid grid-cols-2 gap-2">
          {TEMPLATES.map((t) => {
            const active = draftAppearance.template === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setDraftAppearance((prev) => ({ ...prev, template: t.id }))}
                className="rounded-lg border px-2.5 py-2 text-left transition"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  background: active ? "color-mix(in srgb, var(--accent) 12%, transparent)" : "transparent",
                }}
              >
                <span className="block text-xs font-medium">{t.label}</span>
                <span className="block text-[10px]" style={{ color: "var(--muted)" }}>{t.description}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2">
          <span style={{ color: "var(--muted)" }}>Warna latar</span>
          <div className="flex flex-wrap items-center gap-2">
            {BACKGROUND_PRESETS.map((p) => {
              const active = draftAppearance.background.toLowerCase() === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  title={p.label}
                  aria-label={`Latar ${p.label}`}
                  aria-pressed={active}
                  onClick={() => setDraftAppearance((prev) => ({ ...prev, background: p.value }))}
                  className="h-7 w-7 rounded-full border-2 transition"
                  style={{ background: p.value, borderColor: active ? "var(--accent)" : "var(--border)" }}
                />
              );
            })}
            <label className="flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
              <input
                type="color"
                aria-label="Warna latar kustom"
                value={draftAppearance.background}
                onChange={(e) => setDraftAppearance((prev) => ({ ...prev, background: e.target.value }))}
                className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              Kustom
            </label>
          </div>
          <button
            type="button"
            onClick={() => setDraftAppearance(DEFAULT_APPEARANCE)}
            className="self-start text-[11px] underline-offset-2 hover:underline"
            style={{ color: "var(--muted)" }}
          >
            Kembali ke default
          </button>
        </div>
      </Group>

      <Group title="Polling">
        <label className="flex flex-col gap-1" style={{ color: "var(--muted)" }}>
          Interval pembacaan
          <select
            value={draftConfig.intervalMs}
            onChange={(e) => setDraftConfig((prev) => ({ ...prev, intervalMs: Number(e.target.value) }))}
            className="field px-2.5 py-1.5 text-xs"
          >
            {INTERVAL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </Group>

      <Group
        title="Notifikasi ambang"
        right={
          <label className="flex items-center gap-2" style={{ color: "var(--muted)" }}>
            <input
              type="checkbox"
              checked={draftConfig.alerts.enabled}
              onChange={(e) => setAlert("enabled", e.target.checked)}
              className="h-4 w-4"
              style={{ accentColor: "var(--accent)" }}
            />
            Aktif
          </label>
        }
      >
        <div className="grid grid-cols-3 gap-2">
          <NumberField label="CPU %" value={draftConfig.alerts.cpuPercent} onChange={(v) => setAlert("cpuPercent", v)} />
          <NumberField label="RAM %" value={draftConfig.alerts.ramPercent} onChange={(v) => setAlert("ramPercent", v)} />
          <NumberField label="Disk %" value={draftConfig.alerts.diskPercent} onChange={(v) => setAlert("diskPercent", v)} />
        </div>
        <NumberField
          label="Cooldown (detik)"
          value={draftConfig.alerts.cooldownSecs}
          min={0}
          max={86400}
          step={30}
          onChange={(v) => setAlert("cooldownSecs", v)}
        />
      </Group>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {error && <p className="mr-auto text-[11px]" style={{ color: "var(--bad)" }}>{error}</p>}
        {!error && savedAt && !dirty && <p className="mr-auto text-[11px]" style={{ color: "var(--ok)" }}>Tersimpan.</p>}
        <button
          type="button"
          onClick={handleCancel}
          disabled={!dirty || saving}
          className="rounded-lg px-3 py-1.5 transition disabled:opacity-40"
          style={{ color: "var(--muted)" }}
        >
          Batal
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="rounded-lg px-4 py-1.5 font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: "var(--accent)" }}
        >
          {saving ? "Menyimpan…" : "Simpan"}
        </button>
      </div>
    </section>
  );
}

function Group({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}

function NumberField({ label, value, min = 1, max = 100, step = 1, onChange }: NumberFieldProps) {
  return (
    <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
      {label}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className="field px-2 py-1.5 text-xs tabular-nums"
      />
    </label>
  );
}
