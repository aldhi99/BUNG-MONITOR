use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::alerts::AlertEngine;
use crate::metrics::Collector;
use crate::AppState;

/// Nama event yang didengar frontend.
pub const EVENT_METRICS: &str = "metrics";
pub const EVENT_METRICS_ERROR: &str = "metrics-error";

/// Menjalankan loop polling di async runtime Tauri.
/// Pengambilan metrik dijalankan di thread blocking agar UI tidak tersendat.
pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut collector: Option<Collector> = None;
        let mut alerts = AlertEngine::default();

        loop {
            let state = app.state::<AppState>();
            let config = state.current_config();
            let interval = Duration::from_millis(config.interval_ms);

            // Buat collector bila belum ada (atau sebelumnya gagal).
            let current = match collector.take() {
                Some(c) => c,
                None => match Collector::new() {
                    Ok(c) => c,
                    Err(e) => {
                        emit_error(&app, e.to_string());
                        wait_for_next_tick(&app, interval).await;
                        continue;
                    }
                },
            };

            let joined = tauri::async_runtime::spawn_blocking(move || {
                let mut c = current;
                let snapshot = c.sample();
                (c, snapshot)
            })
            .await;

            let snapshot = match joined {
                Ok((c, snapshot)) => {
                    collector = Some(c);
                    snapshot
                }
                Err(e) => {
                    // Task blocking gagal (panic/cancel): collector hilang dan dibuat ulang berikutnya.
                    emit_error(&app, format!("pengambilan metrik gagal: {e}"));
                    wait_for_next_tick(&app, interval).await;
                    continue;
                }
            };

            let fired = alerts.evaluate(&snapshot, &config.alerts, Instant::now());
            for alert in &fired {
                if let Err(e) = app
                    .notification()
                    .builder()
                    .title(alert.title.clone())
                    .body(alert.body.clone())
                    .show()
                {
                    eprintln!("gagal menampilkan notifikasi: {e}");
                }
            }

            state.record_history(&snapshot);
            state.store_snapshot(snapshot.clone());
            if let Err(e) = app.emit(EVENT_METRICS, &snapshot) {
                eprintln!("gagal mengirim event metrik: {e}");
            }

            wait_for_next_tick(&app, interval).await;
        }
    });
}

/// Menunggu interval berikutnya. Bangun lebih awal bila konfigurasi berubah.
async fn wait_for_next_tick(app: &AppHandle, interval: Duration) {
    let state = app.state::<AppState>();
    let _ = tokio::time::timeout(interval, state.wake.notified()).await;
}

fn emit_error(app: &AppHandle, message: String) {
    if let Err(e) = app.emit(EVENT_METRICS_ERROR, message) {
        eprintln!("gagal mengirim event error: {e}");
    }
}
