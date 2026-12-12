[Docs](README.md) / Gestures · [한국어](swipe-gestures-policy.ko.md)

# What moves when you swipe?

Swiping through photos shouldn't send you back to the previous page. Yeoyu checks where the gesture started and whether the page can scroll farther in that direction.

| Start | Motion | Result |
| --- | --- | --- |
| Middle of a page | Either way | The page handles it. Tabs don't switch. |
| Left page edge | Right | Exit reader mode first, otherwise go back. |
| Right page edge | Left | Go forward only if there's a next page. |
| Toolbar | Left or right | Cycle to the next or previous tab. |

## Switching tabs

The [toolbar hook](../src/domains/tabs/hooks/useToolbarTabSwipe.ts) uses [tab selection rules](../src/domains/tabs/query/tabSwipe.ts) to find tabs in the active Space and favorites. It skips web panels and suspended tabs. A single candidate can't trigger a switch.

The `bottom` layout uses `PhoneBottomBar`. The `top` and `hybrid` layouts use the upper `canvasToolbar`. The tab strip in `PhoneHybridBar` keeps horizontal scrolling for itself.

## Starting at a page edge

Yeoyu leaves Android predictive back available by avoiding a blanket `setSystemGestureExclusionRects` on the web surface. The [edge policy](../android/app/src/main/java/dev/browser/EdgeSwipePolicy.kt) uses each web view's position in the window.

1. **Is navigation available?** Skip closed sessions and pages with nowhere to go. Also skip while the keyboard, resize cover, fullscreen content, tab selection, dialogs, or permission prompts are active. A second pointer cancels the gesture.
2. **Is this an edge?** Add `28dp` to the overlap between the view and the system gesture inset. With no overlap, use `32dp`. Cap either width at 25% of the view. This lets an interior edge of a split pane work independently.
3. **Does the page take priority?** Yield if Gecko returns `INPUT_RESULT_HANDLED_CONTENT` or `INPUT_RESULT_IGNORED`. Also yield to `SCROLLABLE_FLAG_LEFT` for back and `SCROLLABLE_FLAG_RIGHT` for forward.
4. **Is the direction clear?** Beyond touch slop, reject reverse motion or vertical movement greater than 0.85 times horizontal movement. Intercept only when movement in the intended direction exceeds both touch slop and 1.4 times the vertical movement.
5. **Should the page change?** Commit after a long enough drag or a fling that meets both minimum distance and velocity.

[BrowserSurfaceView](../android/app/src/main/java/dev/browser/BrowserSurfaceView.kt) shares touch details between edge navigation and pull to refresh. When one starts dragging, it cancels the other. `BrowserSurfaceView` stays the direct parent of `GeckoView`.

## Check a change

See the [Android policy tests](../android/app/src/test/java/dev/browser/EdgeSwipePolicyTest.kt) and [tab switching tests](../tests/tabSwipe.test.ts). On a device, repeat the same swipe in the middle and at the end of a photo carousel. The photos should move first whenever the carousel can scroll. Check system back and the interior edge of a split pane separately.
