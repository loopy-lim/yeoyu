import type { BookmarkFolder } from "@/shared/core/types";

function folderPath(byId: ReadonlyMap<string, BookmarkFolder>, id: string) {
  const path: BookmarkFolder[] = [];
  const seen = new Set<string>();
  while (id) {
    const folder = byId.get(id);
    if (!folder || seen.has(id)) return [];
    seen.add(id);
    path.push(folder);
    id = folder.parentFolderId ?? "";
  }
  return path.reverse();
}

export function expandFolderPath(current: ReadonlySet<string>, folders: readonly BookmarkFolder[], id: string) {
  const path = folderPath(new Map(folders.map(folder => [folder.id, folder])), id);
  return new Set([...current, ...path.map(folder => folder.id)]);
}

export function folderDestinations(folders: readonly BookmarkFolder[], movingId?: string) {
  const parent = folders.find(folder => folder.id === movingId)?.parentFolderId;
  const children = new Map<string, BookmarkFolder[]>();
  for (const folder of folders) {
    const key = folder.parentFolderId ?? "";
    const siblings = children.get(key);
    if (siblings) siblings.push(folder);
    else children.set(key, [folder]);
  }
  const labels = new Set<string>();
  const result: { id: string; path: string }[] = [];
  const stack = (children.get("") ?? []).map(folder => ({ folder, prefix: "" })).reverse();
  const seen = new Set<string>();
  while (stack.length) {
    const { folder, prefix } = stack.pop()!;
    if (folder.id === movingId || seen.has(folder.id)) continue;
    seen.add(folder.id);
    const base = prefix + folder.title;
    let path = base;
    for (let index = 2; labels.has(path); index++) path = `${base} (${index})`;
    labels.add(path);
    if (folder.id !== parent) result.push({ id: folder.id, path });
    for (const child of (children.get(folder.id) ?? []).reverse()) {
      stack.push({ folder: child, prefix: `${path} / ` });
    }
  }
  return result;
}
