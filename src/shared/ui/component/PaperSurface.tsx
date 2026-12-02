import React, { memo } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Pattern, Rect, Stop } from "react-native-svg";
import { useTheme } from "@/shared/ui/lib/themeContext";

const tile = 48;
const grain = (() => {
  let seed = 31;
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  return Array.from({ length: 2 }, () =>
    Array.from({ length: 480 }, () =>
      `M${(sample() * tile).toFixed(1)} ${(sample() * tile).toFixed(1)}h.85v.65h-.85z`
    ).join("")
  );
})();

export const PaperSurface = memo(function PaperSurface({ wash = false }: { wash?: boolean }) {
  const { paperEdge, paperEnd } = useTheme();
  return (
    <View className="absolute inset-0" pointerEvents="none" accessible={false}
      importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width="100%" height="100%">
        <Defs>
          {wash && (
            <LinearGradient id="paper-wash" x1="0%" y1="30%" x2="100%" y2="70%">
              <Stop offset="0" stopColor={paperEdge} />
              <Stop offset="1" stopColor={paperEnd} />
            </LinearGradient>
          )}
          <Pattern id="paper-grain" patternUnits="userSpaceOnUse" width={tile} height={tile}>
            <Path d={grain[0]} fill="#000" fillOpacity={0.06} />
            <Path d={grain[1]} fill="#fff" fillOpacity={0.06} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={wash ? "url(#paper-wash)" : paperEdge} />
        <Rect width="100%" height="100%" fill="url(#paper-grain)" />
      </Svg>
    </View>
  );
});
