import { expect, test } from "bun:test";
import React, { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import "./chromeTestHarness";
import type { SplitLayout } from "../src/domains/workspaces/lib/splitLayout";
import { gridPaneStyle } from "../src/domains/workspaces/lib/gridGeometry";
import { restoreSavedSplit } from "../src/domains/workspaces/lib/savedSplit";
const { GridDividers } = await import("../src/domains/workspaces/component/GridDividers");

for (const orientation of ["horizontal", "vertical"] as const) {
  test(`four-pane ${orientation} grid keeps 44dp grips off the intersection and draws both tracks`, () => {
    const layout = { first: "a", second: "b", gridTail: ["c", "d"], orientation, ratio: 0.5 };
    let root!: ReactTestRenderer;
    act(() => { root = create(<GridDividers layout={layout} labels={["main", "cross"]} onResize={() => {}} />); });
    try {
      const grips = root.root.findAllByProps({ accessibilityRole: "adjustable" });
      expect(grips.map(grip => grip.props.style)).toEqual(expect.arrayContaining([
        expect.objectContaining({ left: "50%", top: "25%", width: 44, height: 44 }),
        expect.objectContaining({ left: "25%", top: "50%", width: 44, height: 44 }),
      ]));
      const tracks = root.root.findAllByProps({ pointerEvents: "none" });
      expect(tracks.map(track => track.props.style)).toEqual(expect.arrayContaining([
        expect.objectContaining({ width: 2, height: "100%" }),
        expect.objectContaining({ height: 2, width: "100%" }),
      ]));
    } finally { act(() => root.unmount()); }
  });

  test(`three-pane ${orientation} grid applies drag, release and accessibility events to the visible geometry`, async () => {
    let layout: SplitLayout = { first: "a", second: "b", gridTail: ["c"], orientation, ratio: 0.5 };
    function Scene() {
      const [current, update] = useState(layout);
      layout = current;
      return <GridDividers layout={current} labels={["main", "cross"]} onResize={(k, v) => update(old => ({ ...old, [k]: v }))} />;
    }
    let root!: ReactTestRenderer;
    act(() => { root = create(<Scene />); });
    try {
      const bar = (label: string) => root.root.findByProps({ accessibilityLabel: label });
      act(() => { bar("main").parent!.props.onLayout({ nativeEvent: { layout: { width: 400, height: 200 } } }); });
      act(() => { bar("main").props.onPanResponderGrant(); });
      act(() => { bar("main").props.onPanResponderMove({}, { dx: 40, dy: -20 }); });
      expect(layout.ratio).toBe(0.5);
      await act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
      expect(layout.ratio).toBe(orientation === "horizontal" ? 0.6 : 0.4);
      act(() => { bar("main").props.onPanResponderRelease({}, { dx: 400, dy: 200 }); });
      act(() => { bar("cross").props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } }); });
      expect(layout.ratio).toBe(0.75);
      expect(layout.crossRatio).toBe(0.45);
      act(() => {
        bar("main").props.onPanResponderGrant();
        bar("main").props.onPanResponderMove({}, { dx: -80, dy: -80 });
        bar("main").props.onPanResponderTerminate();
      });
      await act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
      expect(layout.ratio).toBe(0.75);
      const third = gridPaneStyle(layout, 2);
      expect(orientation === "horizontal" ? third.width : third.height).toBe("100%");
      expect(orientation === "horizontal" ? third.top : third.left).toBe("45%");
    } finally { act(() => { root.unmount(); }); }
  });
}

test("saved pairs and grids recreate ordered fresh tabs and activate the entire group", async () => {
  const group = { id: "g", workspaceId: "home", name: "Pages", firstTitle: "A", secondTitle: "B", firstUrl: "https://example.com/a", secondUrl: "https://example.com/b", orientation: "vertical", ratioMilli: 630 };
  for (const extra of [[], ["c"], ["c", "d"]]) {
    const urls: string[] = [];
    const layout = await restoreSavedSplit(extra.length ? { ...group, crossRatioMilli: 420, extraPanes: extra.map(title => ({ title, url: `https://example.com/${title}` })) } : group,
      async (url, space) => { expect(space).toBe("home"); urls.push(url); return { activeTabId: `new-${urls.length}` }; },
      async (id, ids) => { expect(id).toBe("new-1"); expect(ids).toEqual(urls.map((_, i) => `new-${i + 1}`)); });
    expect(urls).toEqual(["a", "b", ...extra].map(path => `https://example.com/${path}`));
    expect(layout).toEqual({ first: "new-1", second: "new-2", gridTail: extra.map((_, i) => `new-${i + 3}`), orientation: "vertical", ratio: 0.63, crossRatio: extra.length ? 0.42 : 0.5 });
  }
});
