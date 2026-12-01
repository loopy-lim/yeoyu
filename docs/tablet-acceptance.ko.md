# Android 태블릿 릴리스 검증

배포용 `Release` APK를 만들기 전에 **배포할 커밋의 동일한 Acceptance APK**로 아래 항목을 실제 태블릿에서 모두 확인합니다. Android CI의 `android-verification` 산출물에서 `yeoyu-acceptance.apk`, `yeoyu-acceptance.sha256`, `yeoyu-acceptance.source`를 내려받으세요. JUnit, APK 빌드, 에뮬레이터 실행은 이 검증을 대체하지 않습니다.

## 설치와 재시작

실기기 시리얼을 명시합니다. CI APK는 `ll3.kr.yeoyu.acceptance`에만 설치되며, 일반 앱 `ll3.kr.yeoyu`는 건드리지 않습니다. 기존 Acceptance 데이터가 결과를 흐리면 해당 슬롯만 초기화하세요.

```sh
cd dist
sha256sum -c yeoyu-acceptance.sha256
adb devices -l
SERIAL=실기기_시리얼
PKG=ll3.kr.yeoyu.acceptance
adb -s "$SERIAL" shell getprop ro.kernel.qemu  # 1이면 에뮬레이터: 중단
adb -s "$SERIAL" shell getprop ro.product.model
adb -s "$SERIAL" shell getprop ro.build.version.release
adb -s "$SERIAL" install -r yeoyu-acceptance.apk
adb -s "$SERIAL" shell am start -n "$PKG/com.workspacebrowser.MainActivity"
```

| 검증 키 | 같은 APK에서 확인할 내용 |
| --- | --- |
| `spaceSwitchAndSplit` | 서로 다른 Space 두 곳에서 일반 페이지를 열고 Space를 바꿉니다. 두 번째 Space에서 서로 다른 페이지를 분할로 열고 방향과 비율을 바꾼 뒤 이름을 붙여 저장합니다. |
| `backgroundResume` | 홈으로 나갔다가 앱으로 돌아옵니다. 활성 Space, 분할의 두 페이지, 선택한 창과 비율이 유지되는지 확인합니다. |
| `processRestart` | 아래 순서로 다시 홈으로 나간 뒤 앱 프로세스를 종료합니다. 종료 전 PID가 있었고 이후 없음을 확인한 다음, 재실행하여 새 PID를 기록합니다. `am kill`로 종료되지 않을 때만 Acceptance 슬롯에 `am force-stop`을 쓰고 실제 방법을 기록합니다. 앱 데이터는 지우지 않습니다. |
| `normalTabsActiveSpaceAndSavedSplit` | 재실행 직후 마지막 활성 Space와 두 Space의 일반 탭을 확인합니다. 저장된 분할 그룹을 직접 다시 열어 두 URL, 방향과 비율을 확인합니다. 프로세스 종료 후 분할의 자동 재개나 페이지 입력 복원은 이 검증의 합격 조건이 아닙니다. |
| `privateTabsNotRestored` | 종료 전 서로 구별되는 비공개 페이지 두 개 중 하나는 닫고 하나는 열어 둡니다. 재실행 후 열린 탭과 최근 닫은 탭 양쪽에서 두 비공개 페이지가 모두 없어야 합니다. |
| `recentlyClosedTabs` | 종료 전 두 Space에서 일반 페이지를 하나씩 닫습니다. 재실행 후 방문 기록 → 최근 닫은 탭에서 Space별 항목을 확인합니다. 첫 번째가 아닌 행을 골라 원래 Space에 URL이 열리고 그 행만 목록에서 빠지는지 확인합니다. |
| `koreanHardwareIme` | 물리 키보드와 한글 IME로 빠른 열기에서 한글을 조합합니다. 조합 중 IME가 처리하는 키가 제안 선택이나 앱 닫기로 새지 않아야 합니다. 조합을 완료한 뒤 Enter로 원하는 제안이 한 번만 열려야 합니다. |
| `keyboardFocus` | 마우스·터치 없이 빠른 열기에서 방향키·Tab·Enter로 기존 탭을 선택합니다. Esc로 닫은 뒤 원래 페이지나 주소 컨트롤에서 계속 조작할 수 있어야 합니다. 기존 바인딩으로 Space를 바꾸고 빠른 열기에서 `분할 보기`를 실행해 키보드로 두 번째 탭을 고릅니다. `분할 닫기` 후 남은 창에서 키보드를 계속 사용할 수 있는지 확인합니다. |
| `talkBack` | TalkBack을 켜고 빠른 열기 결과의 이름과 선택 안내를 실제 음성으로 듣습니다. 선택이 화면에도 표시되고, 빠른 열기를 닫거나 항목을 고른 뒤 본문이나 브라우저 컨트롤까지 다시 탐색할 수 있는지 확인합니다. 최근 닫은 탭의 Space 제목과 행도 읽고 실행합니다. |

```sh
adb -s "$SERIAL" shell pidof "$PKG"
adb -s "$SERIAL" shell input keyevent KEYCODE_HOME
adb -s "$SERIAL" shell am kill "$PKG"
adb -s "$SERIAL" shell pidof "$PKG"  # 출력 없음 확인
adb -s "$SERIAL" shell am start -n "$PKG/com.workspacebrowser.MainActivity"
adb -s "$SERIAL" shell pidof "$PKG"
```

## 결과 기록과 배포

실패하거나 못 한 항목에는 `fail` 또는 `blocked`를 기록하고 배포하지 않습니다. 모든 항목을 직접 확인한 경우에만 `dist/tablet-acceptance.json`에 아래 형식으로 기록하세요. `source`와 `sha256`은 CI 산출물의 실제 값으로 넣습니다. 검증일, 모델, Android 버전, 키보드, IME, TalkBack 버전을 채우고 시리얼 번호는 기록하지 않습니다.

```json
{
  "source": "<git commit SHA>",
  "sha256": "<APK SHA-256>",
  "packageId": "ll3.kr.yeoyu.acceptance",
  "checkedAt": "YYYY-MM-DD",
  "device": { "physicalTablet": true, "model": "", "android": "", "keyboard": "", "ime": "", "talkBack": "" },
  "checks": {
    "spaceSwitchAndSplit": "blocked",
    "backgroundResume": "blocked",
    "processRestart": "blocked",
    "normalTabsActiveSpaceAndSavedSplit": "blocked",
    "privateTabsNotRestored": "blocked",
    "recentlyClosedTabs": "blocked",
    "koreanHardwareIme": "blocked",
    "keyboardFocus": "blocked",
    "talkBack": "blocked"
  }
}
```

저장소 루트에서 `YEORYU_ACCEPTANCE_APK=dist/yeoyu-acceptance.apk`와 `YEORYU_ACCEPTANCE_REPORT=dist/tablet-acceptance.json`을 설정해 [배포 빌드](development.ko.md#distribution-signing)를 실행하세요. 검증기는 현재 깨끗한 체크아웃과 APK에 기록된 커밋, APK 해시, 별도 패키지 ID, ARM64 지원, 체크리스트를 대조합니다. 기기에서 본 동작 자체는 검증자가 기록합니다.

릴리스에는 보고서를 첨부하고, 노트에 Acceptance APK 산출물 링크 및 SHA-256, 검증한 커밋, 기기 모델·Android 버전, 검증일과 프로세스 종료 방법을 남깁니다. Acceptance APK와 배포 APK는 패키지와 서명이 다르므로 배포 APK 설치·업데이트 검증도 별도로 합니다.
