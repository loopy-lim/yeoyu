use keyring::{Entry, Error};
use nsh_core::prelude::*;
use std::path::PathBuf;
use std::process::Command;
use yeoyu_core::{BrowserSnapshotInput, browser_snapshot, domain::Snapshot};

/// Desktop Firefox profiles and the operating system's Sync credential store.
#[module]
pub struct YeoyuDesktop;

fn credentials(slot: &str) -> Result<Entry, String> {
    let id = uuid::Uuid::parse_str(slot).map_err(|_| "Invalid Sync storage identity")?;
    Entry::new("ll3.kr.yeoyu", &format!("firefox-sync-{id}"))
        .map_err(|_| "Credential store unavailable".into())
}

#[module]
impl YeoyuDesktop {
    /// Returns an empty string only when the credential does not exist.
    pub async fn read_sync(slot: String) -> Result<String, String> {
        blocking::unblock(move || match credentials(&slot)?.get_password() {
            Ok(value) => Ok(value),
            Err(Error::NoEntry) => Ok(String::new()),
            Err(_) => Err("Cannot unlock Firefox Sync credentials".into()),
        })
        .await
    }

    /// Stores the serialized credential or deletes it for an empty value.
    pub async fn write_sync(slot: String, json: String) -> Result<(), String> {
        blocking::unblock(move || {
            let entry = credentials(&slot)?;
            if json.is_empty() {
                return match entry.delete_credential() {
                    Ok(()) | Err(Error::NoEntry) => Ok(()),
                    Err(_) => Err("Cannot remove Firefox Sync credentials".into()),
                };
            }
            entry
                .set_password(&json)
                .map_err(|_| "Cannot save Firefox Sync credentials".into())
        })
        .await
    }

    /// Resolves the profile and destination from a live, non-private tab.
    pub async fn open_firefox(tab_id: String, action: String) -> Result<(), String> {
        let snapshot =
            browser_snapshot(BrowserSnapshotInput {}).map_err(|_| "Browser unavailable")?;
        let (profile, target) = destination(&snapshot, &tab_id, &action)?;
        blocking::unblock(move || launch(&profile, &target)).await
    }
}

fn destination(snapshot: &Snapshot, id: &str, action: &str) -> Result<(String, String), String> {
    let tab = snapshot
        .tabs
        .iter()
        .find(|t| t.id == id && !t.private && !t.panel && !t.suspended)
        .ok_or("Select a regular tab")?;
    let space = if tab.favorite {
        &snapshot.active_workspace_id
    } else {
        &tab.workspace_id
    };
    let context = snapshot
        .workspaces
        .iter()
        .find(|s| s.id == *space)
        .and_then(|s| uuid::Uuid::parse_str(&s.context_key).ok())
        .ok_or("Missing Space identity")?;
    let target = match action {
        "addons" => "about:addons".into(),
        "translations" => "about:preferences#translations".into(),
        "page" => {
            let url = url::Url::parse(&tab.url).map_err(|_| "Invalid address")?;
            if !matches!(url.scheme(), "http" | "https")
                || !url.username().is_empty()
                || url.password().is_some()
            {
                return Err("Only HTTP(S) pages without credentials can open in Firefox".into());
            }
            url.to_string()
        }
        _ => return Err("Unknown Firefox action".into()),
    };
    Ok((context.to_string(), target))
}

#[cfg(target_os = "linux")]
fn firefox() -> PathBuf {
    PathBuf::from("firefox")
}

#[cfg(target_os = "macos")]
fn firefox() -> PathBuf {
    PathBuf::from("/Applications/Firefox.app/Contents/MacOS/firefox")
}

#[cfg(target_os = "windows")]
fn firefox() -> PathBuf {
    ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .iter()
        .filter_map(std::env::var_os)
        .map(|p| PathBuf::from(p).join("Mozilla Firefox/firefox.exe"))
        .find(|p| p.is_file())
        .unwrap_or_default()
}

#[cfg(test)]
#[path = "desktop_tests.rs"]
mod tests;

fn launch(profile: &str, target: &str) -> Result<(), String> {
    let dir = dirs::data_local_dir()
        .ok_or("Missing application data directory")?
        .join("ll3.kr.yeoyu/firefox")
        .join(profile);
    let mut builder = std::fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .recursive(true)
        .create(&dir)
        .map_err(|_| "Cannot create Firefox profile")?;
    let child = Command::new(firefox())
        .arg("-profile")
        .arg(dir)
        .arg("-new-tab")
        .arg(target)
        .spawn()
        .map_err(|_| "Firefox is required. Install Firefox and try again.")?;
    check_startup(child)
}

fn check_startup(mut child: std::process::Child) -> Result<(), String> {
    use std::sync::mpsc::{RecvTimeoutError, channel};
    let (sender, receiver) = channel();
    std::thread::spawn(move || {
        let _ = sender.send(child.wait());
    });
    match receiver.recv_timeout(std::time::Duration::from_millis(500)) {
        Ok(Ok(status)) if status.success() => Ok(()),
        Err(RecvTimeoutError::Timeout) => Ok(()),
        _ => Err("Firefox failed to start. Check the installation and Space profile.".into()),
    }
}
