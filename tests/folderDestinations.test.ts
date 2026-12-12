import { expect, test } from "bun:test";
import { expandFolderPath, folderDestinations } from "../src/domains/workspaces/lib/folderDestinations";

const folders = [
  { id: "a", title: "Work" },
  { id: "x", title: "Notes", parentFolderId: "a" },
  { id: "y", title: "2026", parentFolderId: "x" },
  { id: "b", title: "Personal" },
  { id: "z", title: "Notes", parentFolderId: "b" },
];

test("revealing a destination opens collapsed ancestors even if the child is already expanded", () => {
  const current = new Set(["y", "b"]);
  expect(expandFolderPath(current, folders, "y")).toEqual(new Set(["a", "x", "y", "b"]));
  expect(current).toEqual(new Set(["y", "b"]));
  expect(expandFolderPath(current, folders, "missing")).toEqual(current);
  expect(expandFolderPath(current, [{ id: "a", title: "Bad", parentFolderId: "a" }], "a")).toEqual(current);
});

test("move destinations follow the tree after reparenting older folders", () => {
  const reordered = [folders[2]!, folders[0]!, folders[4]!, folders[3]!, folders[1]!];
  expect(folderDestinations(reordered).map(item => item.id)).toEqual(["a", "x", "y", "b", "z"]);
});

test("a move excludes the current parent, itself and all descendants", () => {
  expect(folderDestinations(folders, "x")).toEqual([
    { id: "b", path: "Personal" },
    { id: "z", path: "Personal / Notes" },
  ]);
  expect(folderDestinations(folders, "a").map(item => item.id)).toEqual(["b", "z"]);
});

test("paths distinguish identical names and cannot traverse a disconnected cycle", () => {
  const choices = folderDestinations([
    ...folders,
    { id: "z2", title: "Notes", parentFolderId: "b" },
    { id: "loop", title: "Bad", parentFolderId: "loop" },
  ]);
  expect(choices).toHaveLength(6);
  expect(new Set(choices.map(item => item.path)).size).toBe(6);
  expect(choices.find(item => item.id === "y")?.path).toBe("Work / Notes / 2026");
});
