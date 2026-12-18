use std::collections::HashMap;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::metrics::Snapshot;

/// Jeda pencatatan sampel ke database.
const LOG_INTERVAL_SECS: i64 = 60;
/// Data lebih lama dari ini dihapus. Cukup untuk membandingkan periode 3 bulan dengan periode sebelumnya.
const RETENTION_SECS: i64 = 200 * 86_400;
const PRUNE_EVERY_SECS: i64 = 86_400;
/// Jumlah proses teratas yang disimpan per sampel.
const TOP_PROCESSES_PER_SAMPLE: usize = 5;
/// Jumlah titik grafik yang dikirim ke frontend untuk satu periode.
const SERIES_POINTS: i64 = 60;
/// Proses yang ditampilkan di laporan periode ini.
const TOP_PROCESSES_IN_REPORT: usize = 8;
/// Proses periode sebelumnya yang disimpan, agar bisa dicocokkan dengan daftar utama.
const PREVIOUS_PROCESSES_IN_REPORT: usize = 30;

/// Periode laporan yang didukung. Setiap periode dibandingkan dengan periode sebelumnya yang sama panjang.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Period {
    Hour1,
    Day1,
    Day7,
    Day30,
    Day90,
}

impl Period {
    pub fn parse(key: &str) -> Option<Self> {
        match key {
            "1h" => Some(Self::Hour1),
            "24h" => Some(Self::Day1),
            "7d" => Some(Self::Day7),
            "30d" => Some(Self::Day30),
            "90d" => Some(Self::Day90),
            _ => None,
        }
    }

    fn secs(self) -> i64 {
        match self {
            Self::Hour1 => 3_600,
            Self::Day1 => 86_400,
            Self::Day7 => 7 * 86_400,
            Self::Day30 => 30 * 86_400,
            Self::Day90 => 90 * 86_400,
        }
    }

