import React, { useLayoutEffect, useMemo, useRef } from "react";
import { PanResponder, View } from "react-native";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { FrameCoalescer } from "@/shared/ui/lib/FrameCoalescer";
import { percent } from "../lib/gridGeometry";
import { clampSplitRatio, type SplitLayout } from "../lib/splitLayout";

type RatioKey = "ratio" | "crossRatio";
type Props = {
  layout: SplitLayout;
  onResize: (key: RatioKey, value: number) => void;
  labels: [string, string];
};

function Divider({ layout, onResize, label, axis }: Omit<Props, "labels"> & { axis: RatioKey; label: string }) {
  const { tr } = useI18n();
  const xAxis = (layout.orientation === "horizontal") === (axis === "ratio");
  const ratio = layout[axis] ?? 0.5;
  const junction = axis === "ratio" ? layout.crossRatio ?? 0.5 : layout.ratio;
  const span = axis === "ratio" && layout.gridTail?.length === 1 ? junction : 1;
  const center = span === 1 && junction < 0.5 ? (1 + junction) / 2 : junction / 2;
  const latest = useRef({ ratio, onResize });
  useLayoutEffect(() => { latest.current = { ratio, onResize }; }, [ratio, onResize]);
  const extent = useRef(0);
  const frames = useMemo(() => new FrameCoalescer<number>(value => latest.current.onResize(axis, value)), [axis]);
  useLayoutEffect(() => () => frames.cancel(), [frames, xAxis]);
  const responder = useMemo(() => {
    let start = 0;
    const value = (dx: number, dy: number) => extent.current > 0
      ? clampSplitRatio(start + (xAxis ? dx : dy) / extent.current) : start;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { frames.cancel(); start = latest.current.ratio; },
      onPanResponderMove: (_, g) => frames.push(value(g.dx, g.dy)),
      onPanResponderRelease: (_, g) => frames.flush(value(g.dx, g.dy)),
      onPanResponderTerminate: () => frames.cancel(),
    });
  }, [frames, xAxis]);
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", inset: 0 }}
      onLayout={({ nativeEvent: { layout: bounds } }) => { extent.current = xAxis ? bounds.width : bounds.height; }}>
      <View pointerEvents="none" className="absolute bg-hairline-on-chrome" style={xAxis
        ? { left: percent(ratio), top: 0, width: 2, height: percent(span), marginLeft: -1 }
        : { top: percent(ratio), left: 0, height: 2, width: percent(span), marginTop: -1 }} />
      <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityValue={{ min: 25, max: 75, now: Math.round(100 * ratio) }}
        accessibilityActions={[
          { name: "increment", label: tr("chrome.growFirst") },
          { name: "decrement", label: tr("chrome.shrinkFirst") },
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === "increment" || actionName === "decrement")
            onResize(axis, clampSplitRatio(ratio + (actionName === "increment" ? 0.05 : -0.05)));
        }}
        className="absolute items-center justify-center"
        style={{ left: percent(xAxis ? ratio : center), top: percent(xAxis ? center : ratio),
          width: 44, height: 44, marginLeft: -22, marginTop: -22 }}
        {...responder.panHandlers}>
        <View className="rounded-control bg-accent-strong" style={xAxis ? { width: 4, height: 32 } : { width: 32, height: 4 }} />
      </View>
    </View>
  );
}

export function GridDividers({ labels, ...props }: Props) {
  return <>{(["ratio", "crossRatio"] as const).map((axis, index) => <Divider key={axis} {...props} axis={axis} label={labels[index]} />)}</>;
}
