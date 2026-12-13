use std::panic::{AssertUnwindSafe, catch_unwind};

use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::jstring;
use serde_json::json;

use crate::{CoreError, browser_package};

fn encode_error(err: &CoreError) -> String {
    json!({
        "err": {
            "code": err.code,
            "message": err.message,
        }
    })
    .to_string()
}

fn invoke_envelope(command: &str, payload: &str) -> String {
    let result = catch_unwind(AssertUnwindSafe(|| {
        browser_package().invoke_str(command, payload)
    }));
    match result {
        Ok(Ok(value_json)) => format!(r#"{{"ok":{value_json}}}"#),
        Ok(Err(err)) => encode_error(&err),
        Err(_) => encode_error(&CoreError::custom(
            "browser.internal_panic",
            "yeoyu-core panicked while handling command",
        )),
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_dev_browser_YeoyuCoreBridge_nativeInvoke<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    command: JString<'local>,
    payload_json: JString<'local>,
) -> jstring {
    let command: String = match env.get_string(&command) {
        Ok(value) => value.into(),
        Err(err) => {
            let _ = env.exception_clear();
            let encoded = encode_error(&CoreError::custom(
                "browser.jni_error",
                format!("failed to read command string: {err}"),
            ));
            return env
                .new_string(encoded)
                .map(|s| s.into_raw())
                .unwrap_or(std::ptr::null_mut());
        }
    };
    let payload: String = match env.get_string(&payload_json) {
        Ok(value) => value.into(),
        Err(err) => {
            let _ = env.exception_clear();
            let encoded = encode_error(&CoreError::custom(
                "browser.jni_error",
                format!("failed to read payload string: {err}"),
            ));
            return env
                .new_string(encoded)
                .map(|s| s.into_raw())
                .unwrap_or(std::ptr::null_mut());
        }
    };
    let response = invoke_envelope(&command, &payload);
    env.new_string(response)
        .map(|s| s.into_raw())
        .unwrap_or(std::ptr::null_mut())
}
