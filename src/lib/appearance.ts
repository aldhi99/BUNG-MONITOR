import { useCallback, useEffect, useState } from "react";

export const TEMPLATES = [
  { id: "glass", label: "Glass", description: "Panel transparan dengan efek blur" },
  { id: "solid", label: "Solid", description: "Panel solid tanpa efek kaca" },
] as const;

export type TemplateId = (typeof TEMPLATES)[number]["id"];

export const BACKGROUND_PRESETS = [
  { label: "Gelap", value: "#0b0c10" },
  { label: "Abu", value: "#1f2430" },
  { label: "Navy", value: "#1b2a4a" },
  { label: "Terang", value: "#eef1f4" },
  { label: "Krem", value: "#fff4e8" },
  { label: "Mint", value: "#e6f7f1" },
] as const;

export interface Appearance {
  template: TemplateId;
  /** Warna latar dalam format #rrggbb. */
  background: string;
}

export const DEFAULT_APPEARANCE: Appearance = { template: "glass", background: "#0b0c10" };

const STORAGE_KEY = "mon-pc.appearance";
const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

function parseAppearance(raw: string | null): Appearance | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Appearance>;
    const templateOk = TEMPLATES.some((t) => t.id === value.template);
    const backgroundOk = typeof value.background === "string" && HEX_PATTERN.test(value.background);
    if (templateOk && backgroundOk) return { template: value.template as TemplateId, background: value.background as string };
  } catch {
    // JSON rusak: abaikan dan pakai default.
  }
  return null;
}

export function loadAppearance(): Appearance {
  try {
    return parseAppearance(localStorage.getItem(STORAGE_KEY)) ?? DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function storeAppearance(appearance: Appearance): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Gagal menyimpan tidak fatal; pengaturan tetap berlaku sesi ini.
  }
}

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: Rgb, b: Rgb, t: number): string {
  const [r, g, bl] = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${r} ${g} ${bl})`;
}

/** Luminansi relatif (WCAG) untuk menentukan apakah latar tergolong gelap. */
function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Menurunkan seluruh warna tema dari satu warna latar. */
function themeVariables(background: string): Record<string, string> {
  const bg = hexToRgb(background);
  const white: Rgb = [255, 255, 255];
  const dark = luminance(bg) < 0.35;

  if (dark) {
    return {
      "--bg": background,
      "--fg": "#f1f5f9",
      "--muted": "#94a3b8",
      "--border": "rgba(255,255,255,0.12)",
      "--track": "rgba(255,255,255,0.14)",
      "--field": "rgba(0,0,0,0.35)",
      "--card-glass": "rgba(255,255,255,0.07)",
      "--card-solid": mix(bg, white, 0.08),
    };
  }
  return {
    "--bg": background,
    "--fg": "#1b2a4a",
    "--muted": "#64748b",
    "--border": "rgba(15,23,42,0.09)",
    "--track": "rgba(15,23,42,0.1)",
    "--field": "#ffffff",
    "--card-glass": "rgba(255,255,255,0.55)",
    "--card-solid": "#ffffff",
  };
}

/** Menerapkan tema ke <html>: atribut template dan variabel CSS warna. */
export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  root.dataset.template = appearance.template;
  // Native select/spinner mengikuti tema terang/gelap yang dipilih.
  root.style.colorScheme = luminance(hexToRgb(appearance.background)) < 0.35 ? "dark" : "light";
  for (const [name, value] of Object.entries(themeVariables(appearance.background))) {
    root.style.setProperty(name, value);
  }
}

/**
 * Tampilan yang sudah tersimpan. Perubahan dari panel Pengaturan hanya
 * berlaku setelah `save` dipanggil (tombol Simpan).
 */
export function useAppearance(): [Appearance, (next: Appearance) => void] {
  const [appearance, setAppearance] = useState<Appearance>(loadAppearance);

  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  const save = useCallback((next: Appearance) => {
    storeAppearance(next);
    setAppearance(next);
  }, []);

  return [appearance, save];
}
