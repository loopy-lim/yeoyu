import React, { useLayoutEffect, useMemo, useRef } from "react";
import { PanResponder, View } from "react-native";
import { percent } from "../lib/gridGeometry";
import { clampSplitRatio, type SplitLayout } from "../lib/splitLayout";

type RatioKey = "ratio" | "crossRatio";
type Props = { layout: SplitLayout; onResize: (key: RatioKey, value: number) => void; labels: [string, string] };

function Divider({ layout, onResize, label, axis }: Omit<Props, "labels"> & { axis: RatioKey; label: string }) {
  const xAxis = (layout.orientation === "horizontal") === (axis === "ratio");
  const ratio = layout[axis] ?? 0.5;
  const span = axis === "ratio" && layout.gridTail?.length === 1 ? layout.crossRatio ?? 0.5 : 1;
  const latest = useRef({ ratio, onResize });
  useLayoutEffect(() => { latest.current = { ratio, onResize }; }, [ratio, onResize]);
  const extent = useRef(0);
  const responder = useMemo(() => {
    let start = 0;
    const drag = (dx: number, dy: number) => {
      if (extent.current > 0) latest.current.onResize(axis, clampSplitRatio(start + (xAxis ? dx : dy) / extent.current));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { start = latest.current.ratio; },
      onPanResponderMove: (_, g) => drag(g.dx, g.dy),
      onPanResponderRelease: (_, g) => drag(g.dx, g.dy),
    });
  }, [axis, xAxis]);
  return <View pointerEvents="box-none" style={{ position: "absolute", inset: 0 }}
    onLayout={({ nativeEvent: { layout: bounds } }) => { extent.current = xAxis ? bounds.width : bounds.height; }}>
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityValue={{ min: 25, max: 75, now: Math.round(100 * ratio) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === "increment" || actionName === "decrement") onResize(axis, clampSplitRatio(ratio + (actionName === "increment" ? 0.05 : -0.05)));
      }}
      className="absolute items-center justify-center" style={xAxis
        ? { left: percent(ratio), top: 0, width: 16, height: percent(span), marginLeft: -8 }
        : { top: percent(ratio), left: 0, height: 16, width: percent(span), marginTop: -8 }}
      {...responder.panHandlers}>
      <View className="rounded-control bg-accent" style={xAxis ? { width: 3, height: 32 } : { width: 32, height: 3 }} />
    </View>
  </View>;
}

export function GridDividers({ labels, ...props }: Props) {
  return <>{(["ratio", "crossRatio"] as const).map((axis, index) => <Divider key={axis} {...props} axis={axis} label={labels[index]} />)}</>;
}