    fn key(self) -> &'static str {
        match self {
            Self::Hour1 => "1h",
            Self::Day1 => "24h",
            Self::Day7 => "7d",
            Self::Day30 => "30d",
            Self::Day90 => "90d",
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct StoredProcess {
    name: String,
    cpu: f32,
    memory_mb: u64,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub samples: i64,
    pub cpu_avg: Option<f64>,
    pub cpu_max: Option<f64>,
    pub ram_avg: Option<f64>,
    pub ram_max: Option<f64>,
    pub disk_max: Option<f64>,
    pub rx_bytes: i64,
    pub tx_bytes: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesPoint {
    /// Detik sejak awal periode (awal bucket). Dipakai agar periode ini dan sebelumnya bisa disejajarkan.
    pub offset_secs: i64,
    pub cpu: f64,
    pub ram: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessAggregate {
    pub name: String,
    /// Rata-rata CPU (%) selama periode, dihitung dari seluruh sampel periode.
    pub avg_cpu: f64,
    pub max_memory_mb: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub period: String,
    pub generated_at: i64,
    /// Awal periode ini dan periode sebelumnya (unix detik). Akhir periode = awal + panjang periode.
    pub current_from: i64,
    pub previous_from: i64,
    pub period_secs: i64,
    /// Panjang satu bucket grafik (detik).
    pub bucket_secs: i64,
    pub current: Summary,
    pub previous: Summary,
    pub series: Vec<SeriesPoint>,
    pub previous_series: Vec<SeriesPoint>,
    pub top_processes: Vec<ProcessAggregate>,
    pub previous_top_processes: Vec<ProcessAggregate>,
}

/// Log riwayat berbasis SQLite. Dipakai dari satu task poller dan dari command laporan.
pub struct History {
    conn: Connection,
    last_logged_at: i64,
    last_prune_at: i64,
    last_totals: Option<(u64, u64)>,
    pending_rx: u64,
    pending_tx: u64,
}

impl History {
    pub fn open(path: &Path) -> AppResult<Self> {
        let conn = Connection::open(path).map_err(db_err)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS samples (
                 ts    INTEGER NOT NULL,
                 cpu   REAL    NOT NULL,
                 ram   REAL    NOT NULL,
                 disk  REAL    NOT NULL,
                 rx    INTEGER NOT NULL,
                 tx    INTEGER NOT NULL,
                 procs TEXT    NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_samples_ts ON samples (ts);",
        )
        .map_err(db_err)?;

        let last_logged_at: i64 = conn
            .query_row("SELECT COALESCE(MAX(ts), 0) FROM samples", [], |r| r.get(0))
            .map_err(db_err)?;

        Ok(Self {
            conn,
            last_logged_at,
            last_prune_at: 0,
            last_totals: None,
            pending_rx: 0,
            pending_tx: 0,
        })
    }

    /// Dipanggil setiap siklus polling. Byte jaringan dikumpulkan terus,
    /// dan sampel baru ditulis setiap `LOG_INTERVAL_SECS`.
    pub fn record(&mut self, snapshot: &Snapshot) -> AppResult<()> {
        let rx_total = snapshot.network.total_rx_bytes;
        let tx_total = snapshot.network.total_tx_bytes;
        if let Some((prev_rx, prev_tx)) = self.last_totals {
            // saturating_sub: bila penghitung di-reset (mis. setelah reboot), selisihnya 0.
            self.pending_rx += rx_total.saturating_sub(prev_rx);
            self.pending_tx += tx_total.saturating_sub(prev_tx);
        }
        self.last_totals = Some((rx_total, tx_total));

        let now = now_secs();
        if now - self.last_logged_at < LOG_INTERVAL_SECS {
            return Ok(());
        }

        let disk = snapshot
            .disks
            .iter()
            .map(|d| d.used_percent)
            .fold(0.0_f32, f32::max);
        let procs = top_processes(snapshot);
        let procs_json = serde_json::to_string(&procs).unwrap_or_else(|_| "[]".to_string());

        self.conn
            .execute(
                "INSERT INTO samples (ts, cpu, ram, disk, rx, tx, procs) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    now,
                    f64::from(snapshot.cpu.global_usage),
                    f64::from(snapshot.memory.used_percent),
                    f64::from(disk),
                    self.pending_rx as i64,
                    self.pending_tx as i64,
                    procs_json,
                ],
            )
            .map_err(db_err)?;

        self.pending_rx = 0;
        self.pending_tx = 0;
        self.last_logged_at = now;

        if now - self.last_prune_at >= PRUNE_EVERY_SECS {
            self.prune(now)?;
        }
        Ok(())
    }

    fn prune(&mut self, now: i64) -> AppResult<()> {
        self.conn
            .execute("DELETE FROM samples WHERE ts < ?1", params![now - RETENTION_SECS])
            .map_err(db_err)?;
        self.last_prune_at = now;
        Ok(())
    }

    /// Membuat laporan untuk periode `period` yang berakhir pada `now`,
    /// dibandingkan dengan periode sebelumnya yang sama panjang.
    pub fn report(&self, period: Period, now: i64) -> AppResult<Report> {
        let secs = period.secs();
        let current_from = now - secs;
        let previous_from = now - 2 * secs;

        let bucket = (secs / SERIES_POINTS).max(1);

        Ok(Report {
            period: period.key().to_string(),
            generated_at: now,
            current_from,
            previous_from,
            period_secs: secs,
            bucket_secs: bucket,
            current: self.summary(current_from, now)?,
            previous: self.summary(previous_from, current_from)?,
            series: self.series(current_from, now, current_from, bucket)?,
            previous_series: self.series(previous_from, current_from, previous_from, bucket)?,
            top_processes: self.top_processes(current_from, now, TOP_PROCESSES_IN_REPORT)?,
            previous_top_processes: self.top_processes(previous_from, current_from, PREVIOUS_PROCESSES_IN_REPORT)?,
        })
    }

    /// Rentang (from, to]. Sampel tanpa data menghasilkan `samples = 0` dan nilai `None`.
    fn summary(&self, from: i64, to: i64) -> AppResult<Summary> {
        self.conn
            .query_row(
                "SELECT COUNT(*), AVG(cpu), MAX(cpu), AVG(ram), MAX(ram), MAX(disk),
                        COALESCE(SUM(rx), 0), COALESCE(SUM(tx), 0)
                 FROM samples WHERE ts > ?1 AND ts <= ?2",
                params![from, to],
                |r| {
                    Ok(Summary {
                        samples: r.get(0)?,
                        cpu_avg: r.get(1)?,
                        cpu_max: r.get(2)?,
                        ram_avg: r.get(3)?,
                        ram_max: r.get(4)?,
                        disk_max: r.get(5)?,
                        rx_bytes: r.get(6)?,
                        tx_bytes: r.get(7)?,
                    })
                },
            )
            .map_err(db_err)
    }

    /// Titik grafik dirata-ratakan per bucket. `origin` adalah awal periode; offset dihitung darinya.
    fn series(&self, from: i64, to: i64, origin: i64, bucket: i64) -> AppResult<Vec<SeriesPoint>> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT ((ts - ?1) / ?2) * ?2 AS off, AVG(cpu), AVG(ram)
                 FROM samples WHERE ts > ?3 AND ts <= ?4
                 GROUP BY off ORDER BY off",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map(params![origin, bucket, from, to], |r| {
                Ok(SeriesPoint {
                    offset_secs: r.get(0)?,
                    cpu: r.get(1)?,
                    ram: r.get(2)?,
                })
            })
            .map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    /// Rata-rata CPU per proses di rentang waktu. Sampel tempat proses tidak masuk top 5 dihitung 0%.
    fn top_processes(&self, from: i64, to: i64, limit: usize) -> AppResult<Vec<ProcessAggregate>> {
        let mut stmt = self
            .conn
            .prepare("SELECT procs FROM samples WHERE ts > ?1 AND ts <= ?2")
            .map_err(db_err)?;
        let rows = stmt
            .query_map(params![from, to], |r| r.get::<_, String>(0))
            .map_err(db_err)?;

        let mut total_samples = 0_u64;
        // nama -> (jumlah CPU seluruh sampel, RAM maksimum)
        let mut acc: HashMap<String, (f64, u64)> = HashMap::new();
        for row in rows {
            let json = row.map_err(db_err)?;
            total_samples += 1;
            // Data JSON yang rusak dilewati saja, tidak menggagalkan laporan.
            let procs: Vec<StoredProcess> = serde_json::from_str(&json).unwrap_or_default();
            for p in procs {
                let entry = acc.entry(p.name).or_insert((0.0, 0));
                entry.0 += f64::from(p.cpu);
                entry.1 = entry.1.max(p.memory_mb);
            }
        }

        if total_samples == 0 {
            return Ok(Vec::new());
        }

        let mut list: Vec<ProcessAggregate> = acc
            .into_iter()
            .map(|(name, (cpu_sum, max_memory_mb))| ProcessAggregate {
                name,
                avg_cpu: cpu_sum / total_samples as f64,
                max_memory_mb,
            })
            .collect();
        list.sort_by(|a, b| b.avg_cpu.total_cmp(&a.avg_cpu));
        list.truncate(limit);
        Ok(list)
    }
}

fn top_processes(snapshot: &Snapshot) -> Vec<StoredProcess> {
    let mut procs: Vec<_> = snapshot.processes.iter().collect();
    procs.sort_by(|a, b| b.cpu_percent.total_cmp(&a.cpu_percent));
    procs
        .into_iter()
        .take(TOP_PROCESSES_PER_SAMPLE)
        .map(|p| StoredProcess {
            name: p.name.clone(),
            cpu: p.cpu_percent,
            memory_mb: p.memory_bytes / (1024 * 1024),
        })
        .collect()
}

pub fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn db_err(e: rusqlite::Error) -> AppError {
    AppError::History(e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_sample_and_reports_it() {
        let path = std::env::temp_dir().join(format!("bung-monitor-test-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);

        let mut history = History::open(&path).expect("database test harus bisa dibuka");
        let mut snap = Snapshot::default();
        snap.cpu.global_usage = 42.0;
        snap.memory.used_percent = 60.0;
        snap.network.total_rx_bytes = 1_000;
        history.record(&snap).expect("sampel pertama harus tercatat");

        // Sampel kedua dalam jeda yang sama tidak boleh menambah baris.
        snap.network.total_rx_bytes = 3_000;
        history.record(&snap).expect("pencatatan kedua tidak boleh gagal");

        let report = history.report(Period::Hour1, now_secs()).expect("laporan harus bisa dibuat");
        assert_eq!(report.current.samples, 1);
        assert_eq!(report.current.cpu_avg, Some(42.0));
        assert_eq!(report.current.ram_max, Some(60.0));
        assert_eq!(report.previous.samples, 0);
        assert_eq!(report.previous.cpu_avg, None);

        drop(history);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn parses_only_known_periods() {
        assert_eq!(Period::parse("24h"), Some(Period::Day1));
        assert_eq!(Period::parse("90d"), Some(Period::Day90));
        assert_eq!(Period::parse("5m"), None);
    }
}
