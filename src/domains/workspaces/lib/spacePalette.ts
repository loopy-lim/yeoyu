export const wallpapers = ["dawn", "lagoon", "twilight"] as const;
export type Wallpaper = (typeof wallpapers)[number];

export interface SpacePalette {
  hue: number;
  saturation: number;
  intensity: number;
  wallpaper?: Wallpaper;
}

export type SpaceStyle = SpacePalette | { wallpaper: Wallpaper };

export const hueOffsets = [0, -52, 52] as const;
export const wrapHue = (hue: number) => ((Math.round(hue) % 360) + 360) % 360;
export const percent = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function palettePoint(palette: SpacePalette, offset = 0) {
  const angle = ((palette.hue + offset) * Math.PI) / 180;
  const radius = palette.saturation / 100;
  return { x: Math.cos(angle) * radius, y: -Math.sin(angle) * radius };
}

export function movePalettePoint(
  palette: SpacePalette,
  x: number,
  y: number,
  offset = 0,
): SpacePalette {
  const saturation = percent(Math.hypot(x, y) * 100);
  return {
    ...palette,
    saturation,
    hue: saturation
      ? wrapHue((Math.atan2(-y, x) * 180) / Math.PI - offset)
      : palette.hue,
  };
}

export function readSpacePalettes(
  value: unknown,
): Record<string, SpaceStyle> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const entries = Object.entries(value).flatMap(
    ([id, raw]): [string, SpaceStyle][] => {
      if (
        !id ||
        Object.hasOwn(Object.prototype, id) ||
        !raw ||
        typeof raw !== "object"
      )
        return [];
      const { hue, saturation, intensity } = raw;
      const wallpaper = wallpapers.find((name) => name === raw.wallpaper);
      if (wallpaper && hue === undefined && saturation === undefined && intensity === undefined)
        return [[id, { wallpaper }]];
      if (
        ![hue, saturation, intensity].every(Number.isFinite) ||
        hue < 0 ||
        hue >= 360 ||
        saturation < 0 ||
        saturation > 100 ||
        intensity < 0 ||
        intensity > 100
      )
        return [];
      return [
        [
          id,
          {
            hue: wrapHue(hue),
            saturation: percent(saturation),
            intensity: percent(intensity),
            ...(wallpaper && { wallpaper }),
          },
        ],
      ];
    },
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}
