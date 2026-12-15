[문서](README.ko.md) / 아키텍처 · [English](architecture.md)

# 탭 하나가 열리는 과정

Android는 **탭 정보**, **실행 중인 페이지**, **화면 배치**를 따로 관리합니다. 분할을 해제해도 페이지를 닫지 않는 이유입니다.

| 담당 | 상태 |
| --- | --- |
| [Rust 도메인](../native/src/domain.rs) | 탭 ID, Space, 주소, 고정 여부, 저장된 그룹 |
| [Android 세션 관리](../android/app/src/main/java/dev/browser/GeckoSessionRegistry.kt) | 탭 ID에 연결된 `GeckoSession` |
| [NSH 화면](../src/nsh/YeoyuApp.tsx) | 현재 분할, 초점, 미리보기, 대화상자 |

## 새 탭을 누르면

1. [App.tsx](../App.tsx)가 호스트 매개변수에 따라 기본 화면 또는 [보조 창](../src/nsh/components/YeoyuWindow.tsx)을 엽니다. 각 Activity에는 `NshView`가 있습니다.
2. 화면에서 [BrowserController](../src/app/lib/BrowserController.ts)의 `createTab`을 호출합니다. Space를 지정하지 않으면 현재 Space를 사용합니다. 비공개 여부는 명시적으로 전달해야 합니다.
3. 컨트롤러가 변경을 직렬화합니다. [명령 어댑터](../src/shared/core/commands.ts)가 `tabCreate`를 Rust의 [`tab_create`](../native/src/lib.rs)로 전달합니다. Rust는 변경을 검증한 뒤 새 스냅샷을 반환합니다.
4. 컨트롤러가 저장과 세션 갱신을 조율합니다. [호스트 브리지](../android/app/src/main/java/dev/browser/NshHostBridge.kt)가 Android 요청을 처리하고 [BrowserSurface](../src/shared/platform/component/NshBrowserSurface.tsx)가 탭 ID로 페이지를 표시합니다.

## 분할과 미리보기

비공개 링크의 원본 탭 ID로 탐색 모드를 결정합니다. [분할 정책](../src/nsh/panes.ts)은 비공개 여부가 섞인 탭, 패널, 중복된 ID를 제외합니다. 미리보기를 닫으면 원본 탭으로 돌아갑니다.

현재 분할은 NSH 신호에 있습니다. 그룹으로 저장하면 Rust가 일반 탭 2~4개의 주소와 제목, 방향, 구분선 비율을 Space에 속한 `SplitGroup`으로 저장합니다. [복원 코드](../src/domains/workspaces/lib/savedSplit.ts)는 칸마다 새 탭을 만들고 새 ID에 배치를 적용합니다. 과거 세션을 다시 사용하는 것은 아닙니다.

## 저장과 복구

일반 스냅샷이 손상되면 격리하고 이전 정상본을 확인합니다. 비공개 탭은 저장 스냅샷과 방문 기록에 포함하지 않습니다. [작업 보관 파일](../native/src/archive.rs)을 가져올 때는 크기와 내용을 확인하고 새 ID를 할당합니다. [데이터 범위](data.ko.md)를 참고하세요.

## 변경과 검증

- 화면과 상태 연결은 `src/nsh/components/`와 `src/nsh/hooks/`, 정책은 `src/domains/`, 공통 계약은 `src/shared/`에 있습니다. `@/`는 `src/`를 가리킵니다.
- [ThemeScope](../src/nsh/ui/theme.tsx)가 창별 색과 크기를 적용합니다. 기본 토큰은 [nsh-theme.json](../nsh-theme.json)에 있습니다.
- `nsh check`로 타입과 네이티브 모듈을 확인하고 `nsh test nsh-tests/app.test.tsx`로 화면 동작을 확인합니다. 전체 검사는 `sh scripts/check.sh`입니다. 헤드리스 테스트는 실제 GeckoView, Android 창 전환, 기존 설치본의 업데이트를 검증하지 않습니다.

[개발 환경 설정](development.ko.md) · [스와이프 규칙](swipe-gestures-policy.ko.md)
