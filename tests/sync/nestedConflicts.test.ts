import { expect, test } from "bun:test";
import { SyncStore } from "../../src/domains/sync/lib/syncStore";
import { ackSuccess, assignGuidMapping, buildUploadSet, deserializeOutbound, GuidPool, markDeleted, markDirty, noteRemoteRecord, serializeOutbound } from "../../src/domains/sync/lib/outbound";
import type { BookmarkRecord } from "../../src/domains/sync/lib/bookmarkTree";
import type { LocalBookmarkSnapshot } from "../../src/domains/sync/lib/model";

const folder = (id: string, parentid: string, title = id, children: string[] = []): BookmarkRecord => ({ id, parentid, title, children, type: "folder" });
const local = (id: string, parentFolderId = "", workspaceId = "one", title = id) => ({ id, parentFolderId, workspaceId, title });
const pool = new GuidPool({ randomB64: async () => { throw Error("Unexpected GUID issuance"); } });

function fixture(snapshot: LocalBookmarkSnapshot) {
  const store = new SyncStore();
  const state = store["outbound"];
  store.setLocalAdapter({ getLocalSnapshot: () => snapshot, async applyIncoming(ops) {
    for (const op of ops) {
      if (op.kind === "upsertFolder") {
        const id = op.localId ?? `new:${op.guid}`;
        for (let p = op.parentFolderId; p; p = snapshot.bookmarkFolders.find(f => f.id === p)?.parentFolderId ?? "") {
          if (p === id) throw Error("Native would reject cyclic move");
        }
        const existing = snapshot.bookmarkFolders.find(f => f.id === id);
        if (existing) Object.assign(existing, { title: op.title, parentFolderId: op.parentFolderId });
        else snapshot.bookmarkFolders.push(local(id, op.parentFolderId, "one", op.title));
        if (!op.localId) assignGuidMapping(store["outbound"], id, op.guid!);
      } else if (op.kind === "deleteFolder") {
        snapshot.bookmarkFolders = snapshot.bookmarkFolders.filter(f => f.id !== op.localId);
        for (const f of snapshot.bookmarkFolders) if (f.parentFolderId === op.localId) {
          f.parentFolderId = "";
          markDirty(store["outbound"], f.id, 30_000);
        }
      } else if (op.kind === "upsertBookmark" && !op.localId) throw Error("Unexpected duplicate bookmark");
    }
  } });
  const seed = (id: string, parent = "mobile", children: string[] = []) => {
    assignGuidMapping(state, id, id);
    noteRemoteRecord(state, id, folder(id, parent, id, children), 1);
  };
  const receive = (seconds: number, ...records: BookmarkRecord[]) => store["mergeIncoming"](records.map(payload => ({ guid: String(payload.id), modifiedSeconds: seconds, payload })), 0);
  const batch = () => buildUploadSet(store["outbound"], snapshot, { pool });
  const reload = () => { store["outbound"] = deserializeOutbound(serializeOutbound(store["outbound"]))!; };
  return { state, seed, receive, batch, reload, snapshot };
}

test("opposite folder moves preserve the newer edge and remote title, then upload one acyclic tree", async () => {
  const f = fixture({ bookmarkFolders: [local("a"), local("b", "a")], bookmarks: [] });
  f.seed("a"); f.seed("b"); markDirty(f.state, "b", 30_000);
  for (let attempt = 0; attempt < 2; attempt++) await f.receive(20, folder("a", "b", "renamed"), folder("b", "mobile", "b", ["a"]));
  const records = await f.batch();
  expect(records.find(r => r.guid === "a")?.cleartext).toMatchObject({ title: "renamed", parentid: "mobile", children: [] });
  expect(records.some(r => r.guid === "b")).toBe(false);
  ackSuccess(f.state, ["a"], 40_000, records);
  const next = await f.batch();
  expect(next.find(r => r.guid === "b")?.cleartext.parentid).toBe("a");
  expect(next.find(r => r.guid === "b")?.cleartext.children).toEqual([]);
  ackSuccess(f.state, next.map(r => r.guid), 50_000, next);
  const settled = await f.batch();
  expect(settled.find(r => r.guid === "a")?.cleartext.children).toEqual(["b"]);
  ackSuccess(f.state, settled.map(r => r.guid), 60_000, settled);
  expect(await f.batch()).toEqual([]);
});

test("crossed reversals cannot close a children cycle while old edges await ACK", async () => {
  const f = fixture({ bookmarkFolders: [local("a", "d"), local("b", "c"), local("c"), local("d")], bookmarks: [] });
  f.seed("a", "mobile", ["c"]); f.seed("b", "mobile", ["d"]); f.seed("c", "a"); f.seed("d", "b");
  for (const id of ["a", "b", "c", "d"]) markDirty(f.state, id, 10);
  const first = await f.batch();
  expect(first.filter(r => r.guid === "c" || r.guid === "d").flatMap(r => r.cleartext.children)).toHaveLength(1);
  ackSuccess(f.state, ["c", "d"], 20, first);
  for (let stage = 0; stage < 2; stage++) {
    const records = await f.batch();
    ackSuccess(f.state, records.map(r => r.guid), 30 + stage, records);
  }
  expect(f.state.remoteRaw.c?.cleartext.children).toEqual(["b"]);
  expect(f.state.remoteRaw.d?.cleartext.children).toEqual(["a"]);
  expect(await f.batch()).toEqual([]);
});

