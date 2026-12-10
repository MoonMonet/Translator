#[tauri::command]
pub async fn switch_keyboard_layout(target: String) -> Result<(), String> {
    let target = target.to_lowercase();
    tauri::async_runtime::spawn_blocking(move || platform::switch(&target))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "linux")]
mod platform {
    use std::process::Command;

    const DEST: &str = "org.kde.keyboard";
    const PATH: &str = "/Layouts";
    const IFACE: &str = "org.kde.KeyboardLayouts";

    fn candidates(target: &str) -> &'static [&'static str] {
        match target {
            "ru" => &["ru"],
            _ => &["us", "gb", "en", "au", "ca", "ie", "nz"],
        }
    }

    fn gdbus(method: &str, args: &[&str]) -> Result<String, String> {
        let output = Command::new("gdbus")
            .args([
                "call",
                "--session",
                "--dest",
                DEST,
                "--object-path",
                PATH,
                "--method",
            ])
            .arg(format!("{IFACE}.{method}"))
            .args(args)
            .output()
            .map_err(|e| format!("gdbus is not available: {e}"))?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    }

    fn parse_layouts(out: &str) -> Vec<String> {
        let mut names = Vec::new();
        let mut rest = out;
        while let Some(i) = rest.find("('") {
            rest = &rest[i + 2..];
            if let Some(end) = rest.find('\'') {
                names.push(rest[..end].to_lowercase());
                rest = &rest[end..];
            } else {
                break;
            }
        }
        names
    }

    fn parse_uint(out: &str) -> Option<u32> {
        let out = out.rsplit("uint32").next().unwrap_or(out);
        out.split(|c: char| !c.is_ascii_digit())
            .find(|s| !s.is_empty())
            .and_then(|s| s.parse().ok())
    }

    pub fn switch(target: &str) -> Result<(), String> {
        let list = gdbus("getLayoutsList", &[])
            .map_err(|e| format!("System layout switching needs KDE Plasma ({e})"))?;
        let layouts = parse_layouts(&list);
        let wanted = candidates(target);
        let index = layouts
            .iter()
            .position(|name| {
                wanted
                    .iter()
                    .any(|w| name == w || name.starts_with(&format!("{w}(")))
            })
            .ok_or_else(|| format!("No '{target}' keyboard layout is configured in KDE"))?;

        if let Ok(current) = gdbus("getLayout", &[]) {
            if parse_uint(&current) == Some(index as u32) {
                return Ok(());
            }
        }
        gdbus("setLayout", &[&format!("uint32 {index}")])?;
        Ok(())
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyboardLayoutList, HKL};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, PostMessageW, WM_INPUTLANGCHANGEREQUEST,
    };

    fn primary_lang(target: &str) -> &'static [u16] {
        match target {
            "ru" => &[0x19],
            _ => &[0x09],
        }
    }

    pub fn switch(target: &str) -> Result<(), String> {
        unsafe {
            let count = GetKeyboardLayoutList(None);
            if count <= 0 {
                return Err("No keyboard layouts installed".into());
            }
            let mut list = vec![HKL::default(); count as usize];
            let n = GetKeyboardLayoutList(Some(&mut list));
            list.truncate(n.max(0) as usize);

            let wanted = primary_lang(target);
            let hkl = list
                .into_iter()
                .find(|h| {
                    let langid = (h.0 as usize & 0xFFFF) as u16;
                    wanted.contains(&(langid & 0x3FF))
                })
                .ok_or_else(|| format!("No '{target}' keyboard layout is installed"))?;

            let hwnd = GetForegroundWindow();
            PostMessageW(
                hwnd,
                WM_INPUTLANGCHANGEREQUEST,
                WPARAM(0),
                LPARAM(hkl.0 as isize),
            )
            .map_err(|e| e.to_string())
        }
    }
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
mod platform {
    pub fn switch(_target: &str) -> Result<(), String> {
        Err("System layout switching is not supported on this OS".into())
    }
}
