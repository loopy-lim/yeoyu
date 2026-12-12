import type { SplitLayout } from "./splitLayout";

export const percent = (fraction: number): `${number}%` => `${fraction * 100}%`;

export function gridPaneStyle(layout: SplitLayout, index: number) {
  const cross = layout.crossRatio ?? 0.5;
  const span = index === 2 && layout.gridTail?.length === 1;
  const x = index % 2 ? layout.ratio : 0;
  const y = index >= 2 ? cross : 0;
  const w = span ? 1 : index % 2 ? 1 - layout.ratio : layout.ratio;
  const h = index >= 2 ? 1 - cross : cross;
  const horizontal = layout.orientation === "horizontal";
  return { position: "absolute" as const, left: percent(horizontal ? x : y), top: percent(horizontal ? y : x),
    width: percent(horizontal ? w : h), height: percent(horizontal ? h : w) };
}
