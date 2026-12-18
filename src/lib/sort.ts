export type SortDir = "asc" | "desc";

export interface SortState<K extends string> {
  key: K;
  dir: SortDir;
}

/**
 * Menentukan sort baru setelah header kolom diklik.
 * Kolom baru memakai arah awal `defaultDir`; kolom yang sama membalik arahnya.
 */
export function nextSort<K extends string>(
  current: SortState<K>,
  key: K,
  defaultDir: SortDir,
): SortState<K> {
  if (current.key !== key) return { key, dir: defaultDir };
  return { key, dir: current.dir === "asc" ? "desc" : "asc" };
}

/** Pengali untuk comparator: 1 untuk asc, -1 untuk desc. */
export function dirMultiplier(dir: SortDir): number {
  return dir === "asc" ? 1 : -1;
}
