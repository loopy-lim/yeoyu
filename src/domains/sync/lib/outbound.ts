// Outbound (send) state layer for Firefox Sync bookmarks — pure logic, no
// network. Owns:
//   - local id ↔ sync GUID mapping
//   - dirty tracking (the upload backlog) + pending tombstones
//   - the last received cleartext per GUID (unknown-field preservation and
//     LWW material)
//   - upload record assembly (cleartext only — encryption is T-1/T-3's job)
// Wire semantics follow research-upload.md §2 (schema) and §5 (GUIDs) and
// PLAN.md D1–D5/D10; resolveValueConflict implements PLAN.md §2 (the AC-5
// yardstick). Persistence flows through the sync-outbound-v1.json channel
// (platform loadOutbound/saveOutbound/clearOutbound), wired by T-3/T-4.

import { indexChildren, rootedItems } from "./bookmarkHierarchy";
import { decodeBase64Url, encodeBase64Url } from "./base64";
import {
  LocalBookmark,
  LocalBookmarkFolder,
  LocalBookmarkSnapshot,
  ROOT_GUIDS,
  SyncTree,
  WIRE_ROOT_GUIDS,
} from "./model";
import {
  emptySpacesBindings,
  parseSpacesBindings,
  type SpacesBindings,
} from "./spacesApply";

// ---------------------------------------------------------------------------
// Constants

/** Wire ids that must never be issued as a record GUID: the places root
 *  (uploading it makes Firefox/Zen delete it server-side), the four
 *  user-content root short ids, other special engine ids, and the 12-char
 *  Places root GUIDs a random draw could theoretically alias. */
export const RESERVED_GUIDS: ReadonlySet<string> = new Set([
  "places",
  "menu",
  "toolbar",
  "unfiled",
  "mobile",
  "pinned",
  "readinglist",
  "root________",
  ROOT_GUIDS.menu,
  ROOT_GUIDS.toolbar,
  ROOT_GUIDS.unfiled,
  ROOT_GUIDS.mobile,
]);

/** Earliest sane bookmark dateAdded: Date.UTC(1993, 0, 23). */
export const EARLIEST_DATE_ADDED_MS = 727747200000;

/** Wire short id of the root our uploads live under (PLAN D1). */
export const MOBILE_ROOT_ID = "mobile";
/** Conceptual parent of every user-content root, as uploaded by a-s/Firefox. */
export const PLACES_PARENT_ID = "places";

const READ_ONLY_ROOTS = new Set<string>([WIRE_ROOT_GUIDS.menu, WIRE_ROOT_GUIDS.toolbar, WIRE_ROOT_GUIDS.unfiled, ROOT_GUIDS.menu, ROOT_GUIDS.toolbar, ROOT_GUIDS.unfiled]);

export const FOLDER_SORTINDEX = 1000000;
export const BOOKMARK_SORTINDEX = 0;

const GUID_BYTES = 9;
const GUID_CHARS = 12;
/** secureRandomB64 hard max; 1024 bytes ≈ 113 GUIDs per refill. */
const POOL_REFILL_BYTES = 1024;

// ---------------------------------------------------------------------------
// State + persistence shape

export interface RemoteRawEntry {
  /** Received cleartext verbatim (unknown fields preserved for re-upload). */
  cleartext: Record<string, unknown>;
  /** Server modified (ms) of the record the cleartext came from. */
  modifiedMs: number;
}

export interface OutboundState {
  version: 1;
  guidByLocalId: Record<string, string>;
  localIdByGuid: Record<string, string>;
  dirty: Record<string, { changedAtMs: number }>;
  pendingDeletes: Record<string, { guid: string; changedAtMs: number }>;
  remoteRaw: Record<string, RemoteRawEntry>;
  /** Engine identity from meta/global — the bookmarks engine syncID we
   *  declared/adopted, plus the meta collection modified we observed at the
   *  last handshake (lets idle syncs skip re-fetching meta). A syncID
   *  change on a later sync means the server reset the engine and all
   *  local sync state must be rebuilt. Absent until the first meta/global
   *  handshake completes. */
  engine?: { bookmarksSyncId: string; metaModifiedSeconds: number | null };
  /** This install's device identity for the tabs/clients collections: the
   *  shared BSO id both records are written under (other clients render
   *  the device list from "clients" and look tabs up by the same id).
   *  Absent until the first tab upload; cleared on disconnect so a fresh
   *  login gets a fresh device. */
  client?: { id: string; name: string };
  /** Zen Spaces remote→local id bindings (receive materialization). */
  spacesBindings?: SpacesBindings;
  localSpaceUuids?: Record<string, string>;
  removedMobileParents?: string[];
  bookmarkHolds?: { local: string[]; remote: string[] };
  retryUpload?: boolean;
}

export function emptyOutboundState(): OutboundState {
  return {
    version: 1,
    guidByLocalId: {},
    localIdByGuid: {},
    dirty: {},
    pendingDeletes: {},
    remoteRaw: {},
    spacesBindings: emptySpacesBindings(),
  };
}

export function serializeOutbound(state: OutboundState): string {
  return JSON.stringify(state);
}

/** Defensive reader in the readPersistedTree tradition: junk never crashes
 *  the store, a structurally invalid payload is discarded wholesale (null),
 *  individually malformed entries are dropped so one bad key cannot wipe the
 *  whole upload backlog. */
