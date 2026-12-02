import { expect, test } from "bun:test";
import { historyWrites, newSpaceWrites, readRaw, spaceNameWrites } from "../../src/domains/sync/lib/optionalUploads";

const visit = { url: "https://public.example/news", at: 123456, title: "News" };
const newId = async () => "new_________";
const known = { id: "old_________", histUri: visit.url, title: "Their title", visits: [{ date: 100000, type: 2 }], extra: 42 };

test("history appends a PRTime visit without replacing the remote ID, title or unknown fields; replay does nothing", async () => {
  const [r] = await historyWrites([visit], [readRaw(known.id, JSON.stringify(known))], newId, visit.at);
  expect(r?.fields).toEqual({ ...known, visits: [...known.visits, { date: 123456000, type: 1 }] });
  expect(await historyWrites([visit], [r!], newId, visit.at)).toEqual([]);
});

test("history sends no private, non-web, local, credential or token URL", async () => {
  const unsafe = ["file:///etc", "about:privatebrowsing", "javascript:void(0)", "https://a.example/?code=secret", "https://a.example/#secret", "https://foo:bar@a.example", "http://localhost/", "http://192.168.0.1/", "http://some.local/", "https://accounts.firefox.com/connect"];
  expect(await historyWrites([...unsafe.map(url => ({ ...visit, url })), { ...visit, private: true }, { ...visit, panel: true }], [], newId, visit.at)).toEqual([]);
  expect(await historyWrites([visit], [], newId, visit.at)).toEqual([{ id: "new_________", fields: { id: "new_________", histUri: visit.url, title: "News", visits: [{ date: 123456000, type: 1 }] } }]);
});

test("history never overwrites an unrelated GUID, a tombstone or an ambiguous URL", async () => {
  const tombstone = readRaw("new_________", '{"id":"new_________","deleted":true}');
  await expect(historyWrites([visit], [tombstone], newId, visit.at)).rejects.toThrow(/collision/);
  const old = readRaw(known.id, JSON.stringify(known));
  expect(await historyWrites([visit], [old, old], newId, visit.at)).toEqual([]);
  expect(() => readRaw("wrong", JSON.stringify(known))).toThrow();
});

test("new Space skips remote name collisions, dangling layout IDs, tombstones and previously linked Spaces", async () => {
  const remote = [
    { id: "x", fields: { kind: "space", data: { uuid: "x", name: "Work" } } },
    { id: "gone", fields: { deleted: true } },
    { id: "layout", fields: { kind: "layout", data: { spaces: ["reserved"] } } },
  ];
  const run = (name: string, uuid: string, bindings = {}) => newSpaceWrites([{ id: "workspace-2", name }], bindings, {}, remote, [], async () => uuid);
  for (const uuid of ["x", "gone", "layout", "reserved"]) expect((await run("New", uuid)).creates).toEqual([]);
  expect((await run("Work", "new")).creates).toEqual([]);
  expect((await run("New", "new", { x: "workspace-2" })).creates).toEqual([]);
});

test("Zen patches only an unambiguously bound space name; unrelated and opaque fields survive", () => {
  const baseline = [{ uuid: "uuid", name: "Before", children: [] }];
  const local = [{ id: "local", name: "After" }, { id: "other", name: "Private" }];
  const fields = { id: "uuid", kind: "space", future: true, data: { name: "Before", children: ["foreign"], theme: 7 } };
  const run = (bindings: Record<string, string>, raw: typeof fields) => spaceNameWrites(baseline, bindings, local, [{ id: "uuid", fields: raw }]);
  expect(run({ uuid: "local" }, fields)).toEqual([{ id: "uuid", fields: { ...fields, data: { ...fields.data, name: "After" } } }]);
  expect(run({}, fields)).toEqual([]);
  expect(run({ uuid: "local", duplicate: "local" }, fields)).toEqual([]);
  expect(run({ uuid: "local" }, { ...fields, kind: "layout" })).toEqual([]);
  expect(run({ uuid: "local" }, { ...fields, data: { ...fields.data, name: "Remote rename" } })).toEqual([]);
});
