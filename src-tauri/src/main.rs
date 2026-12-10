#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The built-in WebView protocol serves the bundled editor. No HTTP listener,
    // IPC commands, plugins, shell access, or server processes are needed.
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("failed to start NTK Cliproom");
}
