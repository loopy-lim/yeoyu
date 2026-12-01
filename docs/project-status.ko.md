[English](project-status.md)

# 프로젝트 상태

이 문서는 현재 공개 소스를 설명합니다. 과거 APK, 기기 캡처, 일부만 실행된 endurance run을 현재 acceptance로 확대하지 않습니다.

## 구현된 범위

- 일반 tab, 모든 Space의 Favorite, Space별 pinned tab, folder, bookmark, history, 편집 가능한 shortcut을 가진 Workspace/Space model.
- 펼치고 접는 tablet chrome, quick open, command palette, context menu, 가로·세로 split view.
- 공통 CVA variant, `cn` class 병합, 창·Space별 독립 색상을 위한 root-scoped theme을 사용하는 Uniwind/Tailwind UI.
- 화면 키보드를 반영하는 주소창 overlay, 빠른 열기의 focus·제안 선택 처리, 좁은 창에서도 영역 안에 유지되는 찾기·설정 control.
- Navigation, popup, permission, file, download, external link, media, Android PIP를 연결하는 GeckoView session registry.
- Validation, corruption quarantine, 순서 있는 저장, import prepare/commit 분리를 갖춘 Rust revisioned snapshot.
- Private Gecko session, 저장하지 않는 history/permission, local favicon placeholder, 명시적 저장 경고를 갖춘 비공개 tab.
- Preview와 새 ID를 사용하고 credential/private state를 제외하는 bookmark HTML·bounded work archive import/export.
- Site setting, tracking-protection control, site-data removal, tab protection, 보수적인 memory-pressure policy.
- 한국어·영어 UI, 화면 폭에 맞춘 설정, 기기 권한 미리 허용, 사이트 선택 저장, 무음 허용·유음 차단 자동 재생 기본값.
- 닫은 권한 창을 같은 문서에서 반복하지 않고, 저장에 성공한 선택을 대기 중인 요청에도 적용.
- Android 별도 창, 공유 받기, 백그라운드 미디어, 다운로드 복구, 앱 실행 중 웹 알림.
- 동시에 resumed 상태인 창을 위한 공유 React host lifecycle 조정, 안정적인 window/tab binding, 소유한 창별 권한·file-picker 결과 처리.
- 호환되는 Mozilla 확장 검색·설치, 툴바 동작, 권한 검토·철회, 확장 페이지 제어.
- 시작할 때 내장 확장을 재시작하지 않고, session의 첫 문서는 두 내장 확장이 settle한 뒤 적재합니다. 확장 재시작 중 큐잉된 port가 재생되며 죽던 `EventDispatcher.shutdownNative` 크래시를 제거합니다.
- 재시작 후에도 남는 이름 지정 가능한 저장 split group(방향·비율 복원), 탭 이름 변경(다른 URL 이동 시 해제), 일괄 닫기·스페이스 이동이 있는 탭 멀티 셀렉트.
- 방문 기록 → 최근 닫은 탭에서 최근 12개 일반 웹 탭을 Space별로 다시 열 수 있습니다. URL과 제목은 이 기기에만 남습니다. 비공개 탭, 고정 탭, 즐겨찾기, 웹 패널과 페이지 입력 상태는 포함하지 않습니다.
- 보안 DNS(auto/off/HTTPS 사용자 지정 리졸버) 설정과 페이지를 PDF로 캡처해 공유 시트로 보내는 기능.
- 로딩 중 주소 영역 새로고침 버튼의 정지 전환(사이드바·컴팩트 툴바·보조 창), 콘텐츠 메뉴의 링크·이미지 다운로드와 새 비공개 탭 열기, 사이드바 메뉴의 페이지 내 찾기·페이지 링크 공유·다운로드 목록·사이트별 데스크톱 모드 전환.
- 시계, 테마 배경, 편집 가능한 고정 사이트 바로가기(최대 12개)를 가진 새 탭 대시보드. 빠른 열기는 대시보드 위 overlay로 동작.
- 사이드바 웹 패널: 사이드바 "+" 메뉴의 "현재 사이트를 패널로 추가"로 만들고, 탐색 행과 웹 화면을 가진 패널 보기로 열며 재시작 후 복원(사이드바 폭 200-320dp). 패널은 활성 탭 전환, split 순환, Favorite·pinned 역할, 탭 동기화 송신에서 제외되고 길게 눌러 순서를 바꾼다.
- Firefox 계정 동기화: 북마크 양방향, 이 기기 열린 탭 발행, Firefox 계열 브라우저의 탭과 Zen Browser 스페이스 수신(스페이스는 수신 전용), 계정 히스토리 수신(최근 수정 100레코드). 받은 히스토리는 히스토리 dialog의 "다른 기기" section(최근 20건)에 보이고 빠른 열기는 다른 기기의 최근 탭을 기기당 5개 보여준다. 로컬 히스토리는 올리지 않는다.

