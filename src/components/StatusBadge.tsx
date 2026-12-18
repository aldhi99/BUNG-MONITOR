import type { ConnectionStatus } from "../types/metrics";

const STATUS_STYLE: Record<ConnectionStatus, { label: string; dot: string; text: string }> = {
  connecting: { label: "Menghubungkan…", dot: "#94a3b8", text: "var(--muted)" },
  live: { label: "Live", dot: "#22c55e", text: "var(--ok)" },
  stale: { label: "Tertunda", dot: "#f59e0b", text: "#d97706" },
  error: { label: "Error", dot: "#ef4444", text: "#ef4444" },
};

export function StatusBadge({ status }: { status: ConnectionStatus }) {
  const style = STATUS_STYLE[status];
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
      style={{ borderColor: "var(--border)", background: "var(--card-solid)", color: style.text }}
    >
      <span className="relative flex h-2 w-2">
        {status === "live" && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: style.dot }} />
        )}
        <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: style.dot }} />
      </span>
      {style.label}
    </span>
  );
}