export function deserializeOutbound(json: string | null): OutboundState | null {
  if (!json) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const raw = parsed as Partial<OutboundState>;
  if (raw.version !== 1) return null;

  const state = emptyOutboundState();
  const guidByLocalId = stringMap(raw.guidByLocalId);
  if (guidByLocalId === null) return null;
  const localIdByGuid = stringMap(raw.localIdByGuid);
  if (localIdByGuid === null) return null;

  if (raw.dirty !== undefined) {
    if (typeof raw.dirty !== "object" || raw.dirty === null) return null;
    for (const [localId, entry] of Object.entries(raw.dirty)) {
      const changedAtMs = (entry as { changedAtMs?: unknown } | null)?.changedAtMs;
      if (typeof changedAtMs === "number" && Number.isFinite(changedAtMs)) {
        state.dirty[localId] = { changedAtMs };
      }
    }
  }
  if (raw.pendingDeletes !== undefined) {
    if (typeof raw.pendingDeletes !== "object" || raw.pendingDeletes === null) return null;
    for (const [localId, entry] of Object.entries(raw.pendingDeletes)) {
      const guid = (entry as { guid?: unknown } | null)?.guid;
      const changedAtMs = (entry as { changedAtMs?: unknown } | null)?.changedAtMs;
      if (typeof guid === "string" && typeof changedAtMs === "number" && Number.isFinite(changedAtMs)) {
        state.pendingDeletes[localId] = { guid, changedAtMs };
      }
    }
  }
  if (raw.remoteRaw !== undefined) {
    if (typeof raw.remoteRaw !== "object" || raw.remoteRaw === null) return null;
    for (const [guid, entry] of Object.entries(raw.remoteRaw)) {
      const cleartext = (entry as { cleartext?: unknown } | null)?.cleartext;
      const modifiedMs = (entry as { modifiedMs?: unknown } | null)?.modifiedMs;
      if (
        typeof cleartext === "object" && cleartext !== null &&
        typeof modifiedMs === "number" && Number.isFinite(modifiedMs)
      ) {
        state.remoteRaw[guid] = { cleartext: cleartext as Record<string, unknown>, modifiedMs };
      }
    }
  }
  if (raw.engine !== undefined) {
    const engine = raw.engine as {
      bookmarksSyncId?: unknown;
      metaModifiedSeconds?: unknown;
    } | null;
    if (
      typeof engine?.bookmarksSyncId === "string" &&
      engine.bookmarksSyncId.length > 0
    ) {
      state.engine = {
        bookmarksSyncId: engine.bookmarksSyncId,
        metaModifiedSeconds:
          typeof engine.metaModifiedSeconds === "number" &&
          Number.isFinite(engine.metaModifiedSeconds)
            ? engine.metaModifiedSeconds
            : null,
      };
    }
  }
  if (raw.client !== undefined) {
    const client = raw.client as { id?: unknown; name?: unknown } | null;
    if (typeof client?.id === "string" && client.id.length > 0) {
      state.client = {
        id: client.id,
        name: typeof client.name === "string" && client.name.length > 0 ? client.name : "yeoyu",
      };
    }
  }
  if (raw.retryUpload === true) state.retryUpload = true;
  if (Array.isArray(raw.removedMobileParents)) state.removedMobileParents = raw.removedMobileParents.filter((id): id is string => typeof id === "string" && !RESERVED_GUIDS.has(id));
  if (raw.bookmarkHolds) {
    const { local, remote } = raw.bookmarkHolds;
    if (!Array.isArray(local) || !Array.isArray(remote) || !local.every(id => typeof id === "string") || !remote.every(id => typeof id === "string" && !RESERVED_GUIDS.has(id))) return null;
    state.bookmarkHolds = { local, remote };
  }
  state.spacesBindings = parseSpacesBindings(raw.spacesBindings);
  if (raw.localSpaceUuids !== undefined) {
    const entries = Object.entries(stringMap(raw.localSpaceUuids) ?? {});
    state.localSpaceUuids = Object.fromEntries(entries.filter(([id, uuid]) =>
      /^workspace-[1-9]\d*$/.test(id) && /^\{[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}\}$/.test(uuid)));
  }
  state.guidByLocalId = guidByLocalId;
  state.localIdByGuid = localIdByGuid;
  return state;
}

function stringMap(value: unknown): Record<string, string> | null {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null) return null;
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "string") out[key] = entry;
  }
  return out;
}

// ---------------------------------------------------------------------------
// GUID issuance (PLAN D3)

export interface RandomSource {
  /** URL-safe unpadded base64 of `count` secure-random bytes (1..1024). */
  randomB64(count: number): Promise<string>;
}

/** Adapts the platform bridge (platform.secureRandomB64) into a RandomSource. */
export function platformRandomSource(
  secureRandomB64: (count: number) => Promise<string>
): RandomSource {
  return { randomB64: secureRandomB64 };
}

/** Draws 12-char base64url GUIDs (9 random bytes) from refillable byte pools.
 *  A draw that lands on a reserved id is discarded and retried; an exhausted
 *  pool triggers one refill request per iteration (the re-request loop). */
export class GuidPool {
  private bytes: Uint8Array = new Uint8Array(0);
  private cursor = 0;

  constructor(private readonly source: RandomSource) {}

  async nextGuid(): Promise<string> {
    for (;;) {
      if (this.cursor + GUID_BYTES > this.bytes.length) {
        const poolB64 = await this.source.randomB64(POOL_REFILL_BYTES);
        // decodeBase64Url throws on garbage — the caller classifies it.
        this.bytes = decodeBase64Url(poolB64);
        this.cursor = 0;
        if (this.bytes.length < GUID_BYTES) {
          throw new Error("sync random source returned fewer than 9 bytes");
        }
        continue;
      }
      const slice = this.bytes.subarray(this.cursor, this.cursor + GUID_BYTES);
      this.cursor += GUID_BYTES;
      const guid = encodeBase64Url(slice);
      if (guid.length === GUID_CHARS && !RESERVED_GUIDS.has(guid)) return guid;
      // Reserved draw — burn it and draw again.
    }
  }