test("the same opposing moves received by the other client keep the same newer edge", async () => {
  const f = fixture({ bookmarkFolders: [local("a", "b", "one", "renamed"), local("b")], bookmarks: [] });
  f.seed("a"); f.seed("b"); markDirty(f.state, "a", 20_000);
  await f.receive(30, folder("b", "a"));
  expect(f.snapshot.bookmarkFolders.map(row => [row.id, row.title, row.parentFolderId])).toEqual([["a", "renamed", ""], ["b", "b", "a"]]);
  const records = await f.batch();
  expect(records.find(r => r.guid === "a")?.cleartext).toMatchObject({ title: "renamed", parentid: "mobile", children: ["b"] });
  ackSuccess(f.state, records.map(r => r.guid), 40_000, records);
  expect(await f.batch()).toEqual([]);
});

test("a protected moved subtree never blocks an unrelated write or validates its own tombstone", async () => {
  const f = fixture({ bookmarkFolders: [local("c"), local("other")], bookmarks: [] });
  f.seed("p", "mobile", ["c"]); f.seed("c", "menu", ["unknown"]); f.seed("other");
  markDeleted(f.state, "p", 30_000); markDirty(f.state, "other", 30_000);
  expect((await f.batch()).map(r => r.guid)).toEqual(["mobile", "other", "p"]);
  f.snapshot.bookmarkFolders = [local("other")];
  markDeleted(f.state, "c", 40_000);
  expect((await f.batch()).map(r => r.guid)).not.toContain("c");
});

for (const partialAck of [true, false]) test(`later child tombstone deletes promoted child with its original GUID (partial ack: ${partialAck})`, async () => {
  const f = fixture({ bookmarkFolders: [local("gp"), local("gc", "gp")], bookmarks: [] });
  f.seed("gp", "mobile", ["gc"]); f.seed("gc", "gp");
  if (partialAck) {
    f.snapshot.bookmarkFolders = [local("gc")]; markDeleted(f.state, "gp", 20_000); markDirty(f.state, "gc", 30_000);
    ackSuccess(f.state, ["gp"], 40_000, await f.batch());
  } else await f.receive(20, { id: "gp", deleted: true });
  f.reload();
  await f.receive(60, { id: "gc", deleted: true });
  expect(f.snapshot.bookmarkFolders).toEqual([]);
  expect(await f.batch()).toEqual([]);
});

test("ambiguous reconnect groups hold both sides across retry without blocking distinct records", async () => {
  const links = ["one", "two"].map(id => ({ id: `url:${id}`, workspaceId: id, title: "same", url: "https://example.org" }));
  const f = fixture({ bookmarkFolders: [local("x", "", "one", "Work"), local("y", "", "two", "Work"), local("safe")], bookmarks: links });
  const records = [folder("remote", "mobile", "Work"), folder("nested", "remote"), folder("safe", "mobile"), { id: "link", parentid: "mobile", type: "bookmark", title: "same", bmkUri: links[0]!.url }, folder("mobile", "places", "mobile", ["remote", "link", "safe"])];
  await f.receive(20, ...records);
  expect(f.state.guidByLocalId).toEqual({ safe: "safe" });
  markDirty(f.state, "safe", 30_000);
  expect((await f.batch()).map(r => r.guid)).toEqual(["safe"]);
  f.reload();
  await f.receive(20, ...records);
  expect((await f.batch()).map(r => r.guid)).toEqual(["safe"]);
  expect(f.snapshot.bookmarkFolders.map(x => x.id)).toEqual(["x", "y", "safe"]);
});

test("matching reconnect siblings can sync while an edited subtree stays unbound", async () => {
  const f = fixture({ bookmarkFolders: [local("lx", "", "one", "Work"), local("ly", "", "one", "Work"), local("edited", "lx"), local("same", "ly")], bookmarks: [] });
  const records = [folder("x", "mobile", "Work", ["old"]), folder("old", "x"), folder("y", "mobile", "Work", ["same"]), folder("same", "y"), folder("mobile", "places", "mobile", ["x", "y"])];
  await f.receive(1, ...records);
  expect(f.state.guidByLocalId).toEqual({ ly: "y", same: "same" });
  f.reload();
  await f.receive(1, ...records);
  expect(await f.batch()).toEqual([]);
  expect(f.snapshot.bookmarkFolders.map(row => row.id)).toEqual(["lx", "ly", "edited", "same"]);
});

test("shared Firefox root cannot transfer a bound folder between Spaces", async () => {
  const f = fixture({ bookmarkFolders: [local("a"), local("b", "", "two"), local("safe")], bookmarks: [] });
  for (const id of ["a", "b", "safe"]) f.seed(id);
  await f.receive(20, folder("b", "a"), folder("a", "mobile", "a", ["b"]), folder("safe", "mobile", "updated"));
  expect(f.snapshot.bookmarkFolders.find(x => x.id === "b")?.parentFolderId).toBe("");
  expect(f.snapshot.bookmarkFolders.find(x => x.id === "safe")?.title).toBe("updated");
  expect((await f.batch()).some(r => r.guid === "a" || r.guid === "b" || (r.cleartext.children as string[] | undefined)?.includes("b"))).toBe(false);
});
