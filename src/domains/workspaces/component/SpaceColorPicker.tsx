import React, { memo, useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import Svg, { Circle, Path, Polyline } from "react-native-svg";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { dialogControls as controls } from "@/shared/ui/constants/dialogControls";
import { spacePaletteColor } from "@/shared/ui/constants/theme";
import { cn } from "@/shared/ui/lib/cn";
import { useTheme } from "@/shared/ui/lib/themeContext";
import {
  hueOffsets,
  movePalettePoint,
  palettePoint,
  percent,
  wallpapers,
  wrapHue,
  type SpacePalette,
} from "../lib/spacePalette";

const stepButton =
  "size-[44px] items-center justify-center rounded-control active:bg-sunken-strong";

const fieldColors = Array.from({ length: 16 }, (_, i) =>
  spacePaletteColor({ hue: i * 22.5, saturation: 100, intensity: 100 }),
);
const PigmentField = memo(function PigmentField({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const paths = fieldColors.map(() => "");
  for (let y = 5; y < height; y += 7)
    for (let x = 5; x < width; x += 7) {
      const dx = (x - width / 2) / Math.max(1, width / 2 - 17);
      const dy = (height / 2 - y) / Math.max(1, height / 2 - 17);
      const sector = (Math.round((Math.atan2(dy, dx) * 8) / Math.PI) + 16) % 16;
      const r = (0.45 + 0.8 * Math.min(1, Math.hypot(dx, dy))).toFixed(2);
      paths[sector] +=
        `M${x - Number(r)},${y}a${r},${r} 0 1,0 ${2 * Number(r)},0a${r},${r} 0 1,0 -${2 * Number(r)},0z`;
    }
  return (
    <>
      {paths.map((d, i) => (
        <Path key={i} d={d} fill={fieldColors[i]} opacity={0.65} />
      ))}
    </>
  );
});

export function SpaceColorPicker({
  value,
  name,
  sheet,
  followsSpace,
  onChange,
  onApply,
  onClose,
}: {
  value: SpacePalette;
  name: string;
  sheet: boolean;
  followsSpace: boolean;
  onChange: (value: SpacePalette) => void;
  onApply: () => void;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const t = useTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [trackWidth, setTrackWidth] = useState(0);
  const [fine, setFine] = useState(false);
  const [dragging, setDragging] = useState(false);
  const offset = useRef(0);
  const frame = useRef<number | null>(null);
  const pending = useRef<SpacePalette | null>(null);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  const emit = (next: SpacePalette, flush = false) => {
    pending.current = next;
    const send = () => {
      frame.current = null;
      if (pending.current) onChange(pending.current);
      pending.current = null;
    };
    if (flush) {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      send();
    } else if (frame.current === null)
      frame.current = requestAnimationFrame(send);
  };
  const rx = Math.max(1, size.width / 2 - 17);
  const ry = Math.max(1, size.height / 2 - 17);
  const points = hueOffsets.map((o) => {
    const { x, y } = palettePoint(value, o);
    return { x: size.width / 2 + x * rx, y: size.height / 2 + y * ry };
  });
  const move = (e: GestureResponderEvent, start = false, end = false) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    if (start) {
      setDragging(true);
      let nearest = 22;
      offset.current = 0;
      points.forEach((pt, i) => {
        const d = Math.hypot(pt.x - x, pt.y - y);
        if (d < nearest) {
          nearest = d;
          offset.current = hueOffsets[i];
        }
      });
    }
    emit(
      movePalettePoint(
        value,
        (x - size.width / 2) / rx,
        (y - size.height / 2) / ry,
        offset.current,
      ),
      end,
    );
    if (end) setDragging(false);
  };
  const intensity = (e: GestureResponderEvent, end = false) => {
    if (trackWidth > 0)
      emit(
        {
          ...value,
          intensity: percent((100 * e.nativeEvent.locationX) / trackWidth),
        },
        end,
      );
  };
  type Channel = "hue" | "saturation" | "intensity";
  const adjust = (field: Channel, delta: number) => {
    const n = value[field] + delta;
    emit(
      { ...value, [field]: field === "hue" ? wrapHue(n) : percent(n) },
      true,
    );
  };
  const step = (field: Channel, amount: number, label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr(
        amount < 0 ? "spaceColor.less" : "spaceColor.more",
        { label },
      )}
      className={stepButton}
      onPress={() => adjust(field, amount)}
    >
      <Text className="text-ink text-title">{amount < 0 ? "−" : "+"}</Text>
    </Pressable>
  );
  return (
    <DialogCard
      variant={sheet ? "sheet" : "dialog"}
      className={cn(
        "p-xl gap-xs",
        sheet ? "max-h-[80%]" : "max-w-[300px] max-h-[94%]",
      )}
    >
      <DialogHeader
        title={
          <View className="flex-1 flex-row gap-md items-center">
            <Text className="text-ink text-input-plus font-semibold">
              {tr("spaceColor.title")}
            </Text>
            <Text numberOfLines={1} className="shrink text-ink-faint text-body">
              {name}
            </Text>
          </View>
        }
        closeLabel={tr("common.cancel")}
        onClose={onClose}
      />
      <ScrollView
        className="grow-0 shrink"
        scrollEnabled={!dragging}
        keyboardShouldPersistTaps="handled"
      >
        <View
          className="h-[166px] bg-sunken rounded-control overflow-hidden"
          onLayout={(e) => setSize(e.nativeEvent.layout)}
        >
          {size.width > 0 && (
            <Svg width="100%" height="100%" pointerEvents="none">
              <PigmentField width={size.width} height={size.height} />
              <Polyline
                points={[points[1], points[0], points[2]]
                  .map(({ x, y }) => `${x},${y}`)
                  .join(" ")}
                stroke={t.icon}
                strokeOpacity={0.28}
                strokeWidth={1}
                fill="none"
              />
              {[1, 2, 0].map((i) => (
                <Circle
                  key={i}
                  cx={points[i].x}
                  cy={points[i].y}
                  r={i === 0 ? 11 : 6.5}
                  stroke={t.surfaceElevated}
                  strokeWidth={i === 0 ? 2.2 : 1.5}
                  fill={spacePaletteColor(value, hueOffsets[i])}
                />
              ))}
            </Svg>
          )}
          <View
            className="absolute inset-0"
            accessible={false}
            onStartShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderTerminate={() => setDragging(false)}
            onResponderGrant={(e) => move(e, true)}
            onResponderMove={(e) => move(e)}
            onResponderRelease={(e) => move(e, false, true)}
          />
        </View>
        <View className="flex-row items-center justify-between gap-md">
          <Text className="shrink text-body text-ink-muted">
            {tr("spaceColor.linked")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: fine }}
            onPress={() => setFine(!fine)}
            className="min-h-[44px] justify-center px-md"
          >
            <Text className="text-body text-ink font-medium">
              {tr("spaceColor.fine")}
            </Text>
          </Pressable>
        </View>
        {fine &&
          (
            [
              ["hue", tr("spaceColor.hue"), 10],
              ["saturation", tr("spaceColor.saturation"), 5],
              ["intensity", tr("spaceColor.intensity"), 5],
            ] as const
          ).map(([field, label, delta]) => (
            <View key={field} className="flex-row items-center">
              <Text className="flex-1 text-body text-ink">
                {label}　{value[field]}
                {field === "hue" ? "°" : "%"}
              </Text>
              {step(field, -delta, label)}
              {step(field, delta, label)}
            </View>
          ))}
        <View className="flex-row items-center justify-between">
          <Text className="text-body font-medium text-ink">
            {tr("spaceColor.intensity")}
          </Text>
          <Text className="text-body text-ink-muted">{value.intensity}%</Text>
        </View>
        <View className="flex-row items-center gap-md">
          <View
            className="flex-1 h-[44px] justify-center"
            onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
          >
            <View className="h-[4px] rounded-full bg-sunken-strong" />
            <View
              className="absolute h-[4px] rounded-full"
              style={{
                width: (trackWidth * value.intensity) / 100,
                backgroundColor: spacePaletteColor(value),
              }}
            />
            <View
              className="absolute size-[14px] rounded-full border border-icon bg-surface-elevated"
              style={{
                left: (Math.max(0, trackWidth - 14) * value.intensity) / 100,
              }}
            />
            <View
              className="absolute inset-0"
              accessibilityRole="adjustable"
              accessible
              accessibilityLabel={tr("spaceColor.intensity")}
              accessibilityValue={{ min: 0, max: 100, now: value.intensity }}
              accessibilityActions={[
                { name: "increment" },
                { name: "decrement" },
              ]}
              onAccessibilityAction={(e) =>
                adjust(
                  "intensity",
                  e.nativeEvent.actionName === "increment" ? 5 : -5,
                )
              }
              onStartShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) => {
                setDragging(true);
                intensity(e);
              }}
              onResponderMove={(e) => intensity(e)}
              onResponderRelease={(e) => {
                intensity(e, true);
                setDragging(false);
              }}
              onResponderTerminate={() => setDragging(false)}
            />
          </View>
        </View>
        <Text className="text-body font-medium text-ink">{tr("spaceColor.wallpaper")}</Text>
        <View className="flex-row flex-wrap gap-sm py-sm">
          {([undefined, ...wallpapers] as const).map((wallpaper) => {
            const key = wallpaper ?? "default";
            const checked = value.wallpaper === wallpaper;
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={tr(`spaceColor.${key}`)}
                accessibilityState={{ checked }}
                className={cn(
                  "min-h-[44px] flex-row items-center gap-xs rounded-control border px-md",
                  checked ? "border-accent-strong bg-sunken-strong" : "border-hairline",
                )}
                onPress={() => emit({ ...value, wallpaper }, true)}
              >
                {checked && <ChromeIcon name="check" size={14} color={t.accentStrong} />}
                <Text className="text-body text-ink">{tr(`spaceColor.${key}`)}</Text>
              </Pressable>
            );
          })}
        </View>
        {!followsSpace && !value.wallpaper && (
          <Text className="text-body text-ink-muted pb-md">
            {tr("spaceColor.sourceNote")}
          </Text>
        )}
      </ScrollView>
      <View className="flex-row gap-md justify-end border-t border-hairline pt-sm">
        <Pressable
          accessibilityRole="button"
          className="min-h-[44px] px-xl items-center justify-center rounded-control active:bg-sunken"
          onPress={onClose}
        >
          <Text className={controls.actionLabel}>{tr("common.cancel")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          className="min-h-[44px] px-xxxl rounded-control bg-sunken-strong items-center justify-center active:opacity-pressed"
          onPress={onApply}
        >
          <Text className={controls.actionLabel}>{tr("spaceColor.apply")}</Text>
        </Pressable>
      </View>
    </DialogCard>
  );
}
