import { expect, test } from "bun:test";
import { SyncStore } from "../../src/domains/sync/lib/syncStore";
import type { BookmarkRecord } from "../../src/domains/sync/lib/bookmarkTree";
import type { LocalBookmarkSnapshot } from "../../src/domains/sync/lib/model";
import type { LocalApplyOp } from "../../src/domains/sync/lib/outbound";

const folder = (id: string, parentid: string, title: string, children: string[] = []): BookmarkRecord => ({ id, type: "folder", parentid, title, children });
const bookmark = (id: string, parentid: string): BookmarkRecord => ({ id, type: "bookmark", parentid, title: "same", bmkUri: "https://example.com" });

function receiver(snapshot: LocalBookmarkSnapshot = { bookmarkFolders: [], bookmarks: [] }) {
  const store = new SyncStore();
  const applied: LocalApplyOp[] = [];
  store.setLocalAdapter({
    getLocalSnapshot: () => snapshot,
    async applyIncoming(ops) {
      applied.push(...ops);
      for (const op of ops) {
        if ((op.kind === "upsertFolder" || op.kind === "upsertBookmark") && !op.localId && op.guid) {
          store.assignRemoteGuid(`L:${op.guid}`, op.guid);
        }
      }
    },
  });
  return { applied, receive: (payloads: BookmarkRecord[]) => store["mergeIncoming"](payloads.map(payload => ({ guid: String(payload.id), payload, modifiedSeconds: 1 })), 0) };
}

test("shuffled receive binds ancestors before children; stale child lists never steal or move an item", async () => {
  const { receive, applied } = receiver();
  await receive([bookmark("leaf", "grandchild"), folder("grandchild", "child", "C", ["leaf"]), folder("child", "parent", "B", ["grandchild"]), folder("parent", "mobile", "A", ["leaf", "child"]), folder("other", "menu", "A"), bookmark("foreign", "other"), folder("cycle1", "cycle2", "A"), folder("cycle2", "cycle1", "B")]);
  expect(applied).toEqual([
    { kind: "upsertFolder", localId: null, guid: "parent", title: "A", parentFolderId: "" },
    { kind: "upsertFolder", localId: null, guid: "child", title: "B", parentFolderId: "L:parent" },
    { kind: "upsertFolder", localId: null, guid: "grandchild", title: "C", parentFolderId: "L:child" },
    { kind: "upsertBookmark", localId: null, guid: "leaf", title: "same", url: "https://example.com", folderId: "L:grandchild" },
    { kind: "reorderInFolder", folderId: "L:grandchild", orderedLocalIds: ["L:leaf"] },
  ]);
  applied.length = 0;
  await receive([folder("child", "other", "B"), bookmark("leaf", "grandchild")]);
  expect(applied).toEqual([]);
});

test("same-name siblings reconnect by distinct descendants, never array position", async () => {
  const { receive, applied } = receiver({
    bookmarkFolders: [{ id: "ly", title: "same" }, { id: "lx", title: "same" }],
    bookmarks: ["x", "y"].map(s => ({ id: `link:${s}`, title: s, url: "https://example.com", folderId: `l${s}` })),
  });
  await receive([folder("x", "mobile", "same"), folder("y", "mobile", "same"), { ...bookmark("u", "x"), title: "x" }, { ...bookmark("v", "y"), title: "y" }]);
  expect(applied.flatMap(op => op.kind === "upsertFolder" ? [[op.guid, op.localId]] : [])).toEqual([["x", "lx"], ["y", "ly"]]);
  const ambiguous = receiver({ bookmarkFolders: [{ id: "one", title: "same" }], bookmarks: [] });
  await expect(ambiguous.receive([folder("x", "mobile", "same"), folder("y", "mobile", "same")])).rejects.toThrow("Ambiguous");
  expect(ambiguous.applied).toEqual([]);
});

test("nested tombstones delete descendants before native parent removal promotes anything", async () => {
  const { receive, applied } = receiver();
  await receive([folder("p", "mobile", "P"), folder("c", "p", "C"), bookmark("b", "c")]);
  applied.length = 0;
  await receive(["p", "c", "b"].map(id => ({ id, deleted: true })));
  expect(applied.map(op => "localId" in op && op.localId)).toEqual(["L:b", "L:c", "L:p"]);
});

test("reconnect binds duplicate titles and URLs by parent before the first upsert", async () => {
  const { receive, applied } = receiver({
    bookmarkFolders: [{ id: "ly", title: "same", parentFolderId: "lb" }, { id: "lx", title: "same", parentFolderId: "la" }, { id: "lb", title: "B" }, { id: "la", title: "A" }],
    bookmarks: ["x", "y"].map(s => ({ id: `link:${s}`, title: "same", url: "https://example.com", folderId: `l${s}` })),
  });
  await receive([bookmark("u", "x"), bookmark("v", "y"), folder("x", "a", "same"), folder("y", "b", "same"), folder("a", "mobile", "A"), folder("b", "mobile", "B")]);
  expect(applied.flatMap(op => op.kind === "upsertBookmark" || op.kind === "upsertFolder" ? [[op.guid, op.localId]] : [])).toEqual([["a", "la"], ["b", "lb"], ["x", "lx"], ["y", "ly"], ["u", "link:x"], ["v", "link:y"]]);
});
