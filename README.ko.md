[English](README.md)

# 여유 · Yeoyu

여유는 Android 태블릿에서 여러 페이지를 함께 읽는 브라우저입니다. 한쪽에는 여행 일정을, 다른 쪽에는 지도를 열어 보세요. 두 페이지를 그룹으로 저장하면 다음 날에도 같은 배치로 열 수 있습니다.

[처음 사용하기](docs/learn.ko.md) · [전체 문서](docs/README.ko.md) · [소스에서 실행하기](docs/development.ko.md)

![두 페이지를 나란히 띄운 여유의 분할 화면](docs/images/split.png)

> [!WARNING]
> 여유는 아직 실험 단계이며 보안 감사를 받지 않았습니다. 중요한 데이터는 먼저 백업하세요. [GitHub Releases](https://github.com/loopy-lim/yeoyu/releases)에서 테스트용 APK와 버전별 검증 범위를 확인할 수 있습니다.

## 탭을 어디에 둘까요?

- **오늘만 볼 페이지**는 일반 탭으로 엽니다.
- **여행을 준비할 때마다 볼 페이지**는 여행용 Space에 고정합니다. Space는 관련 탭을 모아 두는 작업 공간입니다.
- **어느 Space에서나 쓸 페이지**는 즐겨찾기에 추가합니다.

[Space와 분할 화면 사용법](docs/learn.ko.md)에서 직접 해 보세요. 로그인 정보가 어떻게 분리되고 어떤 데이터가 기기를 벗어나는지는 [데이터와 동기화](docs/data.ko.md)에서 설명합니다.

## 개발에 참여하기

[데스크톱 시험판](docs/project-status.ko.md#데스크톱-시험판)은 `bun run desktop`으로 실행합니다. Linux에서 기본 탐색과 분할을 확인했습니다.

NSH 0.9.0이 사이드바와 분할 화면을 그립니다. Android는 GeckoView로 웹 페이지를 표시하고, Rust는 탭과 Space의 상태를 관리합니다.

- [개발 환경 설정](docs/development.ko.md)에서 첫 APK를 빌드하고 기기에서 실행하세요.
- [아키텍처](docs/architecture.ko.md)에서 탭을 열 때 각 계층이 하는 일을 따라가세요.
- [지원 범위와 한계](docs/project-status.ko.md)에서 구현된 기능과 기기 검증이 필요한 항목을 구분할 수 있습니다.

[기여 방법](CONTRIBUTING.md) · [보안 문제 신고](SECURITY.md) · [Apache License 2.0](LICENSE)

여유는 The Browser Company, Arc, Mozilla, Google과 제휴하거나 이들의 승인을 받은 프로젝트가 아닙니다. 외부 구성요소의 라이선스와 상표는 각 권리자에게 있습니다.
