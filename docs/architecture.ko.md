[문서](README.ko.md) / 아키텍처 · [English](architecture.md)

# 탭 하나가 열리는 과정

사이드바에서 탭을 분할 화면으로 옮겨도 페이지가 새로 열리지 않는 이유는 무엇일까요? 여유는 **어떤 탭인가**, **어떤 페이지가 실행 중인가**, **어디에 표시할까**를 따로 관리합니다.

| 질문 | 담당 코드 | 관리하는 값 |
| --- | --- | --- |
| 어떤 탭인가? | [Rust 도메인](../native/src/domain.rs) | 탭 ID, Space, 주소, 고정 여부 |
| 어떤 페이지가 실행 중인가? | [Android 세션 관리](../android/app/src/main/java/dev/browser/GeckoSessionRegistry.kt) | 탭 ID에 연결된 `GeckoSession` |
| 어디에 표시할까? | [React Native 화면](../src/App.tsx) | 현재 분할, 초점, 화면에 보이는 영역 |

## 새 탭을 누르면

1. React Native가 사용자의 요청을 [BrowserController](../src/app/lib/BrowserController.ts)의 `createTab`에 전달합니다. Space를 지정하지 않으면 현재 Space를 사용합니다.
2. 컨트롤러는 변경 요청을 순서대로 처리합니다. `tabCreate`는 생성된 JSI 바인딩을 거쳐 Rust의 [`tab_create`](../native/src/lib.rs)를 호출합니다.
3. Rust는 변경을 검증하고 새 상태와 버전 번호를 담은 스냅샷을 반환합니다. Rust는 Android 뷰를 만들거나 디스크에 직접 쓰지 않습니다.
4. 컨트롤러는 스냅샷을 바탕으로 저장과 세션 갱신을 조율합니다. 저장 순서를 유지하고 실패한 쓰기는 재시도합니다. Android는 탭 ID를 기준으로 화면에 필요한 세션을 연결합니다.

같은 세션을 기본 화면, 분할 화면, 작은 영상 화면에 연결할 수 있습니다. 화면에서 뷰를 떼어 내는 것만으로 세션을 종료하지는 않습니다. 표시 중이거나 비공개인 탭, 재생·녹화·업로드 중인 탭, 권한 요청이나 대화상자가 열린 탭은 메모리가 부족해도 해제를 제한합니다.

## 분할 그룹을 다시 열면

현재 분할 배치는 React 상태입니다. 사용자가 **분할 화면을 그룹으로 저장**을 실행하면 Rust가 일반 탭 2~4개의 주소와 제목, 방향, 구분선 비율을 Space에 속한 `SplitGroup`으로 저장합니다.

[화면 코드](../src/App.tsx)의 `openSplitGroup`은 저장된 칸마다 `createTab`을 호출하고 새 ID에 배치를 적용합니다. 그래서 [처음 사용하기](learn.ko.md)에서 원래 탭을 닫아도 그룹을 열 수 있습니다. 기존 `GeckoSession`을 복원하는 과정과는 다릅니다.

## 어떤 상태를 저장할까?

- **일반 탭:** 손상된 스냅샷은 정상 상태로 불러오지 않고 격리합니다.
- **비공개 탭:** 별도 메모리 목록과 비공개 Gecko 세션을 사용합니다. 일반 스냅샷과 기록에서 제외하고 사이트 권한을 영구 저장하지 않습니다.
- **가져오기:** [보관 파일 코드](../native/src/archive.rs)가 크기와 내용을 검사하고 새 ID를 할당합니다. 컨트롤러는 준비한 상태를 저장한 뒤에만 가져오기를 확정합니다. [파일에 포함되는 데이터](data.ko.md)를 참고하세요.

## Android에서 주의할 점

**여러 창.** 각 Activity가 화면, 키보드 영역, 권한 요청과 파일 선택 결과를 관리합니다. 여러 창이 React 호스트를 공유하므로 마지막 활성 창이 멈출 때만 호스트를 일시 중지합니다. 닫힌 창의 결과를 다른 창으로 보내지 않습니다.

**내장 확장.** 세션의 첫 문서는 `reader-mode@yeoyu`와 `video-pip@yeoyu` 초기화가 끝날 때까지 최대 4초 기다립니다. 실패도 초기화 종료로 봅니다. 확장 재시작 전에 대기하던 포트를 나중에 연결하면 이미 해제된 디스패처를 호출해 `EventDispatcher.shutdownNative`에서 앱이 종료될 수 있기 때문입니다. 비공개 탐색 권한은 프로필당 한 번 요청합니다.

## 코드를 어디에 둘까?

`src/app/`은 기능을 조합합니다. 탭이나 동기화처럼 한 기능에 속한 코드는 `src/domains/<기능>/`, 여러 기능이 함께 쓰는 코드는 `src/shared/`에 둡니다.

| 폴더 | 역할 |
| --- | --- |
| `component/` | 화면과 사용자 입력 |
| `hooks/` | React 상태와 효과의 수명 |
| `lib/` | 정책, 저장소, 외부 시스템 연결 |
| `constants/` | UI와 정책에서 쓰는 고정값 |
| `query/` | 현재 상태를 읽어 표시할 값 계산. 네트워크 요청이나 쓰기는 제외 |

