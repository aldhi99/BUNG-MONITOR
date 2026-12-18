use std::collections::HashSet;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use sysinfo::{Disks, Networks, Process, ProcessRefreshKind, ProcessesToUpdate, System};

use crate::error::{AppError, AppResult};
use crate::ports::{self, PortInfo};

/// Jumlah proses teratas yang dikirim per kriteria (CPU dan RAM).
const TOP_PROCESSES: usize = 50;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub timestamp_ms: u64,
    pub hostname: String,
    pub os: String,
    pub uptime_secs: u64,
    pub cpu: CpuMetrics,
    pub memory: MemoryMetrics,
    pub disks: Vec<DiskMetrics>,
    pub network: NetworkMetrics,
    pub process_count: usize,
    pub processes: Vec<ProcessInfo>,
    pub ports: Vec<PortInfo>,
    /// Pesan error pembacaan port (None bila berhasil).
    pub port_error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuMetrics {
    pub brand: String,
    pub logical_cores: usize,
    pub global_usage: f32,
    pub per_core: Vec<f32>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryMetrics {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub used_percent: f32,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskMetrics {
    pub mount_point: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub used_percent: f32,
    pub removable: bool,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkMetrics {
    /// Laju penerimaan (byte/detik) sejak sampel sebelumnya.
    pub rx_bytes_per_sec: u64,
    /// Laju pengiriman (byte/detik) sejak sampel sebelumnya.
    pub tx_bytes_per_sec: u64,
    /// Total byte diterima sejak sistem menyala.
    pub total_rx_bytes: u64,
    pub total_tx_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    /// CPU dinormalisasi terhadap jumlah core (0–100 %).
    pub cpu_percent: f32,
    pub memory_bytes: u64,
}

/// Pengumpul metrik stateful. Disimpan di satu task polling agar sysinfo
/// tidak perlu dibuat ulang tiap siklus (lebih ringan).
pub struct Collector {
    sys: System,
    disks: Disks,
    networks: Networks,
    hostname: String,
    os: String,
    brand: String,
    logical_cores: usize,
    last_network_sample: Instant,
}

impl Collector {
    pub fn new() -> AppResult<Self> {
        let sys = System::new_all().map_err(|e| AppError::Metrics(e.to_string()))?;
        let disks =
            Disks::new_with_refreshed_list().map_err(|e| AppError::Metrics(e.to_string()))?;
        let networks =
            Networks::new_with_refreshed_list().map_err(|e| AppError::Metrics(e.to_string()))?;

        // Informasi statis: diambil sekali. Kegagalan di sini bukan fatal,
        // jadi diberi nilai cadangan yang eksplisit.
        let hostname = System::host_name().unwrap_or_else(|_| "unknown".into());
        let os = System::long_os_version().unwrap_or_else(|_| "unknown".into());
        let brand = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .unwrap_or_default();
        let logical_cores = sys.cpus().len();

        Ok(Self {
            sys,
            disks,
            networks,
            hostname,
            os,
            brand,
            logical_cores,
            last_network_sample: Instant::now(),
        })
    }

    /// Mengambil satu snapshot. Panggilan ini bersifat blocking (CPU-bound kecil),
    /// jalankan dari `spawn_blocking`.
    pub fn sample(&mut self) -> Snapshot {
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        let _ = self.sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory(),
        );
        self.disks.refresh(true);
        self.networks.refresh(true);

        let elapsed = self.last_network_sample.elapsed().as_secs_f64().max(0.001);
        self.last_network_sample = Instant::now();

        let processes = self.top_processes();
        let (ports, port_error) = ports::list(&self.sys);

        Snapshot {
            timestamp_ms: now_millis(),
            hostname: self.hostname.clone(),
            os: self.os.clone(),
            // Jika uptime tidak bisa dibaca, tampilkan 0 daripada menggagalkan seluruh sampel.
            uptime_secs: System::uptime().unwrap_or(0),
            cpu: self.cpu_metrics(),
            memory: self.memory_metrics(),
            disks: self.disk_metrics(),
            network: self.network_metrics(elapsed),
            process_count: self.sys.processes().len(),
            processes,
            ports,
            port_error,
        }
    }

    fn cpu_metrics(&self) -> CpuMetrics {
        CpuMetrics {
            brand: self.brand.clone(),
            logical_cores: self.logical_cores,
            global_usage: self.sys.global_cpu_usage(),
            per_core: self.sys.cpus().iter().map(|c| c.usage()).collect(),
        }
    }

    fn memory_metrics(&self) -> MemoryMetrics {
        let total = self.sys.total_memory();
        let used = self.sys.used_memory();
        MemoryMetrics {
            total_bytes: total,
            used_bytes: used,
            available_bytes: self.sys.available_memory(),
            used_percent: percent(used, total),
            swap_total_bytes: self.sys.total_swap(),
            swap_used_bytes: self.sys.used_swap(),
        }
    }

    fn disk_metrics(&self) -> Vec<DiskMetrics> {
        self.disks
            .iter()
            .filter(|d| d.total_space() > 0)
            .map(|d| {
                let total = d.total_space();
                let available = d.available_space();
                let used = total.saturating_sub(available);
                DiskMetrics {
                    mount_point: d.mount_point().to_string_lossy().into_owned(),
                    file_system: d.file_system().to_string_lossy().into_owned(),
                    total_bytes: total,
                    used_bytes: used,
                    available_bytes: available,
                    used_percent: percent(used, total),
                    removable: d.is_removable(),
                }
            })
            .collect()
    }

    fn network_metrics(&self, elapsed_secs: f64) -> NetworkMetrics {
        let mut metrics = NetworkMetrics::default();
        for (name, data) in self.networks.iter() {
            let name = name.to_string_lossy();
            // Lewati antarmuka loopback agar angka tidak bias oleh lalu lintas lokal.
            if name == "lo" || name.starts_with("Loopback") {
                continue;
            }
            metrics.rx_bytes_per_sec += data.received();
            metrics.tx_bytes_per_sec += data.transmitted();
            metrics.total_rx_bytes += data.total_received();
            metrics.total_tx_bytes += data.total_transmitted();
        }
        metrics.rx_bytes_per_sec = (metrics.rx_bytes_per_sec as f64 / elapsed_secs) as u64;
        metrics.tx_bytes_per_sec = (metrics.tx_bytes_per_sec as f64 / elapsed_secs) as u64;
        metrics
    }

    /// Menggabungkan proses teratas berdasarkan CPU dan RAM tanpa duplikat.
    fn top_processes(&self) -> Vec<ProcessInfo> {
        let processes: Vec<&Process> = self.sys.processes().values().collect();

        let mut by_cpu = processes.clone();
        by_cpu.sort_by(|a, b| b.cpu_usage().total_cmp(&a.cpu_usage()));

        let mut by_memory = processes;
        by_memory.sort_by_key(|p| std::cmp::Reverse(p.memory()));

        let cores = self.logical_cores.max(1) as f32;
        let mut seen = HashSet::new();
        let mut result = Vec::with_capacity(TOP_PROCESSES * 2);

        for process in by_cpu
            .into_iter()
            .take(TOP_PROCESSES)
            .chain(by_memory.into_iter().take(TOP_PROCESSES))
        {
            let pid = process.pid().as_u32();
            if seen.insert(pid) {
                result.push(ProcessInfo {
                    pid,
                    name: process.name().to_string_lossy().into_owned(),
                    cpu_percent: process.cpu_usage() / cores,
                    memory_bytes: process.memory(),
                });
            }
        }
        result
    }
}

fn percent(used: u64, total: u64) -> f32 {
    if total == 0 {
        0.0
    } else {
        (used as f64 / total as f64 * 100.0) as f32
    }
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sample_returns_plausible_values() {
        let mut collector = Collector::new().expect("collector harus bisa dibuat");
        let _first = collector.sample();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let snap = collector.sample();

        assert!(snap.memory.total_bytes > 0, "total RAM harus > 0");
        assert!(snap.memory.used_percent >= 0.0 && snap.memory.used_percent <= 100.0);
        assert!(snap.cpu.logical_cores > 0, "jumlah core harus > 0");
        assert_eq!(snap.cpu.per_core.len(), snap.cpu.logical_cores);
        assert!(snap.cpu.global_usage >= 0.0 && snap.cpu.global_usage <= 100.0);
        assert!(!snap.processes.is_empty(), "daftar proses tidak boleh kosong");
        assert!(snap.processes.len() <= TOP_PROCESSES * 2);
        assert!(snap.timestamp_ms > 0);
    }

    #[test]
    fn percent_handles_zero_total() {
        assert_eq!(percent(10, 0), 0.0);
        assert!((percent(50, 200) - 25.0).abs() < f32::EPSILON);
    }
}
