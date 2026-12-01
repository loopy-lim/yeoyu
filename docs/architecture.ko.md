[English](architecture.md)

# 아키텍처

## 설계 목표

여유는 저장 가능한 브라우저 모델을 웹 엔진과 UI framework에서 분리합니다. Android 없이도 workspace 규칙을 검사할 수 있고, 직렬화하거나 Rust로 옮길 수 없는 engine object는 Android가 맡습니다.

## Runtime 경계

| Layer | 소유하는 것 | 소유하지 않는 것 |
| --- | --- | --- |
| React Native (`src/`) | 브라우저 chrome, overlay, 사용자 의도, controller 조정, 보이는 split layout | 영속 domain 규칙, 실제 Gecko engine object |
| Browser controller | typed storage/native port, command 순서, 저장 retry, reconciliation | UI rendering, Rust state-transition 규칙 |
| Rust (`native/`) | workspace·tab·bookmark·folder·keymap ID, validation, revision, import 준비 | Android view, `GeckoSession`, network·disk API |
| Generated JSI (`generated/`, `modules/unikit-jsi/`) | TypeScript와 Rust 사이의 typed transport | 제품 policy |
| Android (`android/`) | `GeckoSession` registry, browser surface, system intent, permission, file, download, media 연동 | 영속 workspace 의미 |

## 프런트엔드 디렉터리

`src/App.tsx`와 `src/app/`은 도메인과 Android 플랫폼을 연결합니다. 탭, Space, 탐색, 동기화 등 제품 기능은 `src/domains/<도메인>/`에 두고, 여러 도메인이 쓰는 UI와 플랫폼 코드는 `src/shared/`에 둡니다.

| 디렉터리 | 책임 |
| --- | --- |
| `component/` | 해당 도메인의 화면과 상호작용 |
| `hooks/` | React 상태와 효과의 수명 |
| `lib/` | 도메인 정책, 저장소, 어댑터 |
| `constants/` | UI나 정책에서 함께 쓰는 고정값 |
| `query/` | 현재 상태를 화면이나 명령이 읽을 형태로 변환하는 순수 함수 |

도메인에 코드가 없는 디렉터리는 만들지 않습니다. 읽기 쿼리에 네트워크나 쓰기 로직을 넣지 않습니다. 직렬화 가능한 브라우저 도메인의 원본은 이전과 같이 Rust입니다.

## 상태 흐름

1. UI action을 typed browser command로 바꿉니다.
2. Controller는 domain 변경을 generated JSI로, engine command를 Android port로 전달합니다.
3. Rust가 상태 전이를 검증하고 revision이 있는 snapshot을 반환합니다.
4. Controller가 storage port를 통해 snapshot을 저장합니다.
5. Android가 안정적인 tab ID를 기준으로 보이는 pane과 실제 Gecko session을 맞춥니다.

저장은 순서를 지키며 retry합니다. 손상된 snapshot은 거부·격리하고, 준비된 import가 저장되기 전에는 durable state로 공개하지 않습니다. 실제 engine state와 직렬화 가능한 domain state는 연결되어 있지만 같은 객체로 취급하지 않습니다.

## 브라우저 session과 view

각 tab은 Rust가 소유하는 안정적인 ID를 갖습니다. Android는 이 ID를 실제 `GeckoSession`에 연결합니다. 새 tab을 만들지 않고 session을 main pane, split pane, 작은 media surface 사이에서 옮길 수 있습니다. View를 분리했다고 session이 자동으로 제거되지는 않습니다.

Split layout은 React의 화면 상태이며 저장되는 split group은 아닙니다. 보이는 tab, private tab, media 재생, recording, upload, dialog, permission 처리 등 안전하게 복원할 수 없는 상태는 release하지 않도록 보호합니다.

내장 확장 `reader-mode@yeoyu`과 `video-pip@yeoyu`의 content script이 session delegate보다 먼저 port를 연결하면 GeckoView는 그 연결을 큐잉했다가 delegate가 붙을 때 재생합니다. 그 사이에 확장이 재시작하면 port의 native dispatcher는 이미 파괴되어 있고, 재생은 `EventDispatcher.shutdownNative` NPE로 프로세스를 죽입니다. 그래서 private browsing 허용은 프로필당 한 번만 요청하고, session의 첫 문서는 두 확장이 settle한 뒤에 적재합니다. settle에는 실패도 포함되고, 4초가 지나면 더 기다리지 않습니다.

Android 별도 창은 하나의 React host를 공유하면서 안정적인 window/tab 소유권을 유지합니다. 각 Activity는 자신의 surface와 lifecycle을 유지하고, host는 활성 owner를 따르며 resumed root가 없어질 때만 pause합니다. 권한 요청과 file-picker 결과는 소유한 창으로 전달하고 닫혔거나 오래된 owner의 응답은 거부합니다. 입력 viewport도 Activity별로 측정하므로 화면 키보드는 해당 창의 overlay에만 영향을 줍니다.

## Privacy 경계

비공개 tab은 Gecko private session과 별도 in-memory collection을 사용하며 일반 snapshot과 history에서 제외됩니다. 비공개 permission은 일회성이고, private page에서는 persistent site setting을 저장할 수 없습니다. 다만 download 저장이나 bookmark 같은 명시적 action은 durable data를 만들 수 있으므로 UI에서 이를 설명해야 합니다.

Work archive는 private tab, cookie, credential, permission grant, history, 불투명한 Gecko state, device-local ID를 제외합니다. Import는 크기를 제한하고, 검증·preview한 뒤 새 ID로 append합니다.

## Generated code

Unikit은 commit으로 고정되며 Git에서 제외된 `.deps/unikit-bridge`에 bootstrap됩니다. `unikit.json`이 generated contract의 source configuration입니다. `generated/`와 generated bridge output은 직접 수정하지 않습니다.

```sh
bun run codegen
bun run codegen --check
```

## UI quality gate

React Native chrome은 Uniwind로 `global.css`의 Tailwind class를 컴파일합니다. 공통 component variant는 `src/shared/ui/lib/variants.ts`의 CVA를 사용하고, `cn`은 조건부 class를 합치고 충돌하는 utility를 정리합니다. `ThemeScope`는 semantic theme role을 각 React root 또는 중첩 Space의 scoped variable로 바꾸어 창별 색상을 독립적으로 유지합니다.

Theme role, contrast, motion은 `src/shared/ui/constants/theme.ts`, `src/shared/ui/lib/themeGates.ts`, `src/shared/ui/lib/motion.ts`에 있습니다. Runtime style은 animation, 측정한 geometry, 키보드 bounds, native view adapter처럼 실행 중 결정되는 값에 사용합니다. `scripts/contrast-check.ts`, TypeScript test, 컴파일된 style의 layout 검사, geometry check가 기계적으로 확인 가능한 범위를 강제합니다. 기기 screenshot은 특정 build를 보여줄 수 있지만 현재 source check를 대신하지 않습니다.

## Test seam

- Rust domain test: validation, identity, migration, archive, state-transition 규칙.
- Bun test: controller, browser policy, UI model, hook, generated contract.
- Python check: layout과 acceptance helper.
- Android JUnit: native session, storage, permission, media, activity, 내장 확장 시작 순서 policy.
- 실기기 acceptance: unit test와 APK assembly만으로 engine/provider/device 동작을 증명할 수 없으므로 별도 gate입니다.
