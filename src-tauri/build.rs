use std::env;
use std::path::PathBuf;

fn main() {
    let windows = env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows");
    let linux = env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("linux");
    let mpv = env::var_os("CARGO_FEATURE_MPV_EMBED").is_some();

    // `mpv_engine`: this build carries the embedded mpv engine (src/mpv).
    println!("cargo:rustc-check-cfg=cfg(mpv_engine)");
    if mpv && (linux || windows) {
        println!("cargo:rustc-cfg=mpv_engine");
    }
    if windows {
        windows_libmpv(mpv);
    }
    tauri_build::build()
}

/// libmpv is no system library on Windows: scripts/stage-libmpv-windows.mjs
/// fetches it. The installer carries the DLL (tauri.windows.conf.json), so
/// every Windows build needs it there, with the engine or without.
fn windows_libmpv(mpv: bool) {
    let manifest = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap_or_default());
    let staged = manifest.join("mpv-staging");
    for name in ["libmpv-2.dll", "mpv.lib"] {
        let path = staged.join(name);
        println!("cargo:rerun-if-changed={}", path.display());
        if !path.is_file() {
            println!(
                "cargo:warning={} is missing: run `node scripts/stage-libmpv-windows.mjs`",
                path.display()
            );
        }
    }
    if mpv {
        println!("cargo:rustc-link-search=native={}", staged.display());
        // Mapped on the first call instead of at launch (src/mpv/win32.rs):
        // the library is over 100 MB, and most runs never use it. For every
        // target, so the test binaries start without a Vulkan loader too.
        println!("cargo:rustc-link-arg=/DELAYLOAD:libmpv-2.dll");
        println!("cargo:rustc-link-arg=delayimp.lib");
    }
}
