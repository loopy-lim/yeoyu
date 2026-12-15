import { PanResponder, View, type Size } from "nsh";
import { percent } from "@/domains/workspaces/lib/gridGeometry";
import type { SplitLayout } from "@/domains/workspaces/lib/splitLayout";

export function SplitDivider(props: {
  layout: SplitLayout;
  cross?: boolean;
  size: Size;
  onResize: (cross: boolean, delta: number) => void;
}) {
  const horizontal = () => (props.layout.orientation === "horizontal") !== !!props.cross;
  const ratio = () => props.cross ? props.layout.crossRatio ?? 0.5 : props.layout.ratio;
  const span = () => !props.cross && props.layout.gridTail?.length === 1 ? props.layout.crossRatio ?? 0.5 : 1;
  let start = 0;
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { start = ratio(); },
    onPanResponderMove: (_, { dx, dy }) => {
      const extent = horizontal() ? props.size.width : props.size.height;
      if (extent > 0) props.onResize(!!props.cross, start + (horizontal() ? dx : dy) / extent - ratio());
    },
  });
  return (
    <View {...responder.panHandlers} testID={props.cross ? "split-cross-divider" : "split-divider"}
      class="absolute items-center justify-center"
      style={horizontal()
        ? { left: percent(ratio()), top: 0, marginLeft: -7, width: 14, height: percent(span()) }
        : { top: percent(ratio()), left: 0, marginTop: -7, height: 14, width: percent(span()) }}>
      <View class={`rounded-control bg-ink-muted ${horizontal() ? "w-[3px] h-[40px]" : "h-[3px] w-[40px]"}`} />
    </View>
  );
}
