import type { SortDir, SortState } from "../lib/sort";

interface SortHeaderProps<K extends string> {
  label: string;
  sortKey: K;
  sort: SortState<K>;
  onSort: (key: K) => void;
  align?: "left" | "right";
}

/** Header kolom yang bisa diklik untuk mengurutkan naik/turun. */
export function SortHeader<K extends string>({ label, sortKey, sort, onSort, align = "left" }: SortHeaderProps<K>) {
  const active = sort.key === sortKey;
  const ariaSort = active ? (sort.dir === "asc" ? "ascending" : "descending") : "none";

  return (
    <th aria-sort={ariaSort} className={`px-2 py-1 font-medium ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-wider transition"
        style={{ color: active ? "var(--fg)" : "var(--muted)" }}
      >
        {label}
        <span className="w-2 text-[9px]">{active ? arrow(sort.dir) : ""}</span>
      </button>
    </th>
  );
}

function arrow(dir: SortDir): string {
  return dir === "asc" ? "▲" : "▼";
}
