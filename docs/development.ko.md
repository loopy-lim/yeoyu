[문서](README.ko.md) / 개발 · [English](development.md)

# 소스에서 여유 실행하기

이 가이드에서는 `arm64-v8a` 기기에 개발용 APK를 설치하고 Metro에 연결합니다. 앱만 써 보려면 빌드할 필요 없이 [테스트 APK](https://github.com/loopy-lim/yeoyu/releases)를 받으세요.

[변경 사항 검사하기](#변경-사항-검사하기) · [빌드 종류와 서명](#빌드-종류와-서명) · [데이터 이전](#개발용-앱의-데이터-옮기기)

## 1. 도구 준비하기

| 용도 | 필요한 도구 |
| --- | --- |
| 앱과 개발 서버 | Git, Node.js 26.11.1, Bun 1.4.3 |
| 브라우저 상태와 바인딩 | rustup, Rust 1.99.0, `cargo-ndk` 4.1.2 |
| Android 빌드 | JDK 17 이상, Android SDK 37.1, Build Tools 37.0.0, NDK 27.1.12297006 |
| 설치와 검사 | `adb`, Python 3 |

`JAVA_HOME`과 `ANDROID_HOME`이 각각 JDK와 Android SDK를 가리키도록 설정하세요. [빌드 스크립트](../scripts/build-android.sh)의 기본 경로는 macOS 기준입니다. 아래 명령은 저장소 최상위 폴더에서 실행합니다.

```sh
rustup component add rustfmt clippy
rustup target add aarch64-linux-android
cargo install cargo-ndk --version 4.1.2 --locked
./scripts/bootstrap.sh
```

[초기 설정 스크립트](../scripts/bootstrap.sh)는 `.deps/unikit-bridge`에 지정한 커밋을 받고 의존성을 설치한 뒤 바인딩을 생성하고 검사합니다. 폴더가 이미 다른 커밋을 가리키면 덮어쓰지 않고 중단합니다. 이때는 `git -C .deps/unikit-bridge status -sb`로 작업 중인 변경부터 확인하세요.

## 2. APK 빌드하고 Metro 시작하기

```sh
./scripts/build-android.sh Debug
bun start
```

빌드가 끝나면 `dist/yeoyu-debug.apk`가 생깁니다. Metro는 실행해 둔 채로 다른 터미널을 엽니다.

## 3. 기기에서 열기

USB 디버깅을 허용하고 `adb devices`를 실행하세요. 목록에서 상태가 `device`인 대상의 일련번호로 아래 `DEVICE_ID`를 바꿉니다.

```sh
adb -s DEVICE_ID reverse tcp:8081 tcp:8081
adb -s DEVICE_ID install -r dist/yeoyu-debug.apk
adb -s DEVICE_ID shell am start -n ll3.kr.yeoyu/com.workspacebrowser.MainActivity
```

여유에서 새 탭을 열고 주소를 입력해 보세요. 앱이 개발 서버에 연결되지 않으면 Metro가 실행 중인지, 같은 기기에 8081 포트를 연결했는지 확인합니다.

> [!IMPORTANT]
> 서명이 달라 설치가 거부돼도 기존 앱을 지우거나 `pm clear`를 실행하지 마세요. 탭과 설정도 삭제됩니다. 기존 앱을 유지한 채 시험하려면 아래 `Acceptance` 빌드를 쓰세요.

## 변경 사항 검사하기

```sh
./scripts/check.sh
```

[검사 스크립트](../scripts/check.sh)는 Rust 포맷과 테스트, Clippy, Bun 테스트, Python 화면 배치와 테스트 도구 검사, 색상 대비, CSS 컴파일, TypeScript 타입, 생성 코드 일치 여부를 확인합니다.

Android 코드나 네이티브 동작을 바꿨다면 단위 테스트도 실행합니다.

```sh
android/gradlew -p android :app:testDebugUnitTest \
  --no-daemon -PreactNativeArchitectures=arm64-v8a
```

이 명령은 앱을 설치하지 않습니다. [기여할 때](../CONTRIBUTING.md)는 변경한 동작의 테스트를 추가하고 기기와 실제 계정에서 확인한 범위를 따로 적으세요.

## 빌드 종류와 서명

`./scripts/build-android.sh` 뒤에 아래 이름 하나를 붙입니다. APK는 `dist/`에 생깁니다.

| 이름 | 기본 앱 ID | 용도 |
| --- | --- | --- |
| `Debug` | `ll3.kr.yeoyu` | Metro에 연결해 개발 |
| `LocalRelease` | `ll3.kr.yeoyu` | 최적화한 앱을 로컬 디버그 키로 시험 |
| `Acceptance` | `ll3.kr.yeoyu.acceptance` | 기존 앱과 데이터를 분리해 시험 |
| `Release` | `ll3.kr.yeoyu` | 별도 배포 키와 더 높은 버전 코드로 서명 |

앞의 세 빌드는 로컬 Android 디버그 키를 씁니다. `Acceptance`에 `YEORYU_ACCEPTANCE_PROFILE`을 지정하면 앱 ID 끝에 `.<프로필>`이 붙습니다.

`Release`에는 다음 환경 변수가 필요합니다.

- 키 저장소: `YEORYU_STORE_FILE`, `YEORYU_STORE_PASSWORD`
- 서명 키: `YEORYU_KEY_ALIAS`, `YEORYU_KEY_PASSWORD`
- 버전: `YEORYU_VERSION_CODE`, `YEORYU_PREVIOUS_VERSION_CODE`, `YEORYU_VERSION_NAME`

[서명 검사](../scripts/validate-release.ts)는 누락된 값, 증가하지 않은 버전 코드, 디버그 인증서를 거부합니다. 키 파일과 값은 커밋하지 마세요. 공개 배포 전에는 인증서, 버전, 해시, 설치와 데이터 이전, 배포 경로를 별도로 확인합니다.

## 개발용 앱의 데이터 옮기기

일반적으로는 [작업 보관 파일](data.ko.md)을 쓰세요. 앱 ID 변경을 시험할 때만 두 `Debug` 앱 사이에서 `run-as`로 `files`, `shared_prefs`, `databases`를 복사할 수 있습니다. `Acceptance`와 `Release`에서는 사용할 수 없습니다.

대상 앱을 한 번 실행하고 대상 데이터도 먼저 백업하세요. `OLD_PKG`와 `NEW_PKG`를 각각 원본과 대상 앱 ID로 바꿉니다. 복원하면 기존 파일을 덮어쓸 수 있습니다. `old.tar`는 민감한 데이터이므로 저장소 밖에 보관하세요.

```sh
python3 scripts/migrate-app-data.py dump -s DEVICE_ID --from OLD_PKG -o ../old.tar
python3 scripts/migrate-app-data.py restore -s DEVICE_ID --to NEW_PKG -i ../old.tar
```

**다음:** [탭 하나가 열리는 과정](architecture.ko.md)
