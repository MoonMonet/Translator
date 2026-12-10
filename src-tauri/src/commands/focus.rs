use std::sync::Mutex;

static PREVIOUS: Mutex<Option<u64>> = Mutex::new(None);

pub fn remember_foreground() {
    let Ok(mut guard) = PREVIOUS.lock() else {
        return;
    };
    match platform::foreground_window_any() {
        None => *guard = None,
        Some(_) => {
            if let Some(handle) = platform::foreground_window() {
                *guard = Some(handle);
            }
        }
    }
}

pub fn restore_foreground() -> bool {
    let handle = PREVIOUS.lock().ok().and_then(|g| *g);
    match handle {
        Some(h) => platform::activate(h),
        None => false,
    }
}

#[cfg(target_os = "linux")]
pub fn any_x11_window_focused() -> bool {
    platform::foreground_window_any().is_some()
}

pub fn previous_is_foreground() -> bool {
    let handle = PREVIOUS.lock().ok().and_then(|g| *g);
    match (handle, platform::foreground_window_any()) {
        (Some(a), Some(b)) => a == b,
        _ => false,
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use windows::Win32::Foundation::{BOOL, HWND};
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindow,
        SetForegroundWindow, ShowWindow, SW_RESTORE,
    };

    fn to_hwnd(h: u64) -> HWND {
        HWND(h as usize as *mut core::ffi::c_void)
    }

    pub fn foreground_window() -> Option<u64> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_invalid() {
                return None;
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid as *mut u32));
            if pid == std::process::id() {
                return None;
            }
            Some(hwnd.0 as usize as u64)
        }
    }

    pub fn foreground_window_any() -> Option<u64> {
        unsafe {
            let hwnd = GetForegroundWindow();
            (!hwnd.is_invalid()).then(|| hwnd.0 as usize as u64)
        }
    }

    pub fn activate(h: u64) -> bool {
        unsafe {
            let hwnd = to_hwnd(h);
            if !IsWindow(hwnd).as_bool() {
                return false;
            }
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            if SetForegroundWindow(hwnd).as_bool() && GetForegroundWindow() == hwnd {
                return true;
            }

            let current = GetCurrentThreadId();
            let fg_thread = GetWindowThreadProcessId(GetForegroundWindow(), None);
            let target_thread = GetWindowThreadProcessId(hwnd, None);
            let _ = AttachThreadInput(current, fg_thread, BOOL(1));
            let _ = AttachThreadInput(current, target_thread, BOOL(1));
            let _ = BringWindowToTop(hwnd);
            let ok = SetForegroundWindow(hwnd).as_bool();
            let _ = AttachThreadInput(current, target_thread, BOOL(0));
            let _ = AttachThreadInput(current, fg_thread, BOOL(0));
            ok
        }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use std::ffi::CString;
    use std::os::raw::{c_int, c_long, c_uchar, c_ulong};
    use std::ptr;
    use x11::xlib::*;

    unsafe fn atom(display: *mut Display, name: &str) -> Atom {
        let c = CString::new(name).unwrap_or_default();
        XInternAtom(display, c.as_ptr(), False)
    }

    unsafe fn read_u32_prop(
        display: *mut Display,
        window: Window,
        name: &str,
        kind: Atom,
    ) -> Option<u64> {
        let property = atom(display, name);
        let mut actual_type: Atom = 0;
        let mut actual_format: c_int = 0;
        let mut nitems: c_ulong = 0;
        let mut bytes_after: c_ulong = 0;
        let mut data: *mut c_uchar = ptr::null_mut();
        let status = XGetWindowProperty(
            display,
            window,
            property,
            0,
            1,
            False,
            kind,
            &mut actual_type,
            &mut actual_format,
            &mut nitems,
            &mut bytes_after,
            &mut data,
        );
        if status != Success as c_int || data.is_null() {
            return None;
        }
        let value = if nitems > 0 && actual_format == 32 {
            Some(*(data as *const c_ulong) as u64)
        } else {
            None
        };
        XFree(data as *mut _);
        value
    }

    unsafe fn active_window(display: *mut Display) -> Option<u64> {
        let root = XDefaultRootWindow(display);
        read_u32_prop(display, root, "_NET_ACTIVE_WINDOW", XA_WINDOW).filter(|w| *w != 0)
    }

    pub fn foreground_window() -> Option<u64> {
        unsafe {
            let display = XOpenDisplay(ptr::null());
            if display.is_null() {
                return None;
            }
            let win = active_window(display);
            let own = win
                .and_then(|w| read_u32_prop(display, w as Window, "_NET_WM_PID", XA_CARDINAL))
                .map(|pid| pid == std::process::id() as u64)
                .unwrap_or(false);
            XCloseDisplay(display);
            if own {
                None
            } else {
                win
            }
        }
    }

    pub fn foreground_window_any() -> Option<u64> {
        unsafe {
            let display = XOpenDisplay(ptr::null());
            if display.is_null() {
                return None;
            }
            let win = active_window(display);
            XCloseDisplay(display);
            win
        }
    }

    pub fn activate(h: u64) -> bool {
        unsafe {
            let display = XOpenDisplay(ptr::null());
            if display.is_null() {
                return false;
            }
            let root = XDefaultRootWindow(display);
            let window = h as Window;

            let mut event: XEvent = std::mem::zeroed();
            event.client_message.type_ = ClientMessage;
            event.client_message.serial = 0;
            event.client_message.send_event = True;
            event.client_message.display = display;
            event.client_message.window = window;
            event.client_message.message_type = atom(display, "_NET_ACTIVE_WINDOW");
            event.client_message.format = 32;
            event.client_message.data.set_long(0, 2);
            event.client_message.data.set_long(1, CurrentTime as c_long);
            event.client_message.data.set_long(2, 0);
            let sent = XSendEvent(
                display,
                root,
                False,
                SubstructureRedirectMask | SubstructureNotifyMask,
                &mut event,
            );
            XRaiseWindow(display, window);
            XFlush(display);
            XCloseDisplay(display);
            sent != 0
        }
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
mod platform {
    pub fn foreground_window() -> Option<u64> {
        None
    }
    pub fn foreground_window_any() -> Option<u64> {
        None
    }
    pub fn activate(_h: u64) -> bool {
        false
    }
}
