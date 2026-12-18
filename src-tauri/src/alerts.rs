use std::collections::HashMap;
use std::time::{Duration, Instant};

use crate::config::AlertConfig;
use crate::metrics::Snapshot;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum AlertKind {
    Cpu,
    Ram,
    Disk,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Alert {
    pub kind: AlertKind,
    pub title: String,
    pub body: String,
}

/// Mengevaluasi ambang batas dan menahan notifikasi berulang dengan cooldown.
#[derive(Default)]
pub struct AlertEngine {
    last_fired: HashMap<AlertKind, Instant>,
}

impl AlertEngine {
    pub fn evaluate(&mut self, snapshot: &Snapshot, config: &AlertConfig, now: Instant) -> Vec<Alert> {
        if !config.enabled {
            return Vec::new();
        }

        let cooldown = Duration::from_secs(config.cooldown_secs);
        let mut alerts = Vec::new();

        let cpu = snapshot.cpu.global_usage;
        if cpu >= config.cpu_percent && self.try_fire(AlertKind::Cpu, now, cooldown) {
            alerts.push(Alert {
                kind: AlertKind::Cpu,
                title: "CPU tinggi".into(),
                body: format!("Penggunaan CPU {cpu:.0}% (ambang {:.0}%)", config.cpu_percent),
            });
        }

        let ram = snapshot.memory.used_percent;
        if ram >= config.ram_percent && self.try_fire(AlertKind::Ram, now, cooldown) {
            alerts.push(Alert {
                kind: AlertKind::Ram,
                title: "RAM hampir penuh".into(),
                body: format!("Penggunaan RAM {ram:.0}% (ambang {:.0}%)", config.ram_percent),
            });
        }

        // Hanya disk dengan pemakaian tertinggi yang diperiksa.
        let worst_disk = snapshot
            .disks
            .iter()
            .max_by(|a, b| a.used_percent.total_cmp(&b.used_percent));
        if let Some(disk) = worst_disk {
            if disk.used_percent >= config.disk_percent
                && self.try_fire(AlertKind::Disk, now, cooldown)
            {
                alerts.push(Alert {
                    kind: AlertKind::Disk,
                    title: "Disk hampir penuh".into(),
                    body: format!(
                        "{} terpakai {:.0}% (ambang {:.0}%)",
                        disk.mount_point, disk.used_percent, config.disk_percent
                    ),
                });
            }
        }

        alerts
    }

    /// Mengembalikan `true` dan mencatat waktu bila cooldown sudah lewat.
    fn try_fire(&mut self, kind: AlertKind, now: Instant, cooldown: Duration) -> bool {
        match self.last_fired.get(&kind) {
            Some(last) if now.duration_since(*last) < cooldown => false,
            _ => {
                self.last_fired.insert(kind, now);
                true
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::AlertConfig;
    use crate::metrics::{CpuMetrics, DiskMetrics, MemoryMetrics, NetworkMetrics, Snapshot};

    fn snapshot(cpu: f32, ram: f32) -> Snapshot {
        Snapshot {
            cpu: CpuMetrics { global_usage: cpu, ..Default::default() },
            memory: MemoryMetrics { used_percent: ram, ..Default::default() },
            disks: vec![DiskMetrics { mount_point: "C:\\".into(), used_percent: 50.0, ..Default::default() }],
            network: NetworkMetrics::default(),
            ..Default::default()
        }
    }

    fn cfg() -> AlertConfig {
        AlertConfig { enabled: true, cpu_percent: 90.0, ram_percent: 85.0, disk_percent: 90.0, cooldown_secs: 60 }
    }

    #[test]
    fn fires_only_above_threshold() {
        let mut engine = AlertEngine::default();
        let now = Instant::now();
        assert!(engine.evaluate(&snapshot(10.0, 10.0), &cfg(), now).is_empty());
        let fired = engine.evaluate(&snapshot(95.0, 10.0), &cfg(), now);
        assert_eq!(fired.len(), 1);
        assert_eq!(fired[0].kind, AlertKind::Cpu);
    }

    #[test]
    fn cooldown_suppresses_repeats_then_releases() {
        let mut engine = AlertEngine::default();
        let start = Instant::now();
        let snap = snapshot(0.0, 90.0);
        assert_eq!(engine.evaluate(&snap, &cfg(), start).len(), 1);
        assert!(engine.evaluate(&snap, &cfg(), start + Duration::from_secs(30)).is_empty());
        assert_eq!(engine.evaluate(&snap, &cfg(), start + Duration::from_secs(61)).len(), 1);
    }

    #[test]
    fn disabled_alerts_never_fire() {
        let mut engine = AlertEngine::default();
        let mut config = cfg();
        config.enabled = false;
        assert!(engine.evaluate(&snapshot(100.0, 100.0), &config, Instant::now()).is_empty());
    }
}
