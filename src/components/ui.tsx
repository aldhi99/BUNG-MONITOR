import type { CSSProperties, ReactNode } from "react";
import type { Tab } from "../types/ui";

/** Kartu panel. Bentuknya diatur kelas `.panel`; permukaannya mengikuti template. */
export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return <section className={`panel ${className}`}>{children}</section>;
}

export type Tone = "good" | "bad" | "neutral";

const TONE_STYLE: Record<Tone, CSSProperties> = {
  good: { background: "color-mix(in srgb, var(--ok) 18%, transparent)", color: "var(--ok)" },
  bad: { background: "color-mix(in srgb, var(--bad) 18%, transparent)", color: "var(--bad)" },
  neutral: { background: "var(--track)", color: "var(--muted)" },
};

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
      style={TONE_STYLE[tone]}
    >
      {children}
    </span>
  );
}

/** Tab berbentuk pil; tab aktif memakai warna aksen. */
export function TabPills({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: Tab; label: string }[];
  active: Tab;
  onChange: (tab: Tab) => void;
}) {
  return (
    <div role="tablist" className="flex flex-wrap gap-2">
      {tabs.map((t) => {
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(t.id)}
            className="rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
            style={
              isActive
                ? { background: "var(--accent)", borderColor: "transparent", color: "#ffffff" }
                : { borderColor: "var(--border)", color: "var(--muted)", background: "transparent" }
            }
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Bar progres horizontal. */
export function Bar({ percent, color }: { percent: number; color: string }) {
  const clamped = Math.min(Math.max(percent, 0), 100);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: "var(--track)" }} role="meter" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${clamped}%`, background: color }} />
    </div>
  );
}
