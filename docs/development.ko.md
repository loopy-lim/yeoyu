[문서](README.ko.md) / 개발 · [English](development.md)

# 소스에서 여유 실행하기

이 가이드에서는 NSH 0.9.0(`NshView`), GeckoView, Rust `yeoyu-core` JNI 라이브러리가 통합된 `arm64-v8a` APK를 빌드하고 기기나 에뮬레이터에 설치합니다. 앱만 써 보려면 빌드할 필요 없이 [테스트 APK](https://github.com/loopy-lim/yeoyu/releases)를 받으세요.

[변경 사항 검사하기](#변경-사항-검사하기) · [빌드 종류와 서명](#빌드-종류와-서명) · [데이터 이전](#개발용-앱의-데이터-옮기기)

## 1. 도구 준비하기

| 용도 | 필요한 도구 |
| --- | --- |
| NSH CLI 및 TSX 번들 | NSH 0.9.0 (`nsh`), Bun 1.4.3, Node.js 26.11.1 |
| 브라우저 코어 및 `nshm` | rustup, Rust 1.100.1 (`rust-toolchain.toml`, `aarch64-linux-android`·`rustfmt`·`clippy` 포함) |
| Android 빌드 | JDK 17 이상, Android SDK 37.1, Build Tools 37.0.0, NDK 27.1.12297006 |
| 설치와 검사 | `adb`, Python 3 |

`JAVA_HOME`과 `ANDROID_HOME`이 각각 JDK와 Android SDK를 가리키도록 설정하세요. 아래 명령은 저장소 최상위 폴더에서 실행합니다.

```sh
NSH_VERSION=v0.9.0 curl -fsSL https://github.com/longbridge/nsh/releases/download/v0.9.0/install.sh | sh
./scripts/bootstrap.sh
```

[초기 설정 스크립트](../scripts/bootstrap.sh)는 JS 의존성을 설치하고 SHA-256이 검증된 NSH 0.9.0 Android embed AAR을 `.deps/nsh-embed-android/`에 내려받은 뒤 `nsh check`를 실행합니다. `.cargo/config.toml`이 64비트 Android용 16 KB ELF 페이지 정렬(`-Wl,-z,max-page-size=16384`)을 자동으로 적용합니다.

## 2. APK 빌드하기

```sh
./scripts/build-android.sh Debug
```

`scripts/build-rust-android.sh`로 `libyeoyu_core.so`를 크로스 컴파일(16 KB ELF 정렬 검증 포함)하고, `nsh build`로 QuickJS 바이트코드 번들을 `android/app/src/main/assets/nsh/`에 생성한 뒤 `dist/yeoyu-debug.apk`를 만듭니다.

`nsh-dev.aar`와 핫 리로드로 TSX를 개발할 때는 `nsh dev App.tsx` 실행 후 `adb reverse tcp:8790 tcp:8790`으로 포트를 연결하세요.

## 3. 기기에서 열기

USB 디버깅을 허용하고 `adb devices`를 실행하세요. 목록에서 상태가 `device`인 대상의 일련번호로 아래 `DEVICE_ID`를 바꿉니다.

```sh
adb -s DEVICE_ID install -r dist/yeoyu-debug.apk
adb -s DEVICE_ID shell am start -n ll3.kr.yeoyu/com.workspacebrowser.MainActivity
```

> [!IMPORTANT]
> 서명이 달라 설치가 거부돼도 기존 앱을 지우거나 `pm clear`를 실행하지 마세요. 탭과 설정도 삭제됩니다. 기존 앱을 유지한 채 시험하려면 아래 `Acceptance` 빌드를 쓰세요.

## 변경 사항 검사하기

```sh
./scripts/check.sh
```

[검사 스크립트](../scripts/check.sh)는 `native/`와 `ext/yeoyu-native/`의 `cargo fmt`/`test`/`clippy`, `nsh check`, 헤드리스 E2E 테스트(`nsh test nsh-tests/app.test.tsx`), `nsh build --release`, Bun 테스트, Python 검사, WCAG 색상 대비 게이트를 모두 실행합니다.

Android 코드나 네이티브 동작을 바꿨다면 단위 테스트도 실행합니다.

```sh
android/gradlew -p android :app:testDebugUnitTest \
  --no-daemon -PreactNativeArchitectures=arm64-v8a
```

## 빌드 종류와 서명

`./scripts/build-android.sh` 뒤에 아래 이름 하나를 붙입니다. APK는 `dist/`에 생깁니다.

| 이름 | 기본 앱 ID | 용도 |
| --- | --- | --- |
| `Debug` | `ll3.kr.yeoyu` | `nsh-dev.aar` 기반 개발용 빌드 |
| `LocalRelease` | `ll3.kr.yeoyu` | `nsh.aar` 기반 최적화 빌드를 로컬 디버그 키로 시험 |
| `Acceptance` | `ll3.kr.yeoyu.acceptance` | 기존 앱과 데이터를 분리해 시험 |
| `Release` | `ll3.kr.yeoyu` | 별도 배포 키와 더 높은 버전 코드로 서명 |

앞의 세 빌드는 로컬 Android 디버그 키를 씁니다. `Acceptance`에 `YEORYU_ACCEPTANCE_PROFILE`을 지정하면 앱 ID 끝에 `.<프로필>`이 붙습니다.

`Release`에는 다음 환경 변수가 필요합니다.

- 키 저장소: `YEORYU_STORE_FILE`, `YEORYU_STORE_PASSWORD`
- 서명 키: `YEORYU_KEY_ALIAS`, `YEORYU_KEY_PASSWORD`
- 버전: `YEORYU_VERSION_CODE`, `YEORYU_PREVIOUS_VERSION_CODE`, `YEORYU_VERSION_NAME`

[서명 검사](../scripts/validate-release.ts)는 누락된 값, 증가하지 않은 버전 코드, 디버그 인증서를 거부합니다. 키 파일과 값은 커밋하지 마세요.

## 개발용 앱의 데이터 옮기기

일반적으로는 [작업 보관 파일](data.ko.md)을 쓰세요. 앱 ID 변경을 시험할 때만 두 `Debug` 앱 사이에서 `run-as`로 `files`, `shared_prefs`, `databases`를 복사할 수 있습니다. `Acceptance`와 `Release`에서는 사용할 수 없습니다.

```sh
python3 scripts/migrate-app-data.py dump -s DEVICE_ID --from OLD_PKG -o ../old.tar
python3 scripts/migrate-app-data.py restore -s DEVICE_ID --to NEW_PKG -i ../old.tar
```

**다음:** [탭 하나가 열리는 과정](architecture.ko.md)
