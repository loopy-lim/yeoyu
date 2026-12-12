export function indexChildren<T>(items: Iterable<T>, parentOf: (item: T) => string | undefined) {
  const children = new Map<string, T[]>();
  for (const item of items) {
    const parent = parentOf(item);
    if (parent === undefined) continue;
    const siblings = children.get(parent);
    if (siblings) siblings.push(item);
    else children.set(parent, [item]);
  }
  return children;
}

export function rootedItems<T>(children: Map<string, T[]>, root: string, containerId: (item: T) => string | undefined) {
  const items = [...(children.get(root) ?? [])];
  const seen = new Set([root]);
  for (const item of items) {
    const id = containerId(item);
    if (id === undefined) continue;
    if (seen.has(id)) throw new Error("Invalid bookmark folder hierarchy");
    seen.add(id);
    for (const child of children.get(id) ?? []) items.push(child);
  }
  return items;
}
