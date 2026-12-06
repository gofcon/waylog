use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::Duration;
use tauri::image::Image;
use tauri::Manager;

static SERVER_PROCESS: Mutex<Option<Child>> = Mutex::new(None);

fn is_server_ready() -> bool {
    let addr = match "127.0.0.1:3000".parse() {
        Ok(a) => a,
        Err(_) => return false,
    };

    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(500)) {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
        let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
        let req = b"GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:3000\r\nConnection: close\r\n\r\n";
        if stream.write_all(req).is_ok() {
            let mut buf = [0u8; 512];
            if let Ok(n) = stream.read(&mut buf) {
                let resp = String::from_utf8_lossy(&buf[..n]);
                return resp.contains("200") && resp.contains("\"waylog\"");
            }
        }
    }
    false
}

fn find_server_script(app: &tauri::App) -> Option<PathBuf> {
    let mut candidates = Vec::new();

    // 1. Check resource directory
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("_up_").join(".output").join("server").join("index.mjs"));
        candidates.push(resource_dir.join(".output").join("server").join("index.mjs"));
        candidates.push(resource_dir.join("resources").join("_up_").join(".output").join("server").join("index.mjs"));
    }

    // 2. Check exe directory
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("_up_").join(".output").join("server").join("index.mjs"));
            candidates.push(exe_dir.join(".output").join("server").join("index.mjs"));
            candidates.push(exe_dir.join("resources").join("_up_").join(".output").join("server").join("index.mjs"));
            candidates.push(exe_dir.join("..").join("..").join(".output").join("server").join("index.mjs"));
            candidates.push(exe_dir.join("..").join("..").join("..").join(".output").join("server").join("index.mjs"));
        }
    }

    // 3. Check current working dir and known paths
    candidates.push(PathBuf::from(".output/server/index.mjs"));
    candidates.push(PathBuf::from("../.output/server/index.mjs"));
    candidates.push(PathBuf::from("../../.output/server/index.mjs"));
    candidates.push(PathBuf::from("../../../.output/server/index.mjs"));

    for c in &candidates {
        if c.exists() {
            return Some(c.clone());
        }
    }

    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    builder = builder.setup(|app| {
        if cfg!(debug_assertions) {
            let _ = app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log::LevelFilter::Info)
                    .build(),
            );
        }

        // Check if server is already running (e.g. dev mode)
        if !is_server_ready() {
            if let Some(script) = find_server_script(app) {
                log::info!("Starting background Nitro server: {:?}", script);
                #[cfg(target_os = "windows")]
                use std::os::windows::process::CommandExt;

                let mut cmd = Command::new("node");
                cmd.arg(&script).env("PORT", "3000");

                if let Some(parent) = script.parent() {
                    cmd.current_dir(parent);
                }

                // CREATE_NO_WINDOW on Windows to avoid opening a blank cmd window
                #[cfg(target_os = "windows")]
                cmd.creation_flags(0x08000000);

                match cmd.spawn() {
                    Ok(child) => {
                        if let Ok(mut lock) = SERVER_PROCESS.lock() {
                            *lock = Some(child);
                        }
                    }
                    Err(e) => {
                        log::error!("Failed to spawn Nitro server: {:?}", e);
                    }
                }
            }
        }

        // Explicitly set window icon on startup
        if let Some(window) = app.get_webview_window("main") {
            if let Ok(icon) = Image::from_bytes(include_bytes!("../icons/128x128.png")) {
                let _ = window.set_icon(icon);
            }
        }

        // Background thread to poll server and navigate webview window once ready
        let handle = app.handle().clone();
        std::thread::spawn(move || {
            for _ in 0..60 {
                std::thread::sleep(Duration::from_millis(300));
                if is_server_ready() {
                    log::info!("Nitro server is ready! Navigating window to http://localhost:3000");
                    if let Some(window) = handle.get_webview_window("main") {
                        if let Ok(icon) = Image::from_bytes(include_bytes!("../icons/128x128.png")) {
                            let _ = window.set_icon(icon);
                        }
                        let _ = window.navigate("http://localhost:3000".parse().unwrap());
                    }
                    break;
                }
            }
        });

        Ok(())
    });

    builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Ok(mut lock) = SERVER_PROCESS.lock() {
                    if let Some(mut child) = lock.take() {
                        let _ = child.kill();
                    }
                }
            }
        });
}
