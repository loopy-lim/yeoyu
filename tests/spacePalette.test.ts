import { expect, test } from "bun:test";
import {
  hueOffsets,
  movePalettePoint,
  palettePoint,
  readSpacePalettes,
} from "../src/domains/workspaces/lib/spacePalette";
import {
  defaultUiPreferences,
  reduceUiPreferences,
  loadUiPreferences,
  saveUiPreferences,
} from "../src/domains/settings/lib/uiPreferences";
import {
  contrastRatio,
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
