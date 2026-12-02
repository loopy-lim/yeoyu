import type { HistoryEntry } from "@/domains/navigation/lib/history";
import type { SyncedSpace } from "./model";

export type OptionalEngine = "history" | "spaces";
export interface RawRecord { id: string; fields: Record<string, unknown> }

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readRaw(id: string, json: string): RawRecord {
  const fields: unknown = JSON.parse(json);
  if (!object(fields) || fields.id !== id) throw new Error("Invalid sync record identity");
  return { id, fields };
}

function publicWebUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /^https?:\/\//i.test(url) && !u.username && !u.password &&
      !/[?#\\\s]/.test(url) && url.length <= 2048 &&
      u.hostname.includes(".") && !/^[\d.]+$/.test(u.hostname) &&
      !/(\.localhost|\.local|\.internal|\.home\.arpa|(?:^|\.)accounts\.firefox\.com)\.?$/i.test(u.hostname);
  } catch { return false; }
}

export async function historyWrites(
  local: readonly (HistoryEntry & { private?: boolean; panel?: boolean })[], remote: RawRecord[], newId: () => Promise<string>, now: number
): Promise<RawRecord[]> {
  const ids = new Set(remote.map(r => r.id));
  const urls = new Map<string, RawRecord | null>();
  for (const r of remote) {
    if (r.fields.deleted === true) continue;
    const url = r.fields.histUri;
    if (typeof url !== "string") throw new Error("Invalid remote history URL");
    urls.set(url, urls.has(url) ? null : r);
  }
  const writes: RawRecord[] = [];
  for (const entry of local.slice(0, 100)) {
    if (entry.private || entry.panel) continue;
    const { url, title, at } = entry;
    const date = at * 1000;
    if (!publicWebUrl(url) || !Number.isSafeInteger(date) || at <= 0 || at > now) continue;
    const r = urls.get(url);
    if (r === null) continue;
    urls.set(url, null);
    const visit = { date, type: 1 };
    if (r) {
      const visits = r.fields.visits;
      if (!Array.isArray(visits) || visits.length >= 20 ||
          visits.some(v => !object(v) || !Number.isSafeInteger(v.date) || v.date === date)) continue;
      writes.push({ id: r.id, fields: { ...r.fields, visits: [...visits, visit] } });
    } else {
      const id = await newId();
      if (ids.has(id)) throw new Error("History GUID collision");
      ids.add(id);
      writes.push({ id, fields: { id, histUri: url, title: title.slice(0, 512), visits: [visit] } });
    }
  }
  return writes;
}

export function zenSpaceUuid(bytes: Uint8Array): string {
  bytes[6] = (bytes[6]! & 15) | 64;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return `{${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}}`;
}

export async function newSpaceWrites(
  workspaces: readonly { id: string; name: string }[], bindings: Record<string, string>,
  reservations: Record<string, string>, remote: RawRecord[], renames: RawRecord[],
  newUuid: () => Promise<string>
): Promise<{ creates: RawRecord[]; identities: Record<string, string> }> {
  const identities = { ...reservations };
  const creates: RawRecord[] = [];
  const occupied = new Set(remote.map(r => r.id));
  const names = new Set<string>();
  for (const { fields, id } of [...remote, ...renames]) {
    if (fields.deleted === true) continue;
    if (fields.kind === "layout" && object(fields.data) && Array.isArray(fields.data.spaces)) {
      for (const uuid of fields.data.spaces) if (typeof uuid === "string") occupied.add(uuid);
    }
    if (fields.kind !== "space") continue;
    if (!object(fields.data) || typeof fields.data.name !== "string" || fields.data.uuid !== id) {
      throw new Error("Ambiguous remote Space identity");
    }
    names.add(fields.data.name.trim());
  }
  const bound = new Set(Object.values(bindings));
  for (const { id, name: raw } of workspaces) {
    const name = raw.trim();
    if (!/^workspace-[1-9]\d*$/.test(id) || id === "workspace-1" || bound.has(id) ||
        !name || name.length > 256 || names.has(name)) continue;
    const reserved = identities[id];
    const uuid = reserved ?? await newUuid();
    if (occupied.has(uuid) || Object.prototype.hasOwnProperty.call(bindings, uuid) ||
        (!reserved && Object.values(identities).includes(uuid))) continue;
    identities[id] = uuid;
    names.add(name);
    occupied.add(uuid);
    creates.push({ id: uuid, fields: { id: uuid, kind: "space", data: {
      uuid, name, icon: null, theme: null, containerGuid: null, children: [],
    } } });
  }
  return { creates, identities };
}

export function spaceNameWrites(
  baseline: readonly SyncedSpace[], bindings: Record<string, string>,
  workspaces: readonly { id: string; name: string }[], remote: RawRecord[]
): RawRecord[] {
  const records = new Map(remote.map(r => [r.id, r.fields]));
  const claimedNames = new Set(remote.flatMap(({ fields }) =>
    fields.kind === "space" && object(fields.data) ? [fields.data.name] : []));
  const writes: RawRecord[] = [];
  for (const { uuid, name } of baseline) {
    if (!Object.prototype.hasOwnProperty.call(bindings, uuid)) continue;
    const id = bindings[uuid];
    if (Object.values(bindings).filter(v => v === id).length !== 1) continue;
    const next = workspaces.find(w => w.id === id)?.name.trim();
    const fields = records.get(uuid);
    if (!next || claimedNames.has(next) || next.length > 256 || !fields || fields.deleted ||
        fields.kind !== "space" || !object(fields.data) || fields.data.name !== name ||
        (fields.data.uuid !== undefined && fields.data.uuid !== uuid)) continue;
    claimedNames.add(next);
    writes.push({ id: uuid, fields: { ...fields, data: { ...fields.data, name: next } } });
  }
  return writes;
}
