//! Yeoyu's Rust domain core exposed to NSH TSX as an `nshm` module (`yeoyu-native`).

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
mod desktop;

use nsh_core::prelude::*;
use yeoyu_core::browser_package;

/// Exports `YeoyuCore` to NSH TSX (`import { YeoyuCore } from "yeoyu-native"`
/// or `nativeModule("yeoyu-native")`).
#[native_module("yeoyu-native")]
fn native(registry: &mut Registry) {
    registry.module::<YeoyuCore>();
    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    registry.module::<desktop::YeoyuDesktop>();
}

/// Yeoyu browser state & archive core.
#[module]
pub struct YeoyuCore;

#[module]
impl YeoyuCore {
    /// Invokes a Yeoyu domain command (`command` + JSON payload string) and returns
    /// its serialized JSON result string.
    pub fn invoke(command: String, payload_json: String) -> Result<String, String> {
        browser_package()
            .invoke_str(&command, &payload_json)
            .map_err(|err| serde_json::to_string(&err).unwrap_or_else(|_| err.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::YeoyuCore;

    #[test]
    fn invokes_browser_snapshot_through_nshm_module() {
        let json = YeoyuCore::invoke("browserSnapshot".to_owned(), "{}".to_owned()).unwrap();
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(value["version"], 1);
        assert!(value["workspaces"].is_array());
    }
}
