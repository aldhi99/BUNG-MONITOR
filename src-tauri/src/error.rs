use serde::{Serialize, Serializer};
use thiserror::Error;

/// Error terpusat untuk seluruh backend. Dikirim ke frontend sebagai string.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("gagal membaca metrik sistem: {0}")]
    Metrics(String),

    #[error("konfigurasi tidak valid: {0}")]
    InvalidConfig(String),

    #[error("gagal membuat tray: {0}")]
    Tray(String),

    #[error("riwayat: {0}")]
    History(String),

    #[error("gagal menghentikan proses: {0}")]
    Process(String),

    #[error("kesalahan Tauri: {0}")]
    Tauri(#[from] tauri::Error),
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
