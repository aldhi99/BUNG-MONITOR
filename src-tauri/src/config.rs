use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

/// Batas interval polling (ms). Di bawah 500 ms terlalu boros CPU.
pub const MIN_INTERVAL_MS: u64 = 500;
pub const MAX_INTERVAL_MS: u64 = 60_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertConfig {
    pub enabled: bool,
    /// Ambang CPU global (%).
    pub cpu_percent: f32,
    /// Ambang RAM terpakai (%).
    pub ram_percent: f32,
    /// Ambang disk terpakai (%) untuk disk mana pun.
    pub disk_percent: f32,
    /// Jeda minimum (detik) antar notifikasi untuk jenis alert yang sama.
    pub cooldown_secs: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub interval_ms: u64,
    pub alerts: AlertConfig,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            interval_ms: 2000,
            alerts: AlertConfig {
                enabled: true,
                cpu_percent: 90.0,
                ram_percent: 85.0,
                disk_percent: 90.0,
                cooldown_secs: 300,
            },
        }
    }
}

impl Config {
    /// Memastikan nilai dari frontend berada dalam rentang yang aman.
    pub fn validate(&self) -> AppResult<()> {
        if !(MIN_INTERVAL_MS..=MAX_INTERVAL_MS).contains(&self.interval_ms) {
            return Err(AppError::InvalidConfig(format!(
                "interval harus antara {MIN_INTERVAL_MS} dan {MAX_INTERVAL_MS} ms"
            )));
        }

        let thresholds = [
            ("CPU", self.alerts.cpu_percent),
            ("RAM", self.alerts.ram_percent),
            ("disk", self.alerts.disk_percent),
        ];
        for (name, value) in thresholds {
            if !(1.0..=100.0).contains(&value) {
                return Err(AppError::InvalidConfig(format!(
                    "ambang {name} harus antara 1 dan 100 (%)"
                )));
            }
        }

        if self.alerts.cooldown_secs > 86_400 {
            return Err(AppError::InvalidConfig(
                "cooldown maksimal 86400 detik (24 jam)".into(),
            ));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_is_valid() {
        assert!(Config::default().validate().is_ok());
    }

    #[test]
    fn rejects_out_of_range_values() {
        let bad_interval = Config { interval_ms: 10, ..Config::default() };
        assert!(bad_interval.validate().is_err());

        let mut bad_threshold = Config::default();
        bad_threshold.alerts.ram_percent = 0.0;
        assert!(bad_threshold.validate().is_err());
    }
}
