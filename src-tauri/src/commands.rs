use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tauri::{AppHandle, State};

use crate::config::Config;
use crate::error::{AppError, AppResult};
use crate::history::{Period, Report};
use crate::metrics::Snapshot;
use crate::{tray, AppState};

/// Snapshot terakhir dari poller (dipakai saat frontend baru dimuat).
#[tauri::command]
pub fn get_snapshot(state: State<'_, AppState>) -> Option<Snapshot> {
    state.latest_snapshot()
}

#[tauri::command]
pub fn get_config(state: State<'_, AppState>) -> Config {
    state.current_config()
}

/// Validasi dulu, lalu simpan. Poller dibangunkan agar interval baru langsung aktif.
#[tauri::command]
pub fn set_config(state: State<'_, AppState>, config: Config) -> AppResult<Config> {
    config.validate()?;
    Ok(state.replace_config(config))
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    tray::show_main_window(&app);
}

/// Laporan riwayat untuk periode "1h", "24h", "7d", "30d", atau "90d".
/// Async agar query SQL tidak berjalan di thread UI.
#[tauri::command]
pub async fn get_report(state: State<'_, AppState>, period: String) -> AppResult<Report> {
    let period = Period::parse(&period)
        .ok_or_else(|| AppError::History(format!("periode tidak dikenal: {period}")))?;
    state.history_report(period)
}

/// Menghentikan proses berdasarkan PID. Aplikasi tidak menghentikan dirinya sendiri.
/// Konfirmasi dilakukan di frontend; di sini hanya validasi dan eksekusi.
#[tauri::command]
pub fn kill_process(pid: u32) -> AppResult<()> {
    if pid == std::process::id() {
        return Err(AppError::Process("tidak bisa menghentikan BUNG MONITOR sendiri".into()));
    }

    let target = Pid::from_u32(pid);
    let mut sys = System::new().map_err(|e| AppError::Metrics(e.to_string()))?;
    let _ = sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[target]),
        true,
        ProcessRefreshKind::nothing(),
    );

    let process = sys
        .process(target)
        .ok_or_else(|| AppError::Process(format!("proses {pid} tidak ditemukan (sudah berhenti?)")))?;

    if process.kill() {
        Ok(())
    } else {
        Err(AppError::Process(format!(
            "proses {pid} tidak bisa dihentikan (izin ditolak atau proses sistem)"
        )))
    }
}