필요한 폴더만 만드세요. TypeScript와 Metro의 별칭은 `@/*` → `src/*`, `@modules/*` → `modules/*`, `@generated/*` → `generated/*`, `@styles/global.css` → `global.css`입니다. [tsconfig.json](../tsconfig.json)과 [metro.config.js](../metro.config.js)를 함께 수정하세요. Metro는 생성된 `.js` 경로를 TypeScript 원본에 연결합니다.

### 주소창에서 첫 제안을 자동으로 선택하지 않는 이유

빠른 열기에서 `page`를 입력하면 이미 열린 탭이 제안될 수 있습니다. 이때 `Enter`는 `page`를 검색하고, `↓`로 탭을 고른 뒤 `Enter`를 누르면 그 탭으로 이동합니다. 사이트 검색 키워드 뒤의 `Tab`은 입력을 이어 가고, `Esc`는 빠른 열기를 닫습니다.

그래서 [AddressBox](../src/domains/navigation/component/AddressBox.tsx)를 유지합니다. `@unikit-bridge/ui` 0.6.0의 `Command`는 선택이 없을 때 첫 항목을 활성화하고 `Esc`로 필터를 지웁니다. `Combobox`의 단일 선택은 항목을 확정하고 목록을 닫습니다. 두 경우 모두 주소창의 키 처리와 선택 상태를 다시 구현해야 합니다.

입력 포커스와 한글 조합 세션은 네이티브 `TextInput`이 맡습니다. 결과를 바꿀 때는 방향키로 고른 행이 화면에 보이고 보조 기술에 선택 상태와 이름이 전달되는지 확인하세요. [키보드 회귀 테스트](../tests/addressBox.test.ts)는 `bun test tests/addressBox.test.ts`로 실행합니다.

### 화면 스타일

Uniwind가 `global.css`의 Tailwind 스타일을 컴파일합니다. 공통 모양은 [CVA](../src/shared/ui/lib/variants.ts)로 정의하고 조건별 클래스는 `cn`으로 합칩니다. 창과 Space마다 `ThemeScope`를 적용해 다른 창의 색을 바꾸지 않습니다. 애니메이션, 실측 크기, 키보드 영역과 네이티브 뷰 속성은 실행 중에 계산합니다.

[테마](../src/shared/ui/constants/theme.ts) · [대비 검사](../src/shared/ui/lib/themeGates.ts) · [움직임](../src/shared/ui/lib/motion.ts) · [스와이프 규칙](swipe-gestures-policy.ko.md)

#### UniKit 컴포넌트에 창의 색 적용하기

`@unikit-bridge/ui`에서 컴포넌트를 가져오면 [global.css](../global.css)의 `@source`가 패키지의 기본 클래스까지 수집합니다. `@theme inline`은 그 클래스가 쓰는 색을 현재 `ThemeScope`의 역할에 연결합니다. `<Separator />`와 `<Input />`의 테두리는 별도 `className` 없이 해당 창의 `cardBorder` 색을 씁니다. `text-input`의 글자 크기를 유지하려고 `--color-input` 대신 `border-input` 유틸리티를 씁니다. 새 색 역할이 필요하면 이 매핑과 [테마 테스트](../tests/themeScope.test.tsx)를 함께 갱신하세요.

`@source`는 패키지의 여백과 정렬도 적용합니다. 설정 카드에서는 행 구분선 사이가 벌어지지 않도록 `gap-0 py-0`으로 기본 여백을 없앱니다. 가운데 정렬한 행의 배지는 `native:self-start`와 접두사가 같은 `native:self-center`로 덮어씁니다. 대화상자 버튼은 `h-auto min-h-[44px]`로 긴 문구에 맞춰 늘어납니다. [확장 설정](../src/domains/extensions/component/ExtensionsSettings.tsx)처럼 카드에 별도 여백을 줄 때는 문자열을 이어 붙이지 말고 `cn`으로 합치세요.

- Space별 팔레트는 `resolveTheme`으로 만듭니다. [앱 테마](../src/shared/ui/constants/theme.ts)의 `themes[appearance]` 또는 `darkThemes[appearance]`에서 시작해 선택한 색 소스를 적용합니다. UniKit 0.6.0의 `UnikitThemeProvider`는 밝은 모드와 어두운 모드를 관리하지만, 창별 팔레트를 받지 않습니다. 색 역할을 추가할 때는 `Theme` 타입과 두 레코드에 모두 정의하세요.
- UniKit 컴포넌트는 패키지의 `variant`를 먼저 사용하세요. 브라우저 전용 모양은 앱의 CVA와 [cn](../src/shared/ui/lib/cn.ts)으로 조합합니다. 이 함수는 `text-input` 같은 글자 크기와 글자색을 구별합니다.
- 지금 쓰는 컴포넌트는 모두 npm 패키지에 있어 레지스트리 사본을 두지 않습니다. 패키지에서 제공하지 않는 항목이 필요할 때만 복사와 업데이트 비용을 검토하세요.

### Rust와 TypeScript 연결

[unikit.json](../unikit.json)이 바인딩 설정입니다. `generated/`와 `modules/unikit-jsi/`의 생성물은 직접 고치지 마세요. [초기 설정](development.ko.md)을 마친 뒤 다음 명령으로 다시 생성하고 차이를 확인합니다.

```sh
bun run codegen
bun run codegen --check
```

**다음:** [변경 사항 검사하기](development.ko.md#변경-사항-검사하기)
