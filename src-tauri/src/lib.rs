use std::path::Path;
use tauri::ipc::Response;
use tauri_plugin_fs::FsExt;

const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "avif"];

/// Bytes of an image that a markdown file shows (PRD P-16). Images can sit next to the
/// file, in a sibling folder or anywhere the markdown points, so this is not limited to
/// the folders the user opened; it reads image files only.
#[tauri::command]
fn read_image(path: String) -> Result<Response, String> {
    let ext = Path::new(&path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !IMAGE_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("not an image: {path}"));
    }
    std::fs::read(&path).map(Response::new).map_err(|e| e.to_string())
}

/// Explorer "up" button (PRD C-13): the folder above an open folder becomes readable and
/// is returned. Only for a folder the app may already read; None at the top of a drive.
#[tauri::command]
fn allow_parent_folder(app: tauri::AppHandle, path: String) -> Result<Option<String>, String> {
    let scope = app.fs_scope();
    if !scope.is_allowed(&path) {
        return Err(format!("not an open folder: {path}"));
    }
    let Some(parent) = Path::new(&path).parent().filter(|p| !p.as_os_str().is_empty()) else {
        return Ok(None);
    };
    if !parent.is_dir() {
        return Ok(None);
    }
    scope.allow_directory(parent, true).map_err(|e| e.to_string())?;
    Ok(Some(parent.to_string_lossy().into_owned()))
}

/// Whether this is the portable exe rather than an installed copy. The installer leaves
/// `uninstall.exe` next to the app; the portable exe has none. Auto update runs the
/// installer, which would add an installed copy instead of updating the portable one,
/// so the portable exe skips it (MarkDownMap_Run.bat fetches the latest version instead).
#[tauri::command]
fn is_portable() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| !dir.join("uninstall.exe").exists()))
        .unwrap_or(false)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        // After fs: restores the folders/files the user granted in earlier sessions
        // (picked in a dialog or dropped on the window), so the last workspace reopens.
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Checks GitHub Releases for a newer version (latest.json, signed).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![read_image, allow_parent_folder, is_portable])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
