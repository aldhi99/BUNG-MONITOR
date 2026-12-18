import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { APP_NAME, APP_VERSION, AUTHOR_NAME, SUPPORT_URL } from "../lib/appinfo";
import { IconButton, IconCoffee, IconInfo } from "./icons";

interface AboutActionsProps {
  open: boolean;
  /** Dipanggil saat popover ingin dibuka/ditutup. Status disimpan di pemanggil. */
  onOpenChange: (next: boolean) => void;
}

/**
 * Tombol kecil di navigasi: info (versi & pembuat) dan traktir kopi.
 * Popover ditutup saat klik di luar; keputusan buka/tutup ada di layout
 * agar bisa menutup panel Pengaturan secara bersamaan.
 */
export function AboutActions({ open, onOpenChange }: AboutActionsProps) {
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onOpenChange]);

  const support = async () => {
    try {
      await openUrl(SUPPORT_URL);
      setError(null);
    } catch (e) {
      setError(`Gagal membuka tautan: ${String(e)}`);
      onOpenChange(true);
    }
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-1.5">
      <IconButton label="Tentang aplikasi" active={open} onClick={() => onOpenChange(!open)}>
        <IconInfo />
      </IconButton>
      <IconButton label="Traktir kopi" onClick={support}>
        <IconCoffee />
      </IconButton>

      {open && (
        <div className="panel panel-solid absolute right-0 top-full z-50 mt-2 w-56 p-3 text-xs">
          <p className="text-sm font-semibold">{APP_NAME}</p>
          <p style={{ color: "var(--muted)" }}>Versi {APP_VERSION}</p>
          <p className="mt-2">
            Dibuat oleh <span className="font-medium">{AUTHOR_NAME}</span>
          </p>
          {error && (
            <p className="mt-2 text-[11px]" style={{ color: "var(--bad)" }}>
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
