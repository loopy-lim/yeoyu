const controls = ["back", "forward", "reload", "address", "extensions", "split"] as const;
export type ToolbarControl = typeof controls[number];
export type ToolbarLayout = readonly { id: ToolbarControl; visible: boolean }[];

export const defaultToolbar: ToolbarLayout = controls.map((id) => ({ id, visible: true }));
export const minimalToolbar: ToolbarLayout = controls.map((id) => ({
  id, visible: id === "back" || id === "address",
}));

export function readToolbar(value: unknown): ToolbarLayout {
  if (!Array.isArray(value) || value.length !== controls.length) return defaultToolbar;
  const remaining = new Set<ToolbarControl>(controls);
  for (const item of value) {
    if (typeof item?.visible !== "boolean" || !remaining.delete(item.id)) return defaultToolbar;
  }
  return value;
}
