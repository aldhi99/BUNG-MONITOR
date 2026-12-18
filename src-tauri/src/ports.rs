use netstat2::{
    get_sockets_info, AddressFamilyFlags, ProtocolFlags, ProtocolSocketInfo, SocketInfo,
};
use serde::Serialize;
use sysinfo::{Pid, System};

/// Batas jumlah socket yang dikirim per siklus agar payload tetap kecil.
const MAX_PORTS: usize = 500;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortInfo {
    /// "TCP" atau "UDP".
    pub protocol: String,
    pub local_addr: String,
    pub local_port: u16,
    /// `None` untuk UDP atau koneksi TCP yang belum punya peer (listen).
    pub remote_addr: Option<String>,
    pub remote_port: Option<u16>,
    /// State TCP (LISTEN, ESTABLISHED, ...) atau "-" untuk UDP.
    pub state: String,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
}

/// Mengambil daftar socket TCP/UDP aktif beserta proses pemiliknya.
/// Mengembalikan pesan error terpisah agar kegagalan port tidak menggagalkan metrik lain.
pub fn list(sys: &System) -> (Vec<PortInfo>, Option<String>) {
    match get_sockets_info(
        AddressFamilyFlags::IPV4 | AddressFamilyFlags::IPV6,
        ProtocolFlags::TCP | ProtocolFlags::UDP,
    ) {
        Ok(sockets) => {
            let ports = sockets
                .into_iter()
                .take(MAX_PORTS)
                .map(|socket| to_port_info(sys, socket))
                .collect();
            (ports, None)
        }
        Err(e) => (Vec::new(), Some(format!("gagal membaca port: {e}"))),
    }
}

fn to_port_info(sys: &System, socket: SocketInfo) -> PortInfo {
    let pid = socket.associated_pids.first().copied();
    let process_name = pid
        .and_then(|p| sys.process(Pid::from_u32(p)))
        .map(|p| p.name().to_string_lossy().into_owned());

    match socket.protocol_socket_info {
        ProtocolSocketInfo::Tcp(tcp) => PortInfo {
            protocol: "TCP".into(),
            local_addr: tcp.local_addr.to_string(),
            local_port: tcp.local_port,
            remote_addr: (tcp.remote_port != 0).then(|| tcp.remote_addr.to_string()),
            remote_port: (tcp.remote_port != 0).then_some(tcp.remote_port),
            state: tcp.state.to_string(),
            pid,
            process_name,
        },
        ProtocolSocketInfo::Udp(udp) => PortInfo {
            protocol: "UDP".into(),
            local_addr: udp.local_addr.to_string(),
            local_port: udp.local_port,
            remote_addr: None,
            remote_port: None,
            state: "-".into(),
            pid,
            process_name,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_sockets_without_error() {
        let sys = System::new_all().expect("sysinfo harus bisa diinisialisasi");
        let (ports, error) = list(&sys);
        assert!(error.is_none(), "pembacaan port gagal: {error:?}");
        assert!(ports.len() <= MAX_PORTS);
        for port in &ports {
            assert!(port.protocol == "TCP" || port.protocol == "UDP");
        }
    }
}
