import type { BookmarkFolder } from "@generated/types";

export function folderDestinations(folders: readonly BookmarkFolder[], movingId?: string) {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const parent = movingId ? byId.get(movingId)?.parentFolderId : undefined;
  const labels = new Set<string>();
  return folders.flatMap(folder => {
    if (folder.id === parent) return [];
    const names: string[] = [];
    const seen = new Set<string>();
    let current = folder;
    for (;;) {
      if (current.id === movingId || seen.has(current.id)) return [];
      seen.add(current.id);
      names.push(current.title);
      if (!current.parentFolderId) break;
      const next = byId.get(current.parentFolderId);
      if (!next) return [];
      current = next;
    }
    const base = names.reverse().join(" / ");
    let path = base;
    for (let index = 2; labels.has(path); index++) path = `${base} (${index})`;
    labels.add(path);
    return [{ id: folder.id, path }];
  });
}
