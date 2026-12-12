import type { BookmarkFolder } from "@generated/types";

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
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const parent = movingId ? byId.get(movingId)?.parentFolderId : undefined;
  const labels = new Set<string>();
  return folders.flatMap(folder => {
    if (folder.id === parent) return [];
    const chain = folderPath(byId, folder.id);
    if (!chain.length || chain.some(item => item.id === movingId)) return [];
    const base = chain.map(item => item.title).join(" / ");
    let path = base;
    for (let index = 2; labels.has(path); index++) path = `${base} (${index})`;
    labels.add(path);
    return [{ id: folder.id, path }];
  });
}
