#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Thin entry point: all app logic lives in the library crate (lib.rs).
fn main() {
    mon_pc_lib::run()
}
