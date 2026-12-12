import { expect, test } from "bun:test";
import {
  hueOffsets,
  movePalettePoint,
  palettePoint,
  readSpacePalettes,
  wallpapers,
} from "../src/domains/workspaces/lib/spacePalette";
import {
  defaultUiPreferences,
  reduceUiPreferences,
  loadUiPreferences,
  saveUiPreferences,
} from "../src/domains/settings/lib/uiPreferences";
import {
  contrastRatio,
  editedSpaceStyle,
  initialSpacePalette,
  resolveTheme,
  spacePaletteColor,
} from "../src/shared/ui/constants/theme";
import { paletteContrastGates } from "../src/shared/ui/lib/themeGates";

import {
  portablePresentation,
  parsePresentation,
  importedSpacePalettes,
} from "../src/domains/library/lib/workArchive";

const seed = { hue: 345, saturation: 82, intensity: 64 };

test("portable appearance remaps palettes by archived Space order, never by source IDs", () => {
  const ui = {
    ...defaultUiPreferences,
    spacePalettes: { "original-id": seed, stale: seed },
  };
  const raw = portablePresentation(ui, [
    { id: "no-color" },
    { id: "original-id" },
  ]);
  expect(raw).not.toContain("original-id");
  expect(raw).not.toContain("stale");
  const { spaceTints } = parsePresentation(raw)!;
  expect(
    importedSpacePalettes(spaceTints!, [{ id: "new-a" }, { id: "new-b" }]),
  ).toEqual({ "new-b": seed });
  expect(() => importedSpacePalettes(spaceTints!, [])).toThrow();
  expect(() =>
    parsePresentation(raw.replace('"intensity":64', '"intensity":110')),
  ).toThrow();
});

test("Space backgrounds survive restart and archive remapping without changing the palette", async () => {
  const a = { ...seed, wallpaper: "dawn" as const };
  const b = { ...seed, wallpaper: "lagoon" as const };
  const ui = { ...defaultUiPreferences, spacePalettes: { a, b, c: seed } };
  let saved = "";
  await saveUiPreferences(async (value) => { saved = value; }, ui);
  const restored = await loadUiPreferences(async () => saved);
  expect(restored.spacePalettes).toEqual(ui.spacePalettes);
  const archive = portablePresentation(restored, [{ id: "b" }, { id: "a" }]);
  const { spaceTints } = parsePresentation(archive)!;
  expect(importedSpacePalettes(spaceTints!, [{ id: "x" }, { id: "y" }])).toEqual({ x: b, y: a });
  expect(readSpacePalettes({ a: { ...a, wallpaper: "unknown" } })).toEqual({ a: seed });
  expect(movePalettePoint(a, 0, 1).wallpaper).toBe("dawn");
  const reset = reduceUiPreferences(restored, { type: "setSpacePalette", id: "a", palette: seed });
  expect(reset.spacePalettes).toEqual({ a: seed, b, c: seed });
});

test("a background-only edit on an untouched Space restores its original seed exactly", async () => {
  for (const color of ["", "#7d94d4"]) {
    const original = resolveTheme(defaultUiPreferences, color);
    const initial = initialSpacePalette(color);
    const style = editedSpaceStyle({ ...initial, wallpaper: "dawn" }, undefined, color);
    if (!style) throw new Error("Missing Dawn background");
    expect(style).toEqual({ wallpaper: "dawn" });
    const changed = reduceUiPreferences(defaultUiPreferences, {
      type: "setSpacePalette", id: "a", palette: style,
    });
    let json = "";
    await saveUiPreferences(async (value) => { json = value; }, changed);
    const restored = await loadUiPreferences(async () => json);
    const saved = restored.spacePalettes!.a;
    expect(saved).toEqual(style);
    const archive = portablePresentation(restored, [{ id: "a" }]);
    expect(parsePresentation(archive)!.spaceTints).toEqual([style]);
    const theme = resolveTheme(restored, color, null, saved);
    expect(theme.paperEdge).not.toBe(original.paperEdge);
    expect({ ...theme, paperEdge: original.paperEdge, paperEnd: original.paperEnd }).toEqual(original);
    const reset = editedSpaceStyle({ ...initial, ...saved, wallpaper: undefined }, saved, color);
    expect(reset).toBeUndefined();
    expect(resolveTheme(restored, color, null, reset)).toEqual(original);
    const tint = { ...initial, intensity: 60 };
    expect(editedSpaceStyle(tint, saved, color)).toEqual(tint);
    expect(editedSpaceStyle(initial, initial, color)).toEqual(initial);
  }
});

