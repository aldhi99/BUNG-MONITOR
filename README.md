# BUNG MONITOR

Aplikasi desktop ringan untuk memantau performa PC/server lokal secara real-time.
Dibuat oleh Bung BHediL · [Traktir kopi](https://linktr.ee/bungbhedil) ☕
Dibangun dengan **Tauri v2** (backend Rust + `sysinfo`) dan **React + TypeScript + Tailwind CSS**.

## Fitur

- CPU (global & per-core), RAM/swap, disk, network I/O (laju dan total), uptime.
- Riwayat 60 titik untuk grafik area (SVG, tanpa library chart berat).
- Tabel proses teratas (50 berdasarkan CPU + 50 berdasarkan RAM) dengan pencarian dan pengurutan.
- Interval polling 1s / 2s / 5s, dapat diubah dari panel pengaturan.
- Notifikasi desktop saat ambang CPU / RAM / disk terlampaui, dengan cooldown anti-spam.
- System tray: tampilkan jendela, keluar. Tutup atau minimize jendela → sembunyi ke tray.
- Status koneksi (Live / Tertunda / Error) dan pesan error jika pembacaan gagal.

## Struktur

```
src/                      Frontend React + TS
  App.tsx, main.tsx, index.css
  components/             MetricCard, Sparkline, ProcessTable, SettingsPanel, StatusBadge
  hooks/useMonitor.ts     Listener event "metrics" + status koneksi + konfigurasi
  lib/                    format.ts, history.ts
  types/metrics.ts        Tipe yang mencerminkan struct Rust (camelCase)
src-tauri/
  Cargo.toml, build.rs, tauri.conf.json
  capabilities/default.json
  src/
    main.rs               Entry point tipis
    lib.rs                AppState, setup Tauri, aturan jendela (close/minimize → tray)
    metrics.rs            Collector sysinfo → Snapshot
    poller.rs             Loop polling async (spawn_blocking + event "metrics")
    alerts.rs             Evaluasi ambang + cooldown
    config.rs             Config & validasi
    commands.rs           get_snapshot, get_config, set_config, show_main_window
    tray.rs               Ikon tray & menu
    error.rs              AppError terpusat
```

## Prasyarat

- Node.js 20+ dan npm
- Rust stable (rustup) dengan toolchain MSVC di Windows (Visual Studio Build Tools “Desktop development with C++”)
- Linux: paket WebKitGTK 4.1 (lihat dokumentasi Tauri v2 untuk distro Anda)

## Menjalankan

```bash
npm install
npm run tauri dev      # pengembangan (hot reload)
npm run tauri build    # bundle rilis (installer di src-tauri/target/release/bundle)
```

Pemeriksaan cepat tanpa membangun jendela:

```bash
npm run build                  # tsc + vite build
cd src-tauri && cargo check    # backend Rust
```

## Optimasi ukuran binary

Profil `release` di `Cargo.toml` sudah memakai `lto`, `codegen-units = 1`, `opt-level = "s"`, `panic = "abort"`, dan `strip`.
Tambahan yang bisa dilakukan:

- Hapus fitur tauri yang tidak dipakai; aplikasi ini hanya memerlukan `tray-icon`.
- Jalankan `cargo bloat --release` untuk melihat dependensi terbesar.
- Gunakan `upx` (opsional, sebaiknya diuji dulu karena bisa memicu false positive antivirus).

## Catatan keamanan

- Frontend tidak memiliki izin filesystem, shell, atau jaringan. Izin hanya `core:default` dan `notification:default`.
- CSP dibatasi ke `'self'` plus IPC Tauri; tidak ada `eval` atau sumber eksternal.
- Aplikasi membaca metrik. Satu-satunya aksi yang mengubah sistem adalah menghentikan proses (`kill_process`), dan itu hanya lewat tombol **Hentikan** yang butuh konfirmasi kedua. Aplikasi menolak menghentikan dirinya sendiri, dan proses yang dilindungi OS akan gagal dengan pesan error.
- Nilai konfigurasi dari frontend divalidasi di backend (`Config::validate`) sebelum disimpan.
- Pembacaan proses dapat menampilkan nama proses milik pengguna lain; jika dipakai di server bersama, batasi akses ke aplikasi.
