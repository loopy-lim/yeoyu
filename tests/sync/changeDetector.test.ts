import { describe, expect, test } from "bun:test";
import { diffBookmarks, outboundBookmarkChanges } from "../../src/domains/sync/lib/changeDetector";
import type { LocalBookmarkSnapshot } from "../../src/domains/sync/lib/model";

const empty: LocalBookmarkSnapshot = { bookmarks: [], bookmarkFolders: [] };

function snap(
  bookmarks: LocalBookmarkSnapshot["bookmarks"] = [],
  bookmarkFolders: LocalBookmarkSnapshot["bookmarkFolders"] = []
): LocalBookmarkSnapshot {
  return { bookmarks, bookmarkFolders };
}

describe("diffBookmarks", () => {
  test("receipts do not echo but a surviving child's promoted parent still uploads", () => {
    const page = { id: "p", title: "Page", url: "https://example.com" };
    const folder = { id: "nested", title: "Nested" };
    const before = snap([{ ...page, folderId: "deleted" }], [{ id: "deleted", title: "Gone" }, { ...folder, parentFolderId: "deleted" }]);
    const after = snap([page], [folder]);
    expect(outboundBookmarkChanges(empty, before, true)).toEqual({ changed: [], deleted: [] });
    expect(outboundBookmarkChanges(before, after, true)).toEqual({ changed: ["p", "nested"], deleted: [] });
    expect(outboundBookmarkChanges(after, snap([], [folder]))).toEqual({ changed: [], deleted: ["p"] });
  });

  test("empty snapshots", () => {
    expect(diffBookmarks(empty, empty)).toEqual({
      created: [],
      updated: [],
      deleted: [],
      foldersCreated: [],
      foldersRenamed: [],
      foldersDeleted: [],
    });
  });

  test("bookmark create", () => {
    const prev = snap();
    const next = snap([{ id: "b1", title: "A", url: "https://a" }]);
    expect(diffBookmarks(prev, next).created).toEqual(["b1"]);
  });

  test("bookmark delete", () => {
    const prev = snap([{ id: "b1", title: "A", url: "https://a" }]);
    const next = snap();
    expect(diffBookmarks(prev, next).deleted).toEqual(["b1"]);
  });

  test("bookmark title/url/folder update", () => {
    const base = { id: "b1", title: "A", url: "https://a", folderId: "" };
    expect(diffBookmarks(snap([base]), snap([{ ...base, title: "B" }])).updated).toEqual([
      "b1",
    ]);
    expect(diffBookmarks(snap([base]), snap([{ ...base, url: "https://b" }])).updated).toEqual([
      "b1",
    ]);
    expect(
      diffBookmarks(snap([base]), snap([{ ...base, folderId: "f1" }])).updated
    ).toEqual(["b1"]);
    expect(
      diffBookmarks(snap([base]), snap([{ ...base, folderId: undefined }])).updated
    ).toEqual([]);
  });

  test("folder create, rename, delete", () => {
    const prev = snap([], [{ id: "f1", title: "Work" }]);
    const next = snap(
      [],
      [
        { id: "f1", title: "Research" },
        { id: "f2", title: "Personal" },
      ]
    );
    const diff = diffBookmarks(prev, next);
    expect(diff.foldersRenamed).toEqual(["f1"]);
    expect(diff.foldersCreated).toEqual(["f2"]);

    const gone = snap([], []);
    expect(diffBookmarks(prev, gone).foldersDeleted).toEqual(["f1"]);
  });
});
