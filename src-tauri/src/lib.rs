mod alerts;
mod commands;
mod config;
mod error;
mod history;
mod metrics;
mod poller;
mod ports;
mod tray;

use std::sync::Mutex;

use tauri::{Manager, WindowEvent};
use tokio::sync::Notify;

pub use error::{AppError, AppResult};

use config::Config;
use history::{History, Period, Report};
use metrics::Snapshot;

/// State bersama yang dikelola Tauri dan diakses oleh command & poller.
pub struct AppState {
    config: Mutex<Config>,
    latest: Mutex<Option<Snapshot>>,
    /// Log riwayat (SQLite). `None` bila database gagal dibuka saat start.
    history: Mutex<Option<History>>,
    /// Dibangunkan saat konfigurasi berubah agar interval baru langsung berlaku.
    wake: Notify,
}

impl AppState {
    fn new() -> Self {
        Self {
            config: Mutex::new(Config::default()),
            latest: Mutex::new(None),
            history: Mutex::new(None),
            wake: Notify::new(),
        }
    }

    pub fn attach_history(&self, history: History) {
        match self.history.lock() {
            Ok(mut guard) => *guard = Some(history),
            Err(poisoned) => *poisoned.into_inner() = Some(history),
        }
    }

    /// Mencatat sampel ke riwayat. Kegagalan hanya dicatat ke stderr agar polling tetap berjalan.
    pub fn record_history(&self, snapshot: &Snapshot) {
        let mut guard = match self.history.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        if let Some(history) = guard.as_mut() {
            if let Err(e) = history.record(snapshot) {
                eprintln!("gagal mencatat riwayat: {e}");
            }
        }
    }

    pub fn history_report(&self, period: Period) -> AppResult<Report> {
        let guard = match self.history.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        let history = guard
            .as_ref()
            .ok_or_else(|| AppError::History("database riwayat tidak tersedia".into()))?;
        history.report(period, history::now_secs())
    }

    /// Membaca konfigurasi. Jika mutex pernah poisoned, nilai terakhir tetap dipakai.
    pub fn current_config(&self) -> Config {
        match self.config.lock() {
            Ok(guard) => guard.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    }

    pub fn replace_config(&self, next: Config) -> Config {
        match self.config.lock() {
            Ok(mut guard) => *guard = next.clone(),
            Err(poisoned) => *poisoned.into_inner() = next.clone(),
        }
        self.wake.notify_one();
        next
    }

    pub fn store_snapshot(&self, snapshot: Snapshot) {
        match self.latest.lock() {
            Ok(mut guard) => *guard = Some(snapshot),
            Err(poisoned) => *poisoned.into_inner() = Some(snapshot),
        }
    }

    pub fn latest_snapshot(&self) -> Option<Snapshot> {
        match self.latest.lock() {
            Ok(guard) => guard.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    }
}

/// Titik masuk utama aplikasi (dipanggil dari main.rs).
pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            commands::get_snapshot,
            commands::get_config,
            commands::set_config,
            commands::show_main_window,
            commands::kill_process,
            commands::get_report,
        ])
        .setup(|app| {
            tray::create(app.handle())?;

            // Database riwayat di folder data aplikasi. Gagal dibuka tidak menghentikan aplikasi.
            match app.path().app_data_dir() {
                Ok(dir) => {
                    if let Err(e) = std::fs::create_dir_all(&dir) {
                        eprintln!("gagal membuat folder data: {e}");
                    }
                    match History::open(&dir.join("monitor.db")) {
                        Ok(history) => app.state::<AppState>().attach_history(history),
                        Err(e) => eprintln!("riwayat tidak aktif: {e}"),
                    }
                }
                Err(e) => eprintln!("folder data tidak ditemukan: {e}"),
            }

            if let Some(window) = app.get_webview_window("main") {
                // Tutup & minimize → sembunyikan ke tray; keluar lewat menu tray.
                let handle = window.clone();
                window.on_window_event(move |event| match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = handle.hide();
                    }
                    WindowEvent::Resized(_) if handle.is_minimized().unwrap_or(false) => {
                        let _ = handle.hide();
                    }
                    _ => {}
                });
            }

            poller::spawn(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!());

    if let Err(e) = result {
        eprintln!("aplikasi gagal dijalankan: {e}");
        std::process::exit(1);
    }
}