test("each background changes only the paper and keeps text legible across color sources", () => {
  for (const appearance of ["warm", "lavender"] as const)
    for (const colorMode of ["light", "dark"] as const)
      for (const colorSource of ["space", "appearance", "custom"] as const) {
        const ui = { appearance, colorMode, colorSource, customColor: "#68b3ae" };
        const original = resolveTheme(ui, "", null, seed);
        const colors = wallpapers.map((wallpaper) => {
          const theme = resolveTheme(ui, "", null, { ...seed, wallpaper });
          expect({ ...theme, paperEdge: original.paperEdge, paperEnd: original.paperEnd }).toEqual(original);
          expect(theme.paperEdge).not.toBe(theme.paperEnd);
          expect(paletteContrastGates(wallpaper, theme).filter(
            (g) => contrastRatio(g.fg, g.bg) < g.min,
          )).toEqual([]);
          return theme.paperEdge;
        });
        expect(new Set(colors).size).toBe(wallpapers.length);
      }
});

test("grabbing any linked point preserves the palette; dragging rotates the three together", () => {
  for (const offset of hueOffsets) {
    const { x, y } = palettePoint(seed, offset);
    expect(movePalettePoint(seed, x, y, offset)).toEqual(seed);
    const next = movePalettePoint(seed, -y, x, offset);
    expect(next).toEqual({ ...seed, hue: 255 });
  }
  expect(movePalettePoint(seed, 0, 0)).toEqual({ ...seed, saturation: 0 });
  expect(movePalettePoint(seed, -4, 0)).toEqual({
    ...seed,
    hue: 180,
    saturation: 100,
  });
  expect(
    new Set(hueOffsets.map((offset) => spacePaletteColor(seed, offset))).size,
  ).toBe(3);
  expect(initialSpacePalette("#009933").hue).toBe(140);
});

test("saving affects one space only and does not replace global appearance or older seeds", async () => {
  const ui = {
    ...defaultUiPreferences,
    customColor: "#ff8000",
    colorSource: "custom" as const,
  };
  const first = reduceUiPreferences(ui, {
    type: "setSpacePalette",
    id: "a",
    palette: seed,
  });
  const second = reduceUiPreferences(first, {
    type: "setSpacePalette",
    id: "b",
    palette: { ...seed, intensity: 0 },
  });
  let saved = "";
  await saveUiPreferences(async (v) => {
    saved = v;
  }, second);
  expect(await loadUiPreferences(async () => saved)).toEqual(second);
  expect(
    reduceUiPreferences(second, {
      type: "setSpacePalette",
      id: "b",
      palette: null,
    }),
  ).toEqual(first);
  expect(resolveTheme(ui, "#980098", "dark", seed)).toEqual(
    resolveTheme(ui, "#980098", "dark"),
  );
  expect(
    resolveTheme({ ...ui, colorSource: "appearance" }, "", "light", seed),
  ).toEqual(resolveTheme({ ...ui, colorSource: "appearance" }));
  expect(
    readSpacePalettes({
      a: seed,
      b: { ...seed, intensity: 101 },
      c: { ...seed, hue: null },
    }),
  ).toEqual({ a: seed });
  expect(
    readSpacePalettes(
      JSON.parse('{"__proto__":{"hue":1,"intensity":1,"saturation":1}}'),
    ),
  ).toBeUndefined();
});

test("paper tint changes independently of the accent and preserves contrast over the grain and address field", () => {
  for (const appearance of ["warm", "lavender"] as const)
    for (const colorMode of ["light", "dark"] as const) {
      const ui = { appearance, colorMode };
      const plain = resolveTheme(ui);
      const dry = resolveTheme(ui, "", null, { ...seed, intensity: 0 });
      expect(dry.paperEdge).toBe(plain.paperEdge);
      expect(dry.paperEnd).toBe(plain.paperEnd);
      const wet = resolveTheme(ui, "", null, seed);
      expect(wet.accent).toBe(dry.accent);
      expect(wet.paperEdge).not.toBe(dry.paperEdge);
      expect(wet.paperEnd).not.toBe(wet.paperEdge);
      for (let hue = 0; hue < 360; hue += 15)
        for (const saturation of [0, 50, 100])
          for (const intensity of [0, 35, 100]) {
            const t = resolveTheme(ui, "", null, {
              hue,
              saturation,
              intensity,
            });
            expect(
              paletteContrastGates(`${colorMode} ${hue}`, t).filter(
                (g) => contrastRatio(g.fg, g.bg) < g.min,
              ),
            ).toEqual([]);
          }
    }
});
