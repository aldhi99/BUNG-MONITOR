# BUNG MONITOR

Aplikasi desktop ringan untuk memantau performa PC/server lokal secara real-time.
Dibuat oleh Bung BHediL · [Traktir kopi](https://linktr.ee/bungbhedil) ☕
Dibangun dengan **Tauri v2** (backend Rust + `sysinfo`, `netstat2`, `rusqlite`) dan **React + TypeScript + Tailwind CSS**.

## Fitur

### Pemantauan langsung

- CPU global & per-core, RAM/swap, disk, network I/O (laju dan total), uptime, hostname, OS, jumlah proses.
- Riwayat 60 titik untuk sparkline CPU/RAM/jaringan. Grafik SVG dibuat manual, tanpa library chart berat.
- Grafik batang penggunaan per core dan grafik donut memori.
- Status koneksi: `connecting` / `live` / `stale` / `error`, lengkap dengan pesan error saat pembacaan gagal.
- Interval polling 1 s / 2 s / 5 s dari panel pengaturan. Backend menerima 500–60000 ms; perubahan langsung aktif lewat sinyal `Notify`.

### Proses & port

- Tab **Proses**: 50 teratas berdasarkan CPU + 50 teratas berdasarkan RAM, digabung tanpa duplikat. Cari nama/PID, urutkan, dan hentikan proses lewat tombol **Hentikan** + konfirmasi kedua. Klik baris untuk mengunci daftar saat refresh dijeda, sehingga PID tidak bergeser saat memilih; lepas kunci kapan saja. Tampilan dibatasi 150 baris.
- Tab **Port**: socket TCP/UDP IPv4/IPv6 via `netstat2`, maksimal 500 socket. Filter protokol, state `LISTEN`/`ESTABLISHED`, cari port/PID/nama proses, serta tampil PID + nama proses pemilik. Gagal membaca port tidak menggagalkan metrik lain; error muncul terpisah.

### Riwayat & laporan

- Sampel dicatat setiap 1 menit ke SQLite (`monitor.db` di folder data aplikasi, mode WAL). Retensi 200 hari, pembersihan harian.
- Tiap sampel menyimpan CPU, RAM, disk tertinggi, delta rx/tx, dan 5 proses teratas.
- Periode laporan: `1h`, `24h`, `7d`, `30d`, `90d`. Setiap periode dibandingkan dengan periode sebelumnya yang sama panjang.
- Isi laporan: rata-rata/maksimum CPU & RAM, disk maksimum, total jaringan, grafik overlay 60 bucket, dan tabel perbandingan proses terberat. Rata-rata CPU proses dihitung dari seluruh sampel; proses yang tidak masuk 5 teratas pada suatu sampel dihitung 0%.
- Laporan dimuat ulang tiap 30 detik selama tab **Riwayat** terbuka. Kegagalan membuka database tidak menghentikan aplikasi.

### Notifikasi & tampilan

- Notifikasi desktop saat ambang CPU / RAM / disk terlampaui, dengan cooldown per jenis alert. Default: CPU 90%, RAM 85%, disk 90%, cooldown 300 detik.
- System tray: klik kiri atau menu **Tampilkan jendela** untuk memunculkan jendela, **Keluar** untuk menutup aplikasi. Tutup atau minimize jendela → sembunyi ke tray.
- Tema `glass` / `solid`, 6 preset warna latar + warna kustom, disimpan di `localStorage`. Warna teks dan panel diturunkan otomatis dari luminansi latar.

## Struktur

```
src/                      Frontend React + TS
  App.tsx, main.tsx, index.css
  components/             ProcessTable, PortTable, HistoryPanel, SettingsPanel,
                          StatusBadge, Sparkline, ConfirmDialog, SortHeader,
                          AboutCard, icons.tsx, ui.tsx, charts/{BarChart,DonutChart}.tsx
  hooks/useMonitor.ts     Listener event "metrics"/"metrics-error", status koneksi, konfigurasi
  layouts/                DashboardLayout.tsx
  lib/                    format.ts, history.ts, sort.ts, appearance.ts, appinfo.ts
  types/                  metrics.ts, report.ts, ui.ts
src-tauri/
  Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json
  src/
    main.rs               Entry point tipis
    lib.rs                AppState, setup Tauri, aturan jendela (close/minimize → tray)
    metrics.rs            Collector sysinfo → Snapshot
    ports.rs              Socket TCP/UDP + nama proses (netstat2)
    poller.rs             Loop polling async (spawn_blocking + event "metrics")
    alerts.rs             Evaluasi ambang + cooldown
    history.rs            Database riwayat + laporan perbandingan
    config.rs             Config & validasi
    commands.rs           get_snapshot, get_config, set_config, show_main_window,
                          kill_process, get_report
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
cd src-tauri && cargo test     # unit test config, alerts, history, ports
```

Versi UI dibaca dari `package.json`; samakan dengan `version` di `src-tauri/tauri.conf.json` saat merilis.

## Optimasi ukuran binary

Profil `release` di `Cargo.toml` sudah memakai `lto`, `codegen-units = 1`, `opt-level = "s"`, `panic = "abort"`, dan `strip`.
Tambahan yang bisa dilakukan:

- Hapus fitur tauri yang tidak dipakai; aplikasi ini hanya memerlukan `tray-icon`.
- Jalankan `cargo bloat --release` untuk melihat dependensi terbesar.
- Gunakan `upx` (opsional, sebaiknya diuji dulu karena bisa memicu false positive antivirus).

## Catatan keamanan

- Frontend tidak memiliki izin filesystem, shell, atau jaringan. Izin hanya `core:default`, `notification:default`, dan `opener:default` (terakhir dipakai untuk membuka tautan traktir kopi di browser).
- CSP dibatasi ke `'self'` plus IPC Tauri; tidak ada `eval` atau sumber eksternal. `withGlobalTauri` dimatikan.
- Aplikasi membaca metrik. Satu-satunya aksi yang mengubah sistem adalah menghentikan proses (`kill_process`), dan itu hanya lewat tombol **Hentikan** yang butuh konfirmasi kedua. Aplikasi menolak menghentikan dirinya sendiri, dan proses yang dilindungi OS akan gagal dengan pesan error.
- Nilai konfigurasi dari frontend divalidasi di backend (`Config::validate`) sebelum dipakai.
- Riwayat menyimpan nama proses di `monitor.db`. Pembacaan proses dapat menampilkan nama proses milik pengguna lain; jika dipakai di server bersama, batasi akses ke aplikasi.
- Kegagalan menulis riwayat hanya dicatat ke stderr agar polling tetap berjalan.
