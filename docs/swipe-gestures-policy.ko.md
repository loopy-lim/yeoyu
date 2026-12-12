[문서](README.ko.md) / 스와이프 · [English](swipe-gestures-policy.md)

# 가로로 밀면 무엇이 움직이나요?

사진 목록을 넘기려는데 이전 페이지로 돌아가면 읽던 곳을 잃게 됩니다. 여유는 손가락을 댄 위치와 웹 페이지가 그 방향으로 더 움직일 수 있는지를 먼저 확인합니다.

| 시작 위치 | 움직임 | 결과 |
| --- | --- | --- |
| 웹 페이지 가운데 | 좌우 | 페이지가 처리합니다. 탭은 바뀌지 않습니다. |
| 페이지 왼쪽 가장자리 | 오른쪽 | 리더 모드라면 먼저 종료합니다. 아니면 이전 페이지로 갑니다. |
| 페이지 오른쪽 가장자리 | 왼쪽 | 다음 페이지가 있을 때만 앞으로 갑니다. |
| 도구 모음 | 왼쪽 또는 오른쪽 | 다음 탭 또는 이전 탭으로 순환합니다. |

## 탭을 전환할 때

[도구 모음 훅](../src/domains/tabs/hooks/useToolbarTabSwipe.ts)은 [전환 후보](../src/domains/tabs/query/tabSwipe.ts)에서 현재 Space의 탭과 즐겨찾기를 찾습니다. 웹 패널과 일시 중단한 탭은 제외합니다. 후보가 하나뿐이면 전환하지 않습니다.

`bottom` 배치는 `PhoneBottomBar`에서, `top`과 `hybrid`는 상단 `canvasToolbar`에서 전환합니다. `PhoneHybridBar`의 탭 목록은 좌우로 스크롤해야 하므로 전환 동작을 붙이지 않습니다.

## 페이지 가장자리에서 시작할 때

Android의 예측 뒤로 가기를 유지하기 위해 웹 화면 전체에 `setSystemGestureExclusionRects`를 지정하지 않습니다. [가장자리 판정 코드](../android/app/src/main/java/dev/browser/EdgeSwipePolicy.kt)는 화면 전체가 아니라 각 웹 뷰의 좌표로 판단합니다.

1. **시작할 수 있는가?** 이동할 곳이 없거나 세션이 닫혀 있으면 가로채지 않습니다. 화면 키보드, 크기 조정용 가림 화면, 여러 손가락, 전체 화면, 탭 다중 선택, 대화상자와 권한 요청 중에도 중단합니다.
2. **가장자리인가?** 시스템 제스처 영역과 뷰가 겹치면 겹친 폭에 `28dp`를 더합니다. 겹치지 않으면 `32dp`를 씁니다. 어느 쪽이든 뷰 너비의 25%를 넘기지 않습니다. 따라서 분할 화면의 안쪽 경계도 별도로 계산합니다.
3. **페이지가 처리할 수 있는가?** Gecko가 `INPUT_RESULT_HANDLED_CONTENT` 또는 `INPUT_RESULT_IGNORED`를 반환하면 양보합니다. 뒤로 갈 때 `SCROLLABLE_FLAG_LEFT`, 앞으로 갈 때 `SCROLLABLE_FLAG_RIGHT`가 켜져 있어도 페이지가 우선입니다.
4. **방향이 분명한가?** 최소 이동량을 넘은 뒤 세로 이동량이 가로의 0.85배보다 크거나 반대로 움직이면 취소합니다. 의도한 방향의 이동량이 최소 이동량과 세로 이동량의 1.4배를 모두 넘어야 가로채기 시작합니다.
5. **이동을 확정할까?** 충분히 멀리 밀거나 최소 거리와 속도를 모두 만족하는 빠른 동작일 때만 페이지를 바꿉니다.

[BrowserSurfaceView](../android/app/src/main/java/dev/browser/BrowserSurfaceView.kt)는 가장자리 탐색과 당겨서 새로고침에 같은 터치 정보를 전달합니다. 한쪽이 드래그를 시작하면 다른 쪽을 취소합니다. `GeckoView`의 직접 부모는 계속 `BrowserSurfaceView`입니다.

## 변경 후 확인하기

[Android 판정 테스트](../android/app/src/test/java/dev/browser/EdgeSwipePolicyTest.kt)와 [탭 전환 테스트](../tests/tabSwipe.test.ts)를 확인하세요. 기기에서는 가로 사진 목록의 중간과 끝에서 같은 동작을 반복합니다. 목록이 더 움직이면 사진이 먼저 넘어가야 합니다. 시스템 뒤로 가기와 분할 안쪽 경계도 각각 확인하세요.