## 저장소에서 재현 가능한 gate

공개 소스는 다음을 제공합니다.

- Rust, Bun, Python, contrast, TypeScript, generated-code 검사용 `./scripts/check.sh`.
- Native policy용 Android JUnit.
- 별도 설치 슬롯의 Acceptance APK와 소스 커밋·체크섬을 제공하는 Android CI.
- 같은 Acceptance APK의 [실기기 태블릿 검증 보고서](tablet-acceptance.ko.md)가 있어야 진행되는 배포 빌드.

이 gate는 source와 build 동작을 확인합니다. 이것만으로 안전한 daily-driver browser, public-release signing, store 배포, 모든 웹사이트 호환성을 증명하지는 않습니다.

## 현재 한계

- 실행 가능한 대상은 Android 가로 화면 tablet뿐입니다. iOS directory에는 interface만 있고 app은 없습니다.
- 배포 파일과 정확한 검증 범위는 [GitHub Releases](https://github.com/loopy-lim/yeoyu/releases)에 기록합니다. 자동 update channel은 제공하지 않습니다.
- 동기화는 북마크·열린 탭(양방향), 수신 전용 Zen 스페이스, 수신 전용 history(최근 수정 100레코드)를 다룹니다. history 업로드와 스페이스 업로드는 구현하지 않았습니다. 분리된 account profile과 자동 tab archive도 구현하지 않았습니다.
- Mini player와 Android PIP는 browser surface/session 전체를 옮깁니다. 서비스와 독립적인 video overlay를 추출하지 않습니다.
- Page state의 안전한 복원을 증명할 수 없으면 automatic memory release를 보수적으로 막습니다. 일반적인 memory 절감 효과를 주장하지 않습니다.
- Passkey, autofill, OAuth, DRM media, accessibility, process death 중 download, provider별 동작은 전용 device/account validation이 필요합니다.
- 자동 accessibility·layout 검사는 수동 TalkBack 음성·gesture acceptance나 장시간 기기 안정성을 증명하지 않습니다. Device acceptance는 실행한 정확한 source와 APK를 명시해야 합니다.
- Engine update마다 compilation, session restore, permission, media, surface, device check가 새로 필요합니다.
- 내장 확장 재시작 크래시 수정은 unit test와 x86_64 에뮬레이터 release 빌드 실행으로 확인했습니다. 실기기 확인과 Gecko가 확장을 스스로 재시작하는 경로는 device acceptance 항목으로 남습니다.

## 근거 정책

공개 문서는 안정적인 동작과 재현 가능한 명령을 기록합니다. 원시 device XML, browsing history, local path, device identifier, signing 정보, session별 log는 의도적으로 제외합니다. 변경을 보고할 때 다음 단계를 구분합니다.

1. Source review
2. Unit·integration test
3. APK assembly
4. Emulator·physical device 동작
5. Long-duration acceptance
6. Signed public distribution

한 단계의 pass는 다음 단계의 근거가 아닙니다.

## 가까운 roadmap

- 배포 APK마다 버전·소스·인증서·체크섬 기록 유지.
- Tab release를 공격적으로 바꾸기 전에 신뢰할 수 있는 safe-restoration signal 추가.
- 격리된 test account로 accessibility·real-provider acceptance 확대.
- 같은 조건의 기기에서 input readiness, frame timing, memory, energy 측정.
- GeckoView 변경마다 compatibility·durability gate 재실행.