  async nextBytes(count: number): Promise<Uint8Array> {
    if (count <= 0) return new Uint8Array(0);
    const out = new Uint8Array(count);
    let offset = 0;
    while (offset < count) {
      if (this.cursor >= this.bytes.length) {
        const poolB64 = await this.source.randomB64(POOL_REFILL_BYTES);
        this.bytes = decodeBase64Url(poolB64);
        this.cursor = 0;
        if (this.bytes.length === 0) {
          throw new Error("sync random source returned 0 bytes");
        }
      }
      const take = Math.min(count - offset, this.bytes.length - this.cursor);
      out.set(this.bytes.subarray(this.cursor, this.cursor + take), offset);
      this.cursor += take;
      offset += take;
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Dirty tracking (PLAN D4/D10)

/** Record a local change for upload. changedAtMs is kept monotonic per item. */
export function markDirty(state: OutboundState, localId: string, changedAtMs: number): void {
  // A pending tombstone means this local id was deleted and has come back
  // (re-created): the tombstone for the old GUID must still go out, and the
  // new incarnation needs a fresh GUID — markDeleted already released the
  // old mapping, so assembly will issue a new one. Defensive cleanup in case
  // a mapping snuck back in.
  const pending = state.pendingDeletes[localId];
  if (pending) {
    delete state.guidByLocalId[localId];
    delete state.localIdByGuid[pending.guid];
  }
  const existing = state.dirty[localId];
  state.dirty[localId] = { changedAtMs: Math.max(existing?.changedAtMs ?? 0, changedAtMs) };
}

/** Record a local deletion. Items that were never uploaded have no server
 *  presence, so there is nothing to tombstone — the dirty entry is simply
 *  dropped. */
export function markDeleted(state: OutboundState, localId: string, changedAtMs: number): void {
  delete state.dirty[localId];
  const guid = state.guidByLocalId[localId];
  if (!guid) return;
  delete state.guidByLocalId[localId];
  delete state.localIdByGuid[guid];
  state.pendingDeletes[localId] = { guid, changedAtMs };
}

/** First-connect full upload (PLAN D10): every local item becomes dirty. */
export function markAllDirty(
  state: OutboundState,
  snapshot: LocalBookmarkSnapshot,
  changedAtMs: number
): void {
  for (const bookmark of snapshot.bookmarks) markDirty(state, bookmark.id, changedAtMs);
  for (const folder of snapshot.bookmarkFolders) markDirty(state, folder.id, changedAtMs);
}

export function mobileEntries(state: OutboundState, includePromoted = false) {
  const entries = Object.entries(state.remoteRaw).filter(([guid]) => !RESERVED_GUIDS.has(guid));
  const children = indexChildren(entries, ([, { cleartext }]) => typeof cleartext.parentid === "string" ? cleartext.parentid : undefined);
  if (includePromoted) {
    const roots = children.get(MOBILE_ROOT_ID) ?? [];
    for (const id of state.removedMobileParents ?? []) {
      if (!state.remoteRaw[id]) for (const child of children.get(id) ?? []) roots.push(child);
    }
    children.set(MOBILE_ROOT_ID, roots);
  }
  return rootedItems(children, MOBILE_ROOT_ID, ([guid, { cleartext }]) => cleartext.type === "folder" ? guid : undefined);
}

function localFolders(snapshot: LocalBookmarkSnapshot) {
  const children = indexChildren(snapshot.bookmarkFolders, folder => folder.parentFolderId ?? "");
  const folders = rootedItems(children, "", folder => folder.id);
  if (folders.length !== snapshot.bookmarkFolders.length) throw new Error("Invalid local bookmark folder parent");
  return folders;
}

export function folderCycleCut(
  state: OutboundState, parents: ReadonlyMap<string, string>, eligible: (id: string, guid: string) => boolean,
  incoming: { id: string; guid: string; time: number; parent: string }
) {
  if (parents.get(incoming.id) === incoming.parent) return null;
  const path = new Set<string>();
  let weakest = incoming;
  for (let id = incoming.parent; id; id = parents.get(id) ?? "") {
    if (id === incoming.id) return weakest.id;
    if (path.has(id)) throw new Error("Invalid local bookmark folder hierarchy");
    path.add(id);
    const guid = state.guidByLocalId[id];
    const time = state.dirty[id]?.changedAtMs;
    if (!guid || time === undefined || !eligible(id, guid)) continue;
    const parent = parents.get(id) ?? "";
    if (state.remoteRaw[guid]?.cleartext.parentid === (parent ? state.guidByLocalId[parent] : MOBILE_ROOT_ID)) continue;
    if (time < weakest.time || (time === weakest.time && guid < weakest.guid)) weakest = { id, guid, time, parent };
  }
  return null;
}

export function bookmarkHolds(state: OutboundState, snapshot: LocalBookmarkSnapshot, extraLocal: string[] = [], extraRemote: string[] = []) {
  const local = new Set([...(state.bookmarkHolds?.local ?? []), ...extraLocal]);
  const remote = new Set([...(state.bookmarkHolds?.remote ?? []), ...extraRemote]);
  if (!local.size && !remote.size) return { local, remote };
  const localChildren = indexChildren([
    ...snapshot.bookmarkFolders.map(f => ({ id: f.id, parent: f.parentFolderId })),
    ...snapshot.bookmarks.map(b => ({ id: b.id, parent: b.folderId })),
  ], item => item.parent);
  const remoteChildren = indexChildren(Object.entries(state.remoteRaw), ([, entry]) => typeof entry.cleartext.parentid === "string" ? entry.cleartext.parentid : undefined);
  const deleted = new Map(Object.entries(state.pendingDeletes).map(([id, entry]) => [entry.guid, id]));
  const queue: [boolean, string][] = [...Array.from(local, (id): [boolean, string] => [true, id]), ...Array.from(remote, (id): [boolean, string] => [false, id])];
  const add = (isLocal: boolean, id?: string) => {
    const ids = isLocal ? local : remote;
    if (!id || ids.has(id) || (!isLocal && RESERVED_GUIDS.has(id))) return;
    ids.add(id);
    queue.push([isLocal, id]);
  };
  for (const [isLocal, id] of queue) {
    if (isLocal) {
      for (const child of localChildren.get(id) ?? []) add(true, child.id);
      add(false, state.guidByLocalId[id]);
      add(false, state.pendingDeletes[id]?.guid);
    } else {
      for (const [guid] of remoteChildren.get(id) ?? []) add(false, guid);
      add(true, state.localIdByGuid[id]);
      add(true, deleted.get(id));
    }
  }
  state.bookmarkHolds = { local: [...local], remote: [...remote] };
  return { local, remote };
}

export function localBookmarkTitle(record: Record<string, unknown>): string {
  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (title) return title;
  return record.type === "bookmark" && typeof record.bmkUri === "string" ? record.bmkUri.trim() : "Folder";
}

function titleUpdate(base: Record<string, unknown>, title: string) {
  return base.type && localBookmarkTitle(base) === title ? {} : { title };
}

export function reconcileLocalToRemote(
  state: OutboundState,
  snapshot: LocalBookmarkSnapshot
): void {
  const key = (parent: unknown, type: unknown, value: unknown) => JSON.stringify([parent, type, value]);
  const remote = mobileEntries(state);
  const local = localFolders(snapshot);
  const candidates = indexChildren(remote, ([, { cleartext: c }]) => key(c.parentid, c.type, c.type === "folder" ? localBookmarkTitle(c) : c.bmkUri));
  const signatures = new Map<string, number>();
  const subtreeSignatures = (items: { id: string; parent: string; title: unknown; url?: unknown }[]) => {
    const ids = new Map<string, number>();
    const children = indexChildren(items, item => item.parent);
    for (const item of items.reverse()) {
      const childSignatures = (children.get(item.id) ?? []).map(child => ids.get(child.id)!).sort((a, b) => a - b);
      const signature = JSON.stringify([item.title, item.url ?? null, childSignatures]);
      const number = signatures.get(signature) ?? signatures.size;
      signatures.set(signature, number);
      ids.set(item.id, number);
    }
    return ids;
  };
  const remoteSignatures = subtreeSignatures(remote.flatMap(([id, { cleartext: c }]) => c.type === "folder" || c.type === "bookmark"
    ? [{ id, parent: String(c.parentid), title: localBookmarkTitle(c), url: c.bmkUri }] : []));
  const localSignatures = subtreeSignatures([
    ...local.map(f => ({ id: f.id, parent: f.parentFolderId ?? "", title: f.title })),
    ...snapshot.bookmarks.map(b => ({ id: b.id, parent: b.folderId ?? "", title: b.title, url: b.url })),
  ]);
  const groups = indexChildren([
    ...local.map(f => ({ id: f.id, parent: f.parentFolderId ?? "", type: "folder", value: f.title, title: f.title })),
    ...snapshot.bookmarks.map(b => ({ id: b.id, parent: b.folderId ?? "", type: "bookmark", value: b.url, title: b.title })),
  ], item => key(item.parent, item.type, item.value));
  const held = bookmarkHolds(state, snapshot);
  for (const group of groups.values()) {
    const { parent, type, value } = group[0]!;
    const parentGuid = parent ? state.guidByLocalId[parent] : MOBILE_ROOT_ID;
    if (!parentGuid) continue;
    const locals = group.filter(item => !state.guidByLocalId[item.id] && !held.local.has(item.id));
    const siblings = (candidates.get(key(parentGuid, type, value)) ?? []).filter(([guid]) => !state.localIdByGuid[guid] && !held.remote.has(guid));
    if (!locals.length || !siblings.length) continue;
    const localBySignature = indexChildren(locals, item => String(localSignatures.get(item.id)));
    const remoteBySignature = indexChildren(siblings, ([guid]) => String(remoteSignatures.get(guid)));
    for (const item of locals) {
      const signature = String(localSignatures.get(item.id));
      const matches = locals.length === 1 && siblings.length === 1 ? siblings :
        locals.length === siblings.length && localBySignature.get(signature)?.length === 1 ? remoteBySignature.get(signature) : undefined;
      if (matches?.length !== 1) continue;
      const [guid, entry] = matches[0]!;
      assignGuidMapping(state, item.id, guid);
      if (localBookmarkTitle(entry.cleartext) === item.title) delete state.dirty[item.id];
    }
    for (const { id } of locals) if (!state.guidByLocalId[id]) held.local.add(id);
    for (const [guid] of siblings) if (!state.localIdByGuid[guid]) held.remote.add(guid);
  }
  bookmarkHolds(state, snapshot, [...held.local], [...held.remote]);
}

/** Post-POST bookkeeping: only the ids the server accepted are cleared;
 *  failed ids stay dirty (retried next sync). `uploaded`, when provided (the
 *  buildUploadSet output), refreshes remoteRaw for accepted live records so
 *  later LWW comparisons and unknown-field preservation see our own write. */
export function ackSuccess(
  state: OutboundState,
  guids: string[],
  modifiedMs: number,
  uploaded?: UploadRecord[],
  dirtyAtStart = state.dirty
): void {
  const success = new Set(guids);
  const incomplete = new Set(uploaded?.filter(record => record.deferredChildren).map(record => record.guid));
  const deleted = new Set(guids);
  for (const record of uploaded ?? []) if (!record.isTombstone) deleted.delete(record.guid);
  const deletedFolders = Object.values(state.pendingDeletes).filter(entry => deleted.has(entry.guid) && state.remoteRaw[entry.guid]?.cleartext.type === "folder");
  if (deletedFolders.length) {
    const mobile = new Set(mobileEntries(state, true).map(([guid]) => guid));
    for (const { guid } of deletedFolders) if (mobile.has(guid)) rememberRemovedParent(state, guid);
  }
  if (uploaded) {
    for (const record of uploaded) {
      if (record.isTombstone || !success.has(record.guid)) continue;
      state.remoteRaw[record.guid] = { cleartext: record.cleartext, modifiedMs };
    }
  }
  for (const localId of Object.keys(state.dirty)) {
    const guid = state.guidByLocalId[localId];
    if (guid && success.has(guid) && !incomplete.has(guid) && dirtyAtStart[localId] === state.dirty[localId]) delete state.dirty[localId];
  }
  for (const localId of Object.keys(state.pendingDeletes)) {
    const guid = state.pendingDeletes[localId]?.guid;
    if (guid && deleted.has(guid)) {
      delete state.pendingDeletes[localId];
      delete state.remoteRaw[guid]; // the record is gone from the server
    }
  }
  if (state.removedMobileParents) {
    const referenced = new Set<unknown>();
    for (const [guid, { cleartext }] of Object.entries(state.remoteRaw)) {
      referenced.add(cleartext.parentid);
      for (const child of remoteChildrenOf(state, guid) ?? []) referenced.add(child);
    }
    state.removedMobileParents = state.removedMobileParents.filter(id => referenced.has(id));
  }
}

export function rememberRemovedParent(state: OutboundState, guid: string) {
  const parents = state.removedMobileParents ??= [];
  if (!parents.includes(guid)) parents.push(guid);
}

// ---------------------------------------------------------------------------
// Receive-path helpers (used by T-3 when applying incoming records)

/** Bind a local id to a GUID (e.g. a received record applied as a local
 *  bookmark keeps its remote GUID). Replaces any previous binding either
 *  direction. */
export function assignGuidMapping(state: OutboundState, localId: string, guid: string): void {
  const previousGuid = state.guidByLocalId[localId];
  if (previousGuid) delete state.localIdByGuid[previousGuid];
  const previousOwner = state.localIdByGuid[guid];
  if (previousOwner && previousOwner !== localId) delete state.guidByLocalId[previousOwner];
  state.guidByLocalId[localId] = guid;
  state.localIdByGuid[guid] = localId;
}

/** Record the verbatim cleartext + server modified of a received record
 *  (remoteRaw is the unknown-field preservation base and the LWW material). */
export function noteRemoteRecord(
  state: OutboundState,
  guid: string,
  cleartext: Record<string, unknown>,
  modifiedMs: number
): void {
  if (state.removedMobileParents?.includes(guid)) state.removedMobileParents = state.removedMobileParents.filter(id => id !== guid);
  state.remoteRaw[guid] = { cleartext, modifiedMs };
}

/** Drop all knowledge of a GUID (e.g. a tombstone received from the server:
 *  the record is already gone remotely, so we must never re-upload it). */
export function forgetGuid(state: OutboundState, guid: string): void {
  delete state.remoteRaw[guid];
  const localId = state.localIdByGuid[guid];
  if (localId) {
    delete state.localIdByGuid[guid];
    delete state.guidByLocalId[localId];
    delete state.dirty[localId];
  }
  for (const [localId, entry] of Object.entries(state.pendingDeletes)) {
    if (entry.guid === guid) delete state.pendingDeletes[localId];
  }
}

// ---------------------------------------------------------------------------
// LWW (PLAN §2 — the AC-5 decision rule)

/** Last-writer-wins for item values (and, by the same comparison, folder
 *  structure): the newer side wins; a tie goes to the remote (server clock
 *  is authoritative, and it prevents our own echoes from winning). */
export function resolveValueConflict(
  localChangedAtMs: number | null | undefined,
  remoteModifiedMs: number | null | undefined
): "local" | "remote" {
  if (remoteModifiedMs === null || remoteModifiedMs === undefined) return "local";
  if (localChangedAtMs === null || localChangedAtMs === undefined) return "remote";
  return localChangedAtMs > remoteModifiedMs ? "local" : "remote";
}

// ---------------------------------------------------------------------------
// Local adapter (PLAN D7 — implemented by App.tsx in T-4, consumed by
// syncStore in T-3; outbound itself never touches the controller)

export type LocalApplyOp =
  | {
      kind: "upsertBookmark";
      localId: string | null;
      title: string;
      url: string;
      folderId: string;
      /** Present on remote creates so the adapter can bind guid mappings. */
      guid?: string;
    }
  | { kind: "upsertFolder"; localId: string | null; title: string; parentFolderId: string; guid?: string }
  | { kind: "deleteBookmark"; localId: string }
  | { kind: "deleteFolder"; localId: string }
  /** PLAN §2 structure LWW: adopt remote children order into a local folder
   *  (`folderId` "" = root-level bookmarks under mobile). */
  | { kind: "reorderInFolder"; folderId: string; orderedLocalIds: string[] }
  /** Move a mapped bookmark into a folder without a full upsert (structure). */
  | { kind: "setBookmarkFolder"; localId: string; folderId: string };

export interface LocalAdapter {
  getLocalSnapshot(): LocalBookmarkSnapshot;
  applyIncoming(ops: LocalApplyOp[]): Promise<void>;
}

// ---------------------------------------------------------------------------
// Upload record assembly (PLAN D5)

export interface UploadRecord {
  /** null for the synthetic mobile root record (id "mobile"). */
  localId: string | null;
  guid: string;
  /** Cleartext payload — encryption into a BSO is T-1/T-3's job. */
  cleartext: Record<string, unknown>;
  isTombstone: boolean;
  deferredChildren?: boolean;
  /** Recommended envelope sortindex (folder 1000000, bookmark/tombstone 0). */
  sortindex: number;
}

export interface BuildUploadSetOptions {
  pool: GuidPool;
  /** Latest received tree. Items under menu/toolbar/unfiled are receive-only
   *  (D1): they are never re-uploaded and never claimed in children arrays.
   *  null/absent disables the protection. */
  remoteTree?: SyncTree | null;
  /** Timestamp source for dateAdded fallbacks; defaults to Date.now(). */
  nowMs?: number;
}

export async function buildUploadSet(
  state: OutboundState,
  snapshot: LocalBookmarkSnapshot,
  options: BuildUploadSetOptions
): Promise<UploadRecord[]> {
  return (await buildUploadStage(state, snapshot, options)).records;
}

export async function buildUploadStage(
  state: OutboundState,
  snapshot: LocalBookmarkSnapshot,
  options: BuildUploadSetOptions
) {
  const nowMs = options.nowMs ?? Date.now();
  const protectedGuids = collectProtectedGuids(options.remoteTree ?? null);
  const isProtected = (localId: string): boolean => {
    const guid = state.guidByLocalId[localId];
    return guid !== undefined && protectedGuids.has(guid);
  };

  // -- index the local model ------------------------------------------------
  const mobile = new Set(mobileEntries(state, true).map(([guid]) => guid));
  for (const [guid, { cleartext }] of Object.entries(state.remoteRaw)) {
    if (typeof cleartext.parentid === "string" && !mobile.has(guid)) protectedGuids.add(guid);
  }
  const held = bookmarkHolds(state, snapshot);
  const folders: LocalBookmarkFolder[] = [];
  const blocked = new Set<string>();
  for (const folder of localFolders(snapshot)) {
    if (held.local.has(folder.id) || isProtected(folder.id) || blocked.has(folder.parentFolderId ?? "")) blocked.add(folder.id);
    else folders.push(folder);
  }
  const foldersByParent = indexChildren(folders, f => f.parentFolderId ?? "");
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const rootBookmarks: LocalBookmark[] = [];
  const byFolder = new Map<string, LocalBookmark[]>();
  const tombstonedGuids = new Set(Object.values(state.pendingDeletes).map(entry => entry.guid));
  const withheld = new Set(held.remote);
  for (const bookmark of snapshot.bookmarks) {
    if (typeof bookmark?.id !== "string" || held.local.has(bookmark.id) || isProtected(bookmark.id)) continue;
    const folderId = bookmark.folderId ?? "";
    if (blocked.has(folderId)) continue;
    if (folderId && folderById.has(folderId)) {
      const siblings = byFolder.get(folderId);
      if (siblings) siblings.push(bookmark);
      else byFolder.set(folderId, [bookmark]);
    } else {
      if (folderId) throw new Error("Invalid local bookmark parent");
      rootBookmarks.push(bookmark);
    }
  }

  // -- resolve GUIDs for every upload-visible item --------------------------
  // Unmapped items get a fresh GUID here (issuance point per D3). Anything
  // that just got a GUID must have its record uploaded — a children array
  // referencing a record the server never saw breaks the other clients.
  const guidOf = new Map<string, string>();
  const newlyIssued = new Set<string>();
  for (const item of [...rootBookmarks, ...byFolderAll(byFolder), ...folders]) {
    const existing = state.guidByLocalId[item.id];
    if (existing) {
      guidOf.set(item.id, existing);
      continue;
    }
    let guid = await options.pool.nextGuid();
    while (state.localIdByGuid[guid] || state.remoteRaw[guid] || tombstonedGuids.has(guid) || withheld.has(guid) || state.removedMobileParents?.includes(guid)) guid = await options.pool.nextGuid();
    assignGuidMapping(state, item.id, guid);
    guidOf.set(item.id, guid);
    newlyIssued.add(item.id);
  }

  if (tombstonedGuids.size) {
    const remoteByParent = indexChildren(Object.entries(state.remoteRaw), ([, entry]) => typeof entry.cleartext.parentid === "string" ? entry.cleartext.parentid : undefined);
    const ancestors = new Map<string, string[]>();
    for (const parent of tombstonedGuids) {
      if (state.remoteRaw[parent]?.cleartext.type !== "folder") continue;
      const children = new Set(remoteChildrenOf(state, parent));
      for (const [guid] of remoteByParent.get(parent) ?? []) children.add(guid);
      for (const child of children) {
        if (state.remoteRaw[child]?.cleartext.parentid !== parent && hasReadOnlyAncestor(state, child)) continue;
        if (protectedGuids.has(child) || RESERVED_GUIDS.has(child)) withheld.add(parent);
        else if (tombstonedGuids.has(child)) {
          const parents = ancestors.get(child) ?? [];
          parents.push(parent);
          ancestors.set(child, parents);
        } else if (!guidOf.has(state.localIdByGuid[child] ?? "")) withheld.add(parent);
      }
    }
    for (const guid of withheld) {
      tombstonedGuids.delete(guid);
      for (const parent of ancestors.get(guid) ?? []) withheld.add(parent);
    }
  }

  // -- assemble children arrays and pick folder/mobile records --------------
  const records: UploadRecord[] = [];

  const mobileRemoteChildren = remoteChildrenOf(state, MOBILE_ROOT_ID);
  const mobileChildren = assembleChildren(state, guidOf, tombstonedGuids, withheld, mobileRemoteChildren, [
    ...rootBookmarks,
    ...(foldersByParent.get("") ?? []),
  ]);
  const mobileExists = state.remoteRaw[MOBILE_ROOT_ID] !== undefined;
  if (mobileExists ? !sameChildren(mobileChildren, mobileRemoteChildren) : mobileChildren.length > 0) {
    const base = remoteCleartextOf(state, MOBILE_ROOT_ID);
    const cleartext: Record<string, unknown> = {
      ...base,
      id: MOBILE_ROOT_ID,
      type: "folder",
      title: "mobile",
      children: mobileChildren,
      dateAdded: resolveDateAdded(base, undefined, nowMs),
      hasDupe: true,
    };
    if (base.parentid === undefined) cleartext.parentid = PLACES_PARENT_ID;
    if (base.parentName === undefined) cleartext.parentName = "";
    records.push({
      localId: null,
      guid: MOBILE_ROOT_ID,
      cleartext,
      isTombstone: false,
      sortindex: FOLDER_SORTINDEX,
    });
  }

  let deferred = false;
  const unsettled = new Set<string>();
  const additions = new Map<string, string[]>();
  for (const folder of folders) {
    const guid = guidOf.get(folder.id)!;
    const parent = folder.parentFolderId ?? "";
    const parentGuid = parent ? guidOf.get(parent)! : MOBILE_ROOT_ID;
    const oldParent = state.remoteRaw[guid]?.cleartext.parentid;
    const moving = typeof oldParent === "string" && oldParent !== parentGuid;
    if (moving || unsettled.has(parent)) unsettled.add(folder.id);
    if (moving && unsettled.has(parent)) {
      deferred = true;
      markDirty(state, folder.id, state.dirty[folder.id]?.changedAtMs ?? state.remoteRaw[guid]!.modifiedMs);
      continue;
    }
    const remoteChildren = remoteChildrenOf(state, guid);
    const listed = new Set(remoteChildren);
    let deferredChildren = false;
    const children = assembleChildren(
      state,
      guidOf,
      tombstonedGuids,
      withheld,
      remoteChildren,
      [...(byFolder.get(folder.id) ?? []), ...(foldersByParent.get(folder.id) ?? [])]
    ).filter(child => {
      if (listed.has(child)) return true;
      if (listsDescendant(state, additions, child, guid)) {
        deferredChildren = true;
        return false;
      }
      const added = additions.get(guid) ?? [];
      added.push(child);
      additions.set(guid, added);
      return true;
    });
    if (deferredChildren) {
      deferred = true;
      if (!state.dirty[folder.id]) markDirty(state, folder.id, state.remoteRaw[guid]?.modifiedMs ?? nowMs);
      if (oldParent === parentGuid && localBookmarkTitle(state.remoteRaw[guid]!.cleartext) === folder.title && sameChildren(children, remoteChildren)) continue;
    }
    const include =
      moving || newlyIssued.has(folder.id) ||
      state.remoteRaw[guid] === undefined || // no server record — must upload
      state.dirty[folder.id] !== undefined ||
      !sameChildren(children, remoteChildren);
    if (!include) continue;
    const base = remoteCleartextOf(state, guid);
    records.push({
      localId: folder.id,
      ...(deferredChildren ? { deferredChildren } : {}),
      guid,
      cleartext: {
        ...base,
        id: guid,
        parentid: parentGuid,
        parentName: folder.parentFolderId ? folderById.get(folder.parentFolderId)!.title : MOBILE_ROOT_ID,
        type: "folder",
        ...titleUpdate(base, folder.title),
        children,
        dateAdded: resolveDateAdded(base, state.dirty[folder.id]?.changedAtMs, nowMs),
        hasDupe: true,
      },
      isTombstone: false,
      sortindex: FOLDER_SORTINDEX,
    });
  }

  for (const bookmark of [...rootBookmarks, ...byFolderAll(byFolder)]) {
    const guid = guidOf.get(bookmark.id)!;
    if (
      !state.dirty[bookmark.id] &&
      !newlyIssued.has(bookmark.id) &&
      state.remoteRaw[guid] !== undefined // acked record — nothing to send
    ) {
      continue;
    }
    const folderId = bookmark.folderId ?? "";
    const parentFolder = folderId ? folderById.get(folderId) : undefined;
    const parentid = parentFolder ? guidOf.get(parentFolder.id)! : MOBILE_ROOT_ID;
    const parentName = parentFolder ? parentFolder.title : MOBILE_ROOT_ID;
    const base = remoteCleartextOf(state, guid);
    records.push({
      localId: bookmark.id,
      guid,
      cleartext: {
        ...base,
        id: guid,
        parentid,
        parentName,
        type: "bookmark",
        ...titleUpdate(base, bookmark.title),
        bmkUri: bookmark.url,
        dateAdded: resolveDateAdded(base, state.dirty[bookmark.id]?.changedAtMs, nowMs),
        hasDupe: true,
      },
      isTombstone: false,
      sortindex: BOOKMARK_SORTINDEX,
    });
  }

  // -- pending tombstones ----------------------------------------------------
  // Cleartext is exactly {id, deleted: true} — no base merge (D5).
  for (const [localId, entry] of Object.entries(state.pendingDeletes)) {
    if (!tombstonedGuids.has(entry.guid) || protectedGuids.has(entry.guid) || RESERVED_GUIDS.has(entry.guid)) continue;
    records.push({
      localId,
      guid: entry.guid,
      cleartext: { id: entry.guid, deleted: true },
      isTombstone: true,
      sortindex: BOOKMARK_SORTINDEX,
    });
  }

  return { records, deferred };
}

function listsDescendant(state: OutboundState, additions: ReadonlyMap<string, string[]>, root: string, target: string) {
  const pending = new Set([root]);
  for (const id of pending) {
    if (id === target) return true;
    for (const child of remoteChildrenOf(state, id) ?? []) pending.add(child);
    for (const child of additions.get(id) ?? []) pending.add(child);
  }
  return false;
}

function hasReadOnlyAncestor(state: OutboundState, guid: string) {
  const seen = new Set([guid]);
  let parent = state.remoteRaw[guid]?.cleartext.parentid;
  while (typeof parent === "string" && !seen.has(parent)) {
    if (READ_ONLY_ROOTS.has(parent)) return true;
    if (state.remoteRaw[parent]?.cleartext.type !== "folder") return false;
    seen.add(parent);
    parent = state.remoteRaw[parent]?.cleartext.parentid;
  }
  return false;
}

function byFolderAll(byFolder: Map<string, LocalBookmark[]>): LocalBookmark[] {
  const out: LocalBookmark[] = [];
  for (const siblings of byFolder.values()) out.push(...siblings);
  return out;
}

/** Children merge (D5): remote order first (minus deleted / moved-out /
 *  protected), then local new / moved-in items appended in local order.
 *  Remote children with no local mapping are preserved verbatim — they are
 *  records yeoyu does not model (queries, livemarks, other clients' items). */
function assembleChildren(
  state: OutboundState,
  guidOf: Map<string, string>,
  tombstonedGuids: Set<string>,
  held: Set<string>,
  remoteChildren: string[] | null,
  localItems: { id: string }[]
): string[] {
  const members = new Set(localItems.map((item) => item.id));
  const result: string[] = [];
  const seen = new Set<string>();
  if (remoteChildren) {
    for (const childGuid of remoteChildren) {
      if (seen.has(childGuid)) continue;
      const localId = state.localIdByGuid[childGuid];
      if (held.has(childGuid)) {
        result.push(childGuid);
        seen.add(childGuid);
      } else if (localId !== undefined) {
        // Belongs here only if the local item still lives in this container
        // under this GUID; otherwise it was deleted, moved out, or protected.
        if (members.has(localId) && guidOf.get(localId) === childGuid) {
          result.push(childGuid);
          seen.add(childGuid);
        }
      } else if (!tombstonedGuids.has(childGuid) && !state.removedMobileParents?.includes(childGuid)) {
        result.push(childGuid); // remote-only child — preserve
        seen.add(childGuid);
      }
    }
  }
  for (const item of localItems) {
    const guid = guidOf.get(item.id)!;
    if (!seen.has(guid)) {
      result.push(guid);
      seen.add(guid);
    }
  }
  return result;
}

/** Validated children array of a remote folder record, null when absent. */
function remoteChildrenOf(state: OutboundState, guid: string): string[] | null {
  const raw = remoteCleartextOf(state, guid).children;
  if (!Array.isArray(raw)) return null;
  return raw.filter((child): child is string => typeof child === "string");
}

function remoteCleartextOf(state: OutboundState, guid: string): Record<string, unknown> {
  return state.remoteRaw[guid]?.cleartext ?? {};
}

function sameChildren(assembled: string[], remote: string[] | null): boolean {
  if (remote === null) return assembled.length === 0;
  return assembled.length === remote.length && assembled.every((guid, i) => guid === remote[i]);
}

/** dateAdded: preserved remote value (string dates normalized — the wire has
 *  seen them), else the change time, else now; integer ms clamped at the
 *  1993-01-23 floor. */
function resolveDateAdded(
  base: Record<string, unknown>,
  changedAtMs: number | undefined,
  nowMs: number
): number {
  const remote = base.dateAdded;
  let ms: number | null = null;
  if (typeof remote === "number" && Number.isFinite(remote)) ms = remote;
  else if (typeof remote === "string" && remote.trim() !== "" && Number.isFinite(Number(remote))) {
    ms = Number(remote);
  }
  if (ms === null) ms = changedAtMs ?? nowMs;
  return Math.max(EARLIEST_DATE_ADDED_MS, Math.floor(ms));
}

/** GUIDs that live under menu/toolbar/unfiled in the received tree — the
 *  receive-only subtrees (D1). The mobile subtree is ours to upload; the
 *  unresolved pseudo-folder is display-only, not a protected root. */
function collectProtectedGuids(tree: SyncTree | null): Set<string> {
  const protectedGuids = new Set<string>();
  if (!tree) return protectedGuids;
  const queue = tree.roots.filter(root => READ_ONLY_ROOTS.has(root.guid));
  for (const node of queue) {
    if (protectedGuids.has(node.guid)) continue;
    protectedGuids.add(node.guid);
    for (const child of node.children ?? []) queue.push(child);
  }
  return protectedGuids;
}
