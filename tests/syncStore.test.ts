// Orchestrator tests (V-2): happy cycle, no-change cycle, every error class
// of the F-G1-1 matrix, single-flight, 401 auto-recovery, disconnect cleanup,
// and credential/tree channel isolation (F-G1-5/V-5).
//
// The fake server produces real protocol bytes: envelopes are genuine
// AES-256-CBC + HMAC (over the base64 ciphertext string), the keys_jwe is a
// genuine ECDH-ES A256GCM compact serialization, so the store exercises the
// actual crypto, not mocks of it.

import { describe, expect, test } from "bun:test";
import { cbc, gcm } from "@noble/ciphers/aes.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { p256 } from "@noble/curves/nist.js";
import { randomBytes } from "@noble/hashes/utils.js";
import {
  decodeBase64Url,
  encodeBase64,
  encodeBase64Url,
  utf8,
} from "../src/domains/sync/lib/base64";
import {
  EphemeralKeyPair,
  generateEphemeralKeyPair,
  KeyBundle,
} from "../src/domains/sync/lib/crypto";
import {
  LocalAdapter,
  LocalApplyOp,
  RandomSource,
  deserializeOutbound,
  emptyOutboundState,
  markAllDirty,
  noteRemoteRecord,
  reconcileLocalToRemote,
} from "../src/domains/sync/lib/outbound";
import type {
  LocalBookmarkSnapshot,
} from "../src/domains/sync/lib/model";
import { buildAuthorizationFlow } from "../src/domains/sync/lib/fxa";
import type { BookmarkRecord } from "../src/domains/sync/lib/bookmarkTree";
import { TOKENSERVER_URL, decryptRecordCleartext } from "../src/domains/sync/lib/sync15";
import {
  SyncStore,
  SyncPlatformStorage,
  readPersistedCredentials,
  readPersistedTree,
} from "../src/domains/sync/lib/syncStore";

// ---------------------------------------------------------------------------
// Protocol byte builders (encrypt direction, mirroring decrypt semantics)

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function bundleFromKeys(): { enc: string; mac: string; bundle: KeyBundle } {
  const raw = randomBytes(64);
  const bundle: KeyBundle = {
    encKey: raw.slice(0, 32),
    macKey: raw.slice(32, 64),
  };
  return {
    enc: encodeBase64(bundle.encKey),
    mac: encodeBase64(bundle.macKey),
    bundle,
  };
}

/** Weave envelope: HMAC over the base64 ciphertext STRING bytes. */
function envelope(bundle: KeyBundle, cleartext: string): string {
  const iv = randomBytes(16);
  const ciphertext = cbc(bundle.encKey, iv, { disablePadding: false }).encrypt(
    utf8(cleartext)
  );
  const ciphertextB64 = encodeBase64(ciphertext);
  const mac = hmac(sha256, bundle.macKey, utf8(ciphertextB64));
  return JSON.stringify({
    IV: encodeBase64(iv),
    hmac: hex(mac),
    ciphertext: ciphertextB64,
  });
}

function concatKdfCek(z: Uint8Array): Uint8Array {
  // RFC 7518 §4.6.2 with AlgorithmID="A256GCM", empty apu/apv, 256-bit key.
  const parts: Uint8Array[] = [];
  const push = (value: Uint8Array) => {
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, value.length);
    parts.push(length, value);
  };
  push(utf8("A256GCM"));
  push(new Uint8Array(0));
  push(new Uint8Array(0));
  const suppPubInfo = new Uint8Array(4);
  new DataView(suppPubInfo.buffer).setUint32(0, 256);
  parts.push(suppPubInfo);
  const input = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    input.set(part, offset);
    offset += part.length;
  }
  const counter = new Uint8Array(4); // round 1
  new DataView(counter.buffer).setUint32(0, 1);
  return sha256(new Uint8Array([...counter, ...z, ...input]));
}

/** keys_jwe for the client's ephemeral key, sealing the scoped-key map. */
function keysJweFor(keys: EphemeralKeyPair, scopedKeyJson: string): string {
  const serverPrivate = randomBytes(32);
  const serverPublic = p256.getPublicKey(serverPrivate, false);
  const headerJson = JSON.stringify({
    alg: "ECDH-ES",
    enc: "A256GCM",
    epk: {
      kty: "EC",
      crv: "P-256",
      x: encodeBase64Url(serverPublic.slice(1, 33)),
      y: encodeBase64Url(serverPublic.slice(33, 65)),
    },
  });
  const headerB64 = encodeBase64Url(utf8(headerJson));
  const clientPublic = p256.Point.fromBytes(
    new Uint8Array([
      0x04,
      ...decodeBase64Url(keys.publicJwk.x),
      ...decodeBase64Url(keys.publicJwk.y),
    ])
  );
  const shared = p256.getSharedSecret(serverPrivate, clientPublic.toBytes());
  const cek = concatKdfCek(shared.slice(1, 33));
  const iv = randomBytes(12);
  const sealed = gcm(cek, iv, utf8(headerB64)).encrypt(utf8(scopedKeyJson));
  const ciphertext = sealed.slice(0, sealed.length - 16);
  const tag = sealed.slice(sealed.length - 16);
  return [
    headerB64,
    "",
    encodeBase64Url(iv),
    encodeBase64Url(ciphertext),
    encodeBase64Url(tag),
  ].join(".");
}

// ---------------------------------------------------------------------------
// Fakes

type HttpRequest = {
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  body?: string;
};
type HttpResponse = { status: number; headers?: Record<string, string>; body: string };

class FakeHttp {
  calls: HttpRequest[] = [];
  /** Flipped to false when a storage request's Hawk MAC does not match the
   *  MAC recomputed from the actual request URL (F-G3-1 cross-check). */
  storageHawkOk = true;
  handler: (request: HttpRequest) => Promise<HttpResponse> = async () => ({
    status: 404,
    body: "",
  });
  request(request: HttpRequest): Promise<{
    status: number;
    headers: Record<string, string>;
    body: string;
  }> {
    this.calls.push(request);
    return this.handler(request).then((response) => ({
      ...response,
      headers: response.headers ?? {},
    }));
  }
}

/** Recomputes the storage Hawk MAC from the request the store actually made
 *  — the signed path must be the requested path, endpoint prefix included. */
function storageHawkMatches(request: HttpRequest): boolean {
  const header = request.headers?.Authorization ?? "";
  const ts = /ts="(\d+)"/.exec(header)?.[1];
  const nonce = /nonce="([^"]+)"/.exec(header)?.[1];
  const mac = /mac="([^"]+)"/.exec(header)?.[1];
  if (ts === undefined || !nonce || !mac) return false;
  // No hash attribute is ever sent — reference wire format (see
  // hawkAuthorizationHeader in src/domains/sync/lib/crypto.ts).
  if (/hash="/.test(header)) return false;
  const url = new URL(request.url);
  const normalized =
    [
      "hawk.1.header",
      ts,
      nonce,
      request.method.toUpperCase(),
      url.pathname + url.search,
      url.host,
      url.protocol === "https:" ? "443" : "80",
      "",
      "",
    ].join("\n") + "\n";
  const expected = encodeBase64(hmac(sha256, utf8("hawk-key"), utf8(normalized)));
  return expected === mac;
}

class FakeStorage implements SyncPlatformStorage {
  secrets: string | null = null;
  tree: string | null = null;
  outbound: string | null = null;
  secretsWrites: string[] = [];
  treeWrites: string[] = [];
  outboundWrites: string[] = [];
  secretsClears = 0;
  treeClears = 0;
  outboundClears = 0;
  readSecrets = async () => this.secrets;
  saveSecrets = async (json: string) => {
    this.secrets = json;
    this.secretsWrites.push(json);
  };
  clearSecrets = async () => {
    this.secrets = null;
    this.secretsClears += 1;
  };
  readTree = async () => this.tree;
  saveTree = async (json: string) => {
    this.tree = json;
    this.treeWrites.push(json);
  };
  clearTree = async () => {
    this.tree = null;
    this.treeClears += 1;
  };
  readOutbound = async () => this.outbound;
  saveOutbound = async (json: string) => {
    this.outbound = json;
    this.outboundWrites.push(json);
  };
  clearOutbound = async () => {
    this.outbound = null;
    this.outboundClears += 1;
  };
}

function chainHandlers(
  base: (request: HttpRequest) => Promise<HttpResponse>,
  override: (request: HttpRequest) => Promise<HttpResponse | undefined>
): (request: HttpRequest) => Promise<HttpResponse> {
  return async (request) => {
    const result = await override(request);
    if (result) return result;
    return base(request);
  };
}

// ---------------------------------------------------------------------------
// Scenario fixture: one account, real kSync-sealed crypto/keys envelope,
// bookmark records sealed with a bookmarks-specific collection key.

const API_ENDPOINT = "https://sync-1-us-east-1.storage.mozilla.com/1.5/424242";
const KSYNC = encodeBase64Url(randomBytes(64));
const REFRESH_TOKEN = "refresh-token-1";
const DEFAULT_KEYS = bundleFromKeys();
const BOOKMARK_KEYS = bundleFromKeys();

const KEYS_PAYLOAD = JSON.stringify({
  default: [DEFAULT_KEYS.enc, DEFAULT_KEYS.mac],
  collections: { bookmarks: [BOOKMARK_KEYS.enc, BOOKMARK_KEYS.mac] },
});

function kSyncKeyBundle(): KeyBundle {
  const raw = decodeBase64Url(KSYNC);
  return { encKey: raw.slice(0, 32), macKey: raw.slice(32, 64) };
}

const KEYS_ENVELOPE = envelope(kSyncKeyBundle(), KEYS_PAYLOAD);

const BOOKMARK_PAYLOADS: Array<[string, string]> = [
  ["menu________", JSON.stringify({ id: "menu________", type: "folder", title: "menu", children: ["b1", "b2"] })],
  ["b1", JSON.stringify({ id: "b1", parentid: "menu________", type: "bookmark", title: "One", bmkUri: "https://one.example" })],
  ["b2", JSON.stringify({ id: "b2", parentid: "menu________", type: "bookmark", title: "Two", bmkUri: "https://two.example" })],
];

/** Account-wide meta/global the fake server already holds. Per the Sync 1.5
 * protocol meta/global is a PLAINTEXT BSO (no envelope): Zen declared the
 * bookmarks engine, yeoyu adopts the declaration. */
const BOOKMARKS_SYNC_ID = "bsync1234567";
const META_GLOBAL_CLEARTEXT = JSON.stringify({
  storageVersion: 5,
  syncID: "mglobalsync1",
  engines: {
    bookmarks: { version: 2, syncID: BOOKMARKS_SYNC_ID },
    history: { version: 1, syncID: "historysync1" },
  },
  declined: [],
});

function bso(id: string, payload: string, modified = 1.0) {
  return { id, modified, payload };
}

interface SyncServerScript {
  collectionsModified?: number;
  /** info/collections meta timestamp — drives the meta/global handshake. */
  metaCollectionsModified?: number;
  /** meta collection GET status (default 200). */
  metaStatus?: number;
  /** meta collection records; null = empty collection (no meta/global). */
  metaRecords?: Array<{ id: string; payload: string; modified?: number }> | null;
  infoStatus?: number;
  infoHeaders?: Record<string, string>;
  keysStatus?: number;
  keysEnvelope?: string | null;
  bookmarksStatus?: number;
  bookmarksRecords?: Array<{ id: string; payload: string; modified?: number }>;
  /** Bookmarks pages served in GET order; intermediate pages get an
   * X-Weave-Next-Offset continuation so pagination is exercised. */
  bookmarksPages?: Array<Array<{ id: string; payload: string; modified?: number }>>;
  /** POST /storage/bookmarks HTTP status (default 200). */
  postStatus?: number;
  /** Extra headers on POST /storage/bookmarks responses (e.g. quota). */
  postHeaders?: Record<string, string>;
  /** X-Last-Modified / body.modified after a successful POST (seconds). */
  postModified?: number;
  /** info/collections tabs timestamp — advertises the tabs collection. */
  tabsCollectionsModified?: number;
  /** tabs collection records (default-bundle envelopes, one per device). */
  tabsRecords?: Array<{ id: string; payload: string; modified?: number }>;
  /** info/collections history timestamp — advertises the history engine. */
  historyCollectionsModified?: number;
  /** history collection records (default-bundle envelopes, one per URL). */
  historyRecords?: Array<{ id: string; payload: string; modified?: number }>;
  /** info/collections spaces timestamp — advertises Zen's spaces engine. */
  spacesCollectionsModified?: number;
  /** spaces collection records (default-bundle envelopes). */
  spacesRecords?: Array<{ id: string; payload: string; modified?: number }>;
}

/** Wire-format tabs BSOs for one device (sealed with the default bundle). */
function deviceTabsRecords(
  clientId: string,
  clientName: string,
  tabs: Array<{ title: string; urlHistory: string[]; lastUsed?: number }>,
  modified = 1.0
) {
  return [
    {
      id: clientId,
      payload: envelope(
        DEFAULT_KEYS.bundle,
        JSON.stringify({
          id: clientId,
          clientName,
          tabs: tabs.map((tab) => ({
            title: tab.title,
            urlHistory: tab.urlHistory,
            lastUsed: tab.lastUsed ?? 1_000,
          })),
        })
      ),
      modified,
    },
  ];
}

/** Wire-format history BSOs (default-bundle places history cleartexts; visit
 * dates are PRTime epoch MICROseconds). */
function historyRecords(
  entries: Array<{
    id: string;
    histUri: string;
    title?: string;
    visits: Array<{ date: number; type?: number }>;
    deleted?: boolean;
  }>,
  modified = 1.0
) {
  return entries.map((entry) => ({
    id: entry.id,
    payload: envelope(
      DEFAULT_KEYS.bundle,
      JSON.stringify({
        id: entry.id,
        histUri: entry.histUri,
        ...(entry.title !== undefined ? { title: entry.title } : {}),
        visits: entry.visits.map((visit) => ({ date: visit.date, type: visit.type ?? 1 })),
        ...(entry.deleted ? { deleted: entry.deleted } : {}),
      })
    ),
    modified,
  }));
}

/** Wire-format Zen spaces BSOs (default-bundle CryptoWrapper cleartexts). */
function zenSpacesRecords(
  entries: Array<{ id: string; kind: string; data: Record<string, unknown> }>,
  modified = 1.0
) {
  return entries.map((entry) => ({
    id: entry.id,
    payload: envelope(
      DEFAULT_KEYS.bundle,
      JSON.stringify({ id: entry.id, kind: entry.kind, data: entry.data })
    ),
    modified,
  }));
}

function fixedRandomSource(guidSlots: number): RandomSource {
  const bytes = new Uint8Array(guidSlots * 9);
  for (let g = 0; g < guidSlots; g += 1) {
    let n = g + 0x11;
    for (let b = 0; b < 9; b += 1) {
      bytes[g * 9 + b] = n % 256;
      n = Math.floor(n / 256);
    }
  }
  let served = false;
  return {
    randomB64: async (count: number) => {
      if (served) throw new Error("test random source exhausted");
      served = true;
      return encodeBase64Url(bytes.slice(0, count));
    },
  };
}

class MockLocalAdapter implements LocalAdapter {
  incoming: LocalApplyOp[] = [];
  constructor(private snapshot: LocalBookmarkSnapshot) {}
  getLocalSnapshot(): LocalBookmarkSnapshot {
    return this.snapshot;
  }
  async applyIncoming(ops: LocalApplyOp[]): Promise<void> {
    this.incoming.push(...ops);
    for (const op of ops) {
      if (op.kind === "upsertBookmark") {
        const id = op.localId ?? `remote:${op.guid ?? "?"}`;
        const existing = this.snapshot.bookmarks.find((b) => b.id === id);
        if (existing) {
          existing.title = op.title;
          existing.url = op.url;
          existing.folderId = op.folderId;
        } else {
          this.snapshot.bookmarks.push({
            id,
            title: op.title,
            url: op.url,
            folderId: op.folderId,
          });
        }
      } else if (op.kind === "upsertFolder") {
        const id = op.localId ?? `remote-folder:${op.guid ?? "?"}`;
        const folder = this.snapshot.bookmarkFolders.find((f) => f.id === id);
        if (!op.title.trim()) throw Error("Empty folder name");
        const fields = { title: op.title, parentFolderId: op.parentFolderId };
        if (folder) Object.assign(folder, fields);
        else this.snapshot.bookmarkFolders.push({ id, ...fields });
      } else if (op.kind === "deleteBookmark") {
        this.snapshot.bookmarks = this.snapshot.bookmarks.filter((b) => b.id !== op.localId);
      } else if (op.kind === "deleteFolder") {
        const parent = this.snapshot.bookmarkFolders.find(f => f.id === op.localId)?.parentFolderId ?? "";
        this.snapshot.bookmarkFolders = this.snapshot.bookmarkFolders.filter(f => f.id !== op.localId);
        for (const f of this.snapshot.bookmarkFolders) if (f.parentFolderId === op.localId) f.parentFolderId = parent;
        for (const b of this.snapshot.bookmarks) if (b.folderId === op.localId) b.folderId = parent;
      } else if (op.kind === "setBookmarkFolder") {
        const existing = this.snapshot.bookmarks.find((b) => b.id === op.localId);
        if (existing) existing.folderId = op.folderId;
      } else if (op.kind === "reorderInFolder") {
        const inFolder = this.snapshot.bookmarks.filter(
          (b) => (b.folderId ?? "") === op.folderId
        );
        const others = this.snapshot.bookmarks.filter(
          (b) => (b.folderId ?? "") !== op.folderId
        );
        const byId = new Map(inFolder.map((b) => [b.id, b]));
        const ordered = op.orderedLocalIds
          .map((id) => byId.get(id))
          .filter((b): b is NonNullable<typeof b> => !!b);
        const rest = inFolder.filter((b) => !op.orderedLocalIds.includes(b.id));
        this.snapshot.bookmarks = [...others, ...ordered, ...rest];
      }
    }
  }
}

function localSnapshot(
  bookmarks: { id: string; title: string; url: string; folderId?: string }[],
  bookmarkFolders: { id: string; title: string }[] = []
): LocalBookmarkSnapshot {
  return {
    bookmarks: bookmarks.map((b) => ({ ...b })),
    bookmarkFolders: bookmarkFolders.map((f) => ({ ...f })),
  };
}

function postCalls(http: FakeHttp): HttpRequest[] {
  return http.calls.filter(
    (c) => c.method === "POST" && c.url.includes("/storage/bookmarks")
  );
}

function bookmarkGetCalls(http: FakeHttp): number {
  return http.calls.filter(
    (c) => c.method === "GET" && c.url.includes("/storage/bookmarks")
  ).length;
}

/** FxA token/profile + tokenserver + storage wiring. */
function scriptHttp(script: SyncServerScript) {
  const http = new FakeHttp();
  http.handler = async (request) => {
    if (request.url.startsWith(API_ENDPOINT) && !storageHawkMatches(request)) {
      http.storageHawkOk = false;
    }
    if (request.url === "https://oauth.accounts.firefox.com/v1/token") {
      if (!request.body?.includes(encodeURIComponent(REFRESH_TOKEN)))
        return { status: 400, body: JSON.stringify({ errno: 108 }) };
      return {
        status: 200,
        body: JSON.stringify({
          access_token: "access-" + (http.calls.length + 1),
          expires_in: 900,
          scope: "profile https://identity.mozilla.com/apps/oldsync",
        }),
      };
    }
    if (request.url === "https://profile.accounts.firefox.com/v1/profile") {
      return { status: 200, body: JSON.stringify({ email: "zen@example.com" }) };
    }
    if (request.url === TOKENSERVER_URL) {
      if (!request.headers?.Authorization?.startsWith("Bearer access-"))
        return { status: 401, body: "" };
      return {
        status: 200,
        headers: { "X-Timestamp": "1750000000" },
        body: JSON.stringify({
          id: "hawk-id",
          key: "hawk-key",
          api_endpoint: API_ENDPOINT,
          uid: 424242,
          hashed_fxa_uid: "hashed",
          duration: 3600,
        }),
      };
    }
    if (request.url === `${API_ENDPOINT}/info/collections`) {
      const status = script.infoStatus ?? 200;
      return {
        status,
        headers: script.infoHeaders,
        body:
          status === 200
            ? JSON.stringify({
                meta: script.metaCollectionsModified ?? 1.0,
                bookmarks: script.collectionsModified ?? 7.25,
                ...(script.tabsCollectionsModified !== undefined
                  ? { tabs: script.tabsCollectionsModified }
                  : {}),
                ...(script.historyCollectionsModified !== undefined
                  ? { history: script.historyCollectionsModified }
                  : {}),
                ...(script.spacesCollectionsModified !== undefined
                  ? { spaces: script.spacesCollectionsModified }
                  : {}),
              })
            : "",
      };
    }
    if (request.url === `${API_ENDPOINT}/storage/meta?full=1`) {
      const status = script.metaStatus ?? 200;
      if (status !== 200) return { status, body: "" };
      const records =
        script.metaRecords === null
          ? []
          : script.metaRecords ?? [bso("global", META_GLOBAL_CLEARTEXT)];
      return {
        status: 200,
        body: JSON.stringify(
          records.map((record) =>
            bso(record.id, record.payload, record.modified ?? 1.0)
          )
        ),
      };
    }
    if (request.url === `${API_ENDPOINT}/storage/crypto?full=1`) {
      const status = script.keysStatus ?? 200;
      if (status !== 200) return { status, body: "" };
      if (script.keysEnvelope === null) return { status: 200, body: JSON.stringify([]) };
      return {
        status: 200,
        body: JSON.stringify([bso("keys", script.keysEnvelope ?? KEYS_ENVELOPE)]),
      };
    }
    if (
      request.method === "GET" &&
      request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks?full=1`)
    ) {
      const status = script.bookmarksStatus ?? 200;
      if (status !== 200) return { status, body: "" };
      let records =
        script.bookmarksRecords ??
        BOOKMARK_PAYLOADS.map(([id, payload]) => bso(id, envelope(BOOKMARK_KEYS.bundle, payload)));
      let headers: Record<string, string> | undefined;
      if (script.bookmarksPages) {
        // Serve pages in GET order; every page but the last offers a
        // continuation offset (the request is already recorded in http.calls).
        const priorGets = http.calls.filter(
          (c) =>
            c.method === "GET" &&
            c.url.startsWith(`${API_ENDPOINT}/storage/bookmarks?`)
        ).length;
        const index = Math.min(priorGets - 1, script.bookmarksPages.length - 1);
        records = script.bookmarksPages[index]!;
        if (index < script.bookmarksPages.length - 1) {
          headers = { "X-Weave-Next-Offset": String(index + 1) };
        }
      }
      return {
        status: 200,
        headers,
        body: JSON.stringify(
          records.map((record) =>
            bso(record.id, record.payload, record.modified ?? 1.0)
          )
        ),
      };
    }
    if (
      request.method === "GET" &&
      request.url.startsWith(`${API_ENDPOINT}/storage/tabs?`)
    ) {
      const records = script.tabsRecords ?? [];
      return {
        status: 200,
        body: JSON.stringify(
          records.map((record) =>
            bso(record.id, record.payload, record.modified ?? 1.0)
          )
        ),
      };
    }
    if (
      request.method === "GET" &&
      request.url.startsWith(`${API_ENDPOINT}/storage/history?`)
    ) {
      const records = script.historyRecords ?? [];
      return {
        status: 200,
        body: JSON.stringify(
          records.map((record) =>
            bso(record.id, record.payload, record.modified ?? 1.0)
          )
        ),
      };
    }
    if (
      request.method === "GET" &&
      request.url.startsWith(`${API_ENDPOINT}/storage/spaces?`)
    ) {
      const records = script.spacesRecords ?? [];
      return {
        status: 200,
        body: JSON.stringify(
          records.map((record) =>
            bso(record.id, record.payload, record.modified ?? 1.0)
          )
        ),
      };
    }
    if (
      request.method === "POST" &&
      (request.url.startsWith(`${API_ENDPOINT}/storage/clients`) ||
        request.url.startsWith(`${API_ENDPOINT}/storage/tabs`))
    ) {
      const posted = JSON.parse(request.body ?? "[]") as Array<{ id: string }>;
      return {
        status: 200,
        headers: { "X-Last-Modified": "6.0" },
        body: JSON.stringify({
          modified: 6.0,
          success: posted.map((item) => item.id),
          failed: {},
        }),
      };
    }
    if (request.url === `${API_ENDPOINT}/info/configuration`) {
      return {
        status: 200,
        body: JSON.stringify({
          max_request_bytes: 266240,
          max_record_payload_bytes: 262144,
          max_post_records: 100,
          max_post_bytes: 2621440,
          max_total_records: 10000,
          max_total_bytes: 100000000,
        }),
      };
    }
    if (
      request.method === "POST" &&
      request.url.startsWith(`${API_ENDPOINT}/storage/meta`)
    ) {
      const modified = script.metaCollectionsModified ?? 1.0;
      return {
        status: 200,
        headers: { "X-Last-Modified": String(modified) },
        body: JSON.stringify({ modified, success: ["global"], failed: {} }),
      };
    }
    if (
      request.method === "POST" &&
      request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks`)
    ) {
      const status = script.postStatus ?? 200;
      if (status === 412) {
        return {
          status: 412,
          headers: { "X-Last-Modified": String(script.collectionsModified ?? 7.25) },
          body: JSON.stringify({}),
        };
      }
      const posted = JSON.parse(request.body ?? "[]") as Array<{ id: string }>;
      const modified = script.postModified ?? (script.collectionsModified ?? 7.25) + 1;
      return {
        status,
        headers: { "X-Last-Modified": String(modified), ...script.postHeaders },
        body: JSON.stringify({
          modified,
          success: posted.map((item) => item.id),
          failed: {},
        }),
      };
    }
    return { status: 404, body: "" };
  };
  return http;
}

function credentialsJson(email: string | null = null): string {
  return JSON.stringify({
    v: 1 as const,
    refreshToken: REFRESH_TOKEN,
    kSync: KSYNC,
    kid: "1750000000-kid",
    email,
  });
}

function connectedStore(script: SyncServerScript = {}) {
  const storage = new FakeStorage();
  storage.secrets = credentialsJson("zen@example.com");
  const http = scriptHttp(script);
  const store = new SyncStore(storage, http, { nonce: () => "nonce12345" });
  return { storage, http, store };
}

function connectedStoreWithAdapter(
  adapter: MockLocalAdapter,
  script: SyncServerScript = {},
  nowMs?: () => number
) {
  const storage = new FakeStorage();
  storage.secrets = credentialsJson("zen@example.com");
  const http = scriptHttp({ postModified: 8.5, ...script });
  const store = new SyncStore(storage, http, {
    nonce: () => "nonce12345",
    ...(nowMs ? { nowMs } : {}),
    localAdapter: adapter,
    randomSource: fixedRandomSource(32),
  });
  return { storage, http, store, adapter };
}

function mobileRemoteBookmarkRecords(
  bookmarkGuid: string,
  modifiedSeconds: number,
  title = "Remote",
  url = "https://remote.example"
) {
  const mobileCleartext = JSON.stringify({
    id: "mobile",
    type: "folder",
    title: "mobile",
    parentid: "places",
    children: [bookmarkGuid],
  });
  const bookmarkCleartext = JSON.stringify({
    id: bookmarkGuid,
    parentid: "mobile",
    parentName: "mobile",
    type: "bookmark",
    title,
    bmkUri: url,
  });
  return [
    {
      id: "mobile",
      payload: envelope(BOOKMARK_KEYS.bundle, mobileCleartext),
      modified: 1.0,
    },
    {
      id: bookmarkGuid,
      payload: envelope(BOOKMARK_KEYS.bundle, bookmarkCleartext),
      modified: modifiedSeconds,
    },
  ];
}

// ---------------------------------------------------------------------------
// tests

describe("persisted payload readers", () => {
  test("credentials round-trip and reject junk", () => {
    const parsed = readPersistedCredentials(credentialsJson("a@b.c"));
    expect(parsed?.refreshToken).toBe(REFRESH_TOKEN);
    expect(parsed?.email).toBe("a@b.c");
    expect(readPersistedCredentials("{nope")).toBeNull();
    expect(readPersistedCredentials(JSON.stringify({ v: 2 }))).toBeNull();
    expect(readPersistedCredentials(null)).toBeNull();
  });

  test("tree reader rejects junk but accepts a real persisted tree", () => {
    expect(readPersistedTree("not json")).toBeNull();
    expect(readPersistedTree(JSON.stringify({ roots: "x" }))).toBeNull();
    const tree = readPersistedTree(
      JSON.stringify({
        roots: [{ guid: "menu________", type: "folder" }],
        fetchedAt: 5,
        bookmarksModified: 7.25,
      })
    );
    expect(tree?.roots[0]?.guid).toBe("menu________");
    expect(tree?.bookmarksModified).toBe(7.25);
  });
});

describe("load()", () => {
  test("restores connection, email and tree from storage", async () => {
    const { storage, http, store } = connectedStore();
    storage.tree = JSON.stringify({
      roots: [{ guid: "menu________", type: "folder", title: "menu", children: [] }],
      fetchedAt: 5,
      bookmarksModified: 7.25,
    });
    await store.load();
    const state = store.getState();
    expect(state.connection).toBe("connected");
    expect(state.email).toBe("zen@example.com");
    expect(state.tree?.roots[0]?.guid).toBe("menu________");
    expect(http.calls.length).toBe(0); // load never touches the network (AC-6)
  });

  test("junk secrets leave the store disconnected without network", async () => {
    const storage = new FakeStorage();
    storage.secrets = "{broken";
    const http = new FakeHttp();
    const store = new SyncStore(storage, http);
    await store.load();
    expect(store.getState().connection).toBe("disconnected");
    expect(http.calls.length).toBe(0);
  });

  test("a corrupted tree channel does not discard valid credentials (F-G3S-5)", async () => {
    const { storage, store } = connectedStore();
    storage.readTree = async () => {
      throw new Error("sync tree file too large");
    };
    await store.load();
    const state = store.getState();
    expect(state.connection).toBe("connected");
    expect(state.email).toBe("zen@example.com");
    expect(state.tree).toBeNull(); // next sync rebuilds it
  });

  test("the first snapshot can arrive after a failed unlock without losing subsequent edits", async () => {
    const { storage, store } = connectedStore();
    const read = storage.readSecrets;
    storage.readSecrets = async () => { throw new Error("locked"); };
    await store.load();
    const snapshot = (title: string) => localSnapshot([{ id: "existing", title, url: "https://example.org" }]);
    store.trackBookmarks(snapshot("original"));
    store.trackBookmarks(snapshot("first edit"));
    store.trackBookmarks(snapshot("final edit"));
    expect(storage.outboundWrites).toHaveLength(0);
    storage.readSecrets = read;
    await store.load();
    expect(store.getState().connection).toBe("connected");
    expect(store.getState().pendingUploads).toBe(1);
    expect(store.trackBookmarks(snapshot("final edit"))).toBe(false);
  });

  test("an unreadable secrets channel stays disconnected without network (F-G3S-5)", async () => {
    const { storage, http, store } = connectedStore();
    storage.readSecrets = async () => {
      throw new Error("keystore unavailable");
    };
    await store.load();
    expect(store.getState().connection).toBe("disconnected");
    expect(http.calls.length).toBe(0);
    expect(store.getState().credentialsUnavailable).toBe(true);
    storage.readSecrets = async () => storage.secrets;
    await store.load();
    expect(store.getState().credentialsUnavailable).toBe(false);
    expect(store.getState().connection).toBe("connected");
    expect(store.getState().email).toBe("zen@example.com");
  });
});

describe("runSync", () => {
  test("full cycle: tokenserver → collections → keys → bookmarks → tree", async () => {
    const { store, storage, http } = connectedStore();
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.received).toBeGreaterThan(0);
    const state = store.getState();
    expect(state.tree).not.toBeNull();
    expect(state.lastSyncAtMs).not.toBeNull();
    expect(state.lastResult?.kind).toBe("ok");
    // Every storage GET carried a Hawk MAC computed over the requested URL
    // (endpoint path prefix included) — F-G3-1 regression pin.
    expect(http.storageHawkOk).toBe(true);
    const persisted = readPersistedTree(storage.tree);
    expect(persisted?.roots.length).toBe(1);
    expect(persisted?.roots[0]?.children?.map((c) => c.guid)).toEqual(["b1", "b2"]);
    expect(persisted?.bookmarksModified).toBe(7.25);
  });

  test("no-change cycle skips bookmark decryption entirely", async () => {
    const { store, http } = connectedStore();
    await store.load();
    await store.runSync();
    const bookmarkCalls = () =>
      http.calls.filter((c) => c.url.includes("/storage/bookmarks")).length;
    const afterFirst = bookmarkCalls();
    const second = await store.runSync();
    expect(second.kind).toBe("ok");
    if (second.kind === "ok") {
      expect(second.received).toBe(0);
      expect(second.uploaded).toBe(0);
    }
    expect(bookmarkCalls()).toBe(afterFirst);
  });

  test("storage 401 recovers exactly once via token refresh + tokenserver", async () => {
    const { store, http } = connectedStore();
    await store.load();
    let infoCalls = 0;
    const original = http.handler;
    http.handler = async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections`) {
        infoCalls += 1;
        if (infoCalls === 1) return { status: 401, body: "" };
      }
      return original(request);
    };
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    expect(http.calls.filter((c) => c.url === TOKENSERVER_URL).length).toBe(2);
    expect(
      http.calls.filter(
        (c) => c.url.includes("oauth.accounts.firefox.com") && c.method === "POST"
      ).length
    ).toBeGreaterThanOrEqual(1);
  });

  test("persistent 401 becomes an auth error", async () => {
    const { store } = connectedStore({ infoStatus: 401 });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("auth");
    // The connection itself survives; the UI offers reconnect.
    expect(store.getState().connection).toBe("connected");
  });

  test("network failure (TypeError) classifies as network", async () => {
    const storage = new FakeStorage();
    storage.secrets = credentialsJson();
    const http = new FakeHttp();
    http.handler = async () => {
      throw new TypeError("connection refused");
    };
    const store = new SyncStore(storage, http);
    await store.load();
    expect((await store.runSync()).kind).toBe("network");
  });

  test("timeout classifies as network", async () => {
    const storage = new FakeStorage();
    storage.secrets = credentialsJson();
    const http = new FakeHttp();
    http.handler = () => new Promise<HttpResponse>(() => {}); // never resolves
    const store = new SyncStore(storage, http, { timeoutMs: 30 });
    await store.load();
    expect((await store.runSync()).kind).toBe("network");
  });

  test("Retry-After on a failed info fetch surfaces a server result", async () => {
    const { store, http } = connectedStore({
      infoStatus: 503,
      infoHeaders: { "Retry-After": "120" },
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("server");
    if (result.kind !== "ok") expect(result.retryAfterSeconds).toBe(120);
    // The backoff stops the cycle before any collection fetch.
    expect(http.calls.filter((c) => c.url.includes("/storage/")).length).toBe(0);
  });

  test("a 200 with a backoff hint still uses the data", async () => {
    const { store } = connectedStore({
      infoHeaders: { "X-Weave-Backoff": "60" },
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    expect(store.getState().tree).not.toBeNull();
  });

  test("5xx without Retry-After is a plain server error", async () => {
    const { store } = connectedStore({ infoStatus: 503 });
    await store.load();
    expect((await store.runSync()).kind).toBe("server");
  });

  test("undecryptable crypto/keys is a protocol error and keeps the old tree", async () => {
    const { store, http } = connectedStore();
    await store.load();
    await store.runSync(); // populate tree first
    const treeBefore = store.getState().tree;
    const wrongBundle = bundleFromKeys();
    let bumped = false;
    const original = http.handler;
    http.handler = chainHandlers(original, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections`) {
        bumped = true;
        return { status: 200, body: JSON.stringify({ bookmarks: 9.5 }) };
      }
      if (request.url === `${API_ENDPOINT}/storage/crypto?full=1` && bumped) {
        return {
          status: 200,
          body: JSON.stringify([bso("keys", envelope(wrongBundle.bundle, KEYS_PAYLOAD))]),
        };
      }
      return undefined;
    });
    const result = await store.runSync();
    expect(result.kind).toBe("protocol");
    expect(store.getState().tree).toBe(treeBefore);
  });

  test("missing keys record is a protocol error", async () => {
    const { store } = connectedStore({ keysEnvelope: null, collectionsModified: 9.5 });
    await store.load();
    expect((await store.runSync()).kind).toBe("protocol");
  });

  test("concurrent calls share one flight", async () => {
    const { store, http } = connectedStore();
    await store.load();
    const [a, b] = await Promise.all([store.runSync(), store.runSync()]);
    expect(a).toEqual(b);
    expect(http.calls.filter((c) => c.url.includes("/info/collections")).length).toBe(1);
  });

  test("disconnected store never touches the network", async () => {
    const http = new FakeHttp();
    const store = new SyncStore(new FakeStorage(), http);
    const result = await store.runSync();
    expect(result.kind).toBe("protocol");
    expect(http.calls.length).toBe(0);
  });
});

describe("connect()", () => {
  function connectFixture() {
    const storage = new FakeStorage();
    const http = new FakeHttp();
    const { url, request } = buildAuthorizationFlow(randomBytes);
    const scoped = JSON.stringify({
      "https://identity.mozilla.com/apps/oldsync": {
        kty: "oct",
        scope: "https://identity.mozilla.com/apps/oldsync",
        k: KSYNC,
        kid: "1750000000-kid",
      },
    });
    const jwe = keysJweFor(request.keys, scoped);
    return { storage, http, url, request, jwe };
  }

  test("exchange → keys_jwe → credentials persisted, email fetched", async () => {
    const { storage, http, url, request, jwe } = connectFixture();
    let sawVerifier = false;
    http.handler = async (call) => {
      if (call.url === "https://oauth.accounts.firefox.com/v1/token") {
        sawVerifier = !!call.body?.includes("code_verifier=");
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "access-1",
            refresh_token: REFRESH_TOKEN,
            expires_in: 900,
            keys_jwe: jwe,
            scope: "profile https://identity.mozilla.com/apps/oldsync",
          }),
        };
      }
      if (call.url === "https://profile.accounts.firefox.com/v1/profile") {
        return { status: 200, body: JSON.stringify({ email: "zen@example.com" }) };
      }
      return { status: 404, body: "" };
    };
    const store = new SyncStore(storage, http);
    await store.connect(request, "the-auth-code");
    expect(sawVerifier).toBe(true);
    const state = store.getState();
    expect(state.connection).toBe("connected");
    expect(state.email).toBe("zen@example.com");
    const persisted = readPersistedCredentials(storage.secrets);
    expect(persisted?.kSync).toBe(KSYNC);
    expect(persisted?.kid).toBe("1750000000-kid");
    expect(persisted?.refreshToken).toBe(REFRESH_TOKEN);
    // The tree channel is untouched by connect.
    expect(storage.treeWrites.length).toBe(0);
    expect(url).toContain("accounts.firefox.com/authorization");
  });

  test("duplicate connect calls share the single flight", async () => {
    const { storage, http, request, jwe } = connectFixture();
    http.handler = async () => ({
      status: 200,
      body: JSON.stringify({
        access_token: "access-1",
        refresh_token: REFRESH_TOKEN,
        expires_in: 900,
        keys_jwe: jwe,
        scope: "profile",
      }),
    });
    const store = new SyncStore(storage, http);
    await Promise.all([store.connect(request, "code-1"), store.connect(request, "code-2")]);
    expect(
      http.calls.filter((c) => c.url.includes("oauth.accounts.firefox.com")).length
    ).toBe(1);
  });

  test("fxa 400 (invalid grant) classifies as auth and stays disconnected", async () => {
    const { storage, http, request } = connectFixture();
    http.handler = async () => ({
      status: 400,
      body: JSON.stringify({ errno: 105 }),
    });
    const store = new SyncStore(storage, http);
    await expect(store.connect(request, "bad-code")).rejects.toThrow();
    expect(store.getState().connection).toBe("disconnected");
    expect(storage.secretsWrites.length).toBe(0);
  });

  test("a failed credentials save never connects — no session-only state (F-G3S-2)", async () => {
    const { storage, http, request, jwe } = connectFixture();
    http.handler = async () => ({
      status: 200,
      body: JSON.stringify({
        access_token: "access-1",
        refresh_token: REFRESH_TOKEN,
        expires_in: 900,
        keys_jwe: jwe,
        scope: "profile",
      }),
    });
    storage.saveSecrets = async () => {
      throw new Error("keystore rejected the write");
    };
    const store = new SyncStore(storage, http);
    await expect(store.connect(request, "code")).rejects.toThrow(
      "keystore rejected the write"
    );
    const state = store.getState();
    expect(state.connection).toBe("disconnected");
    expect(state.email).toBeNull();
    // And the session-only credentials are gone: no network on a later sync.
    const callsAfterFailure = http.calls.length;
    const result = await store.runSync();
    expect(result.kind).toBe("protocol");
    expect(http.calls.length).toBe(callsAfterFailure);
  });

  test("a disconnect racing the code exchange cancels the connection (F-G3S-7)", async () => {
    const { storage, http, request, jwe } = connectFixture();
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    http.handler = async (call) => {
      if (call.url === "https://oauth.accounts.firefox.com/v1/token") {
        await gate;
        return {
          status: 200,
          body: JSON.stringify({
            access_token: "access-1",
            refresh_token: REFRESH_TOKEN,
            expires_in: 900,
            keys_jwe: jwe,
            scope: "profile",
          }),
        };
      }
      return { status: 404, body: "" };
    };
    const store = new SyncStore(storage, http);
    const connecting = store.connect(request, "code");
    // Let the flight park inside the gated token exchange, then cancel it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await store.disconnect();
    release!();
    await connecting;
    const state = store.getState();
    expect(state.connection).toBe("disconnected");
    expect(state.email).toBeNull();
    expect(storage.secretsWrites.length).toBe(0);
  });
});

describe("disconnect()", () => {
  test("failed credential deletion preserves queued edits across restart", async () => {
    const { storage, store, http } = connectedStore();
    await store.load();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const save = storage.saveOutbound;
    storage.saveOutbound = async json => { await gate; await save(json); };
    store.noteLocalChange("one");
    await Promise.resolve();
    store.noteLocalChange("two");
    storage.clearSecrets = async () => { throw new Error("locked"); };
    let surfaced = false;
    const disconnect = store.disconnect().catch(error => { surfaced = true; return error; });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(surfaced).toBe(false);
    release();
    expect(await disconnect).toEqual(new Error("locked"));
    const restarted = new SyncStore(storage, http);
    await restarted.load();
    expect(restarted.getState().connection).toBe("connected");
    expect(restarted.getState().pendingUploads).toBe(2);
  });

  for (const channel of ["clearTree", "clearOutbound"] as const) {
    test(`retry ${channel} after credentials have already been deleted`, async () => {
      const { storage, store } = connectedStore();
      await store.load();
      await store.runSync();
      const clear = storage[channel];
      storage[channel] = async () => { throw new Error("storage unavailable"); };
      await expect(store.disconnect()).rejects.toThrow("storage unavailable");
      expect(storage.secrets).toBeNull();
      expect(store.getState().connection).toBe("disconnected");
      storage[channel] = clear;
      await store.disconnect();
      expect(storage.tree).toBeNull();
      expect(storage.outbound).toBeNull();
    });
  }

  test("a locked credential store keeps the connection and tree available for retry", async () => {
    const { store, storage } = connectedStore();
    await store.load();
    await store.runSync();
    const before = store.getState();
    const clear = storage.clearSecrets;
    storage.clearSecrets = async () => { throw new Error("locked"); };
    const pending = store.disconnect();
    expect(store.disconnect()).toBe(pending);
    await expect(pending).rejects.toThrow("locked");
    expect(store.getState()).toEqual(before);
    expect(storage.secrets).not.toBeNull();
    expect(storage.treeClears).toBe(0);
    storage.clearSecrets = clear;
    await store.disconnect();
    expect(storage.secrets).toBeNull();
    expect(store.getState().connection).toBe("disconnected");
  });

  test("clears both channels and resets state", async () => {
    const { store, storage } = connectedStore();
    await store.load();
    await store.runSync();
    expect(storage.tree).not.toBeNull();
    await store.disconnect();
    const state = store.getState();
    expect(state.connection).toBe("disconnected");
    expect(state.tree).toBeNull();
    expect(state.email).toBeNull();
    expect(state.lastResult).toBeNull();
    expect(storage.secretsClears).toBe(1);
    expect(storage.treeClears).toBe(1);
    expect(storage.secrets).toBeNull();
    expect(storage.tree).toBeNull();
    // A later runSync is a no-op — no reconnection, no network.
    await store.runSync();
  });

  test("a sync completing after disconnect does not resurrect the tree (F-G3S-6)", async () => {
    const { store, storage, http } = connectedStore();
    await store.load();
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const base = http.handler;
    http.handler = async (request) => {
      if (request.url.includes("storage/bookmarks")) await gate;
      return base(request);
    };
    const syncing = store.runSync();
    // Park the flight inside the gated bookmarks fetch, then disconnect.
    // disconnect awaits the in-flight sync (outbound bookkeeping) before
    // clearing channels, so the sync may persist briefly — final state must
    // still be wiped.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const disconnecting = store.disconnect();
    release!();
    const result = await syncing;
    await disconnecting;
    expect(result.kind).toBe("ok");
    const state = store.getState();
    expect(state.connection).toBe("disconnected");
    expect(state.tree).toBeNull();
    expect(state.lastResult).toBeNull();
    expect(storage.tree).toBeNull();
    expect(storage.secrets).toBeNull();
  });
});

describe("storage channel isolation (V-5)", () => {
  test("credentials never appear in the tree channel and vice versa", async () => {
    const { store, storage } = connectedStore();
    await store.load();
    await store.runSync();
    const tokenMarkers = [REFRESH_TOKEN, KSYNC, "1750000000-kid"];
    for (const write of storage.treeWrites) {
      for (const marker of tokenMarkers) {
        expect(write.includes(marker)).toBe(false);
      }
    }
    for (const write of storage.secretsWrites) {
      expect(write.includes("menu________")).toBe(false);
      expect(write.includes("https://one.example")).toBe(false);
      expect(write.includes("roots")).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Upload orchestration matrix (V-4 / T-6) — SyncStore receive → merge → POST

function wireBookmarks(records: BookmarkRecord[], modified = 1) {
  return records.map(r => bso(r.id, envelope(BOOKMARK_KEYS.bundle, JSON.stringify(r)), modified));
}

function postedBookmarks(http: FakeHttp): BookmarkRecord[] {
  return postCalls(http).flatMap(call => {
    const records: { id: string; payload: string }[] = JSON.parse(call.body!);
    return records.map(r => JSON.parse(decryptRecordCleartext(BOOKMARK_KEYS.bundle, { ...r, modified: 1 })));
  });
}

function folderRecord(id: string, parentid: string, ...children: string[]): BookmarkRecord {
  return { id, type: "folder", title: id, parentid, children };
}

function syncedAdapter(store: SyncStore, snapshot: LocalBookmarkSnapshot) {
  const adapter = new MockLocalAdapter(snapshot);
  store.setLocalAdapter({ getLocalSnapshot: () => snapshot, async applyIncoming(ops) {
    const before = structuredClone(snapshot);
    await adapter.applyIncoming(ops);
    store.noteBookmarkChanges(before, snapshot, true);
    for (const op of ops) {
      if ((op.kind === "upsertBookmark" || op.kind === "upsertFolder") && op.guid && !op.localId) {
        store.assignRemoteGuid(`${op.kind === "upsertFolder" ? "remote-folder" : "remote"}:${op.guid}`, op.guid);
      }
    }
  } });
}

for (const reverse of [true, false]) test(`one flight publishes both sides of dependent moves (reverse: ${reverse})`, async () => {
  const initial = [folderRecord("mobile", "places", ...(reverse ? ["a"] : ["x", "a", "b"])),
    folderRecord("a", "mobile", ...(reverse ? ["b", "doc"] : ["doc"])), folderRecord("b", reverse ? "a" : "mobile"),
    { id: "doc", type: "bookmark", title: "Doc", bmkUri: "https://doc.example", parentid: "a" },
    ...(reverse ? [] : [folderRecord("x", "mobile")])];
  const { store, http, storage } = connectedStore({ bookmarksRecords: wireBookmarks(initial) });
  const snapshot = localSnapshot([]);
  syncedAdapter(store, snapshot);
  await store.load();
  await store.runSync();
  const id = (name: string) => `remote-folder:${name}`;
  const before = structuredClone(snapshot);
  for (const [name, parent] of Object.entries(reverse ? { a: "b", b: "" } : { a: "x", b: "a" })) {
    snapshot.bookmarkFolders.find(f => f.id === id(name))!.parentFolderId = parent ? id(parent) : "";
  }
  store.noteBookmarkChanges(before, snapshot);
  const result = await store.runSync();
  expect(result.kind).toBe("ok");
  const server = new Map([...initial, ...postedBookmarks(http)].map(r => [r.id, r]));
  expect(server.get("mobile")?.children).toEqual([reverse ? "b" : "x"]);
  expect(server.get("a")).toMatchObject({ parentid: reverse ? "b" : "x", children: reverse ? ["doc"] : ["doc", "b"] });
  expect(server.get("b")).toMatchObject({ parentid: reverse ? "mobile" : "a", children: reverse ? ["a"] : [] });
  expect(store.getState().pendingUploads).toBe(0);
  expect(deserializeOutbound(storage.outbound)?.retryUpload).toBeUndefined();
  expect(readPersistedTree(storage.tree)?.roots.find(r => r.guid === "mobile")?.children?.[0]?.guid).toBe(reverse ? "b" : "x");
  expect(postCalls(http).length).toBeLessThanOrEqual(3);
  expect(postCalls(http).slice(1).every(c => c.headers?.["X-If-Unmodified-Since"] === "8.25")).toBe(true);
  const peer = connectedStore({ bookmarksRecords: wireBookmarks([...server.values()]) });
  const remote = localSnapshot([]);
  syncedAdapter(peer.store, remote);
  await peer.store.load();
  expect(await peer.store.runSync()).toMatchObject({ kind: "ok", uploaded: 0 });
  expect(remote.bookmarkFolders).toEqual(expect.arrayContaining(snapshot.bookmarkFolders));
  expect(remote.bookmarks).toEqual(snapshot.bookmarks);
});

test("a partial ACK stops dependent moves until a later sync and preserves the original GUIDs", async () => {
  const records = [folderRecord("mobile", "places", "a"), folderRecord("a", "mobile", "b"), folderRecord("b", "a")];
  const { store, http, storage } = connectedStore({ bookmarksRecords: wireBookmarks(records) });
  const snapshot = localSnapshot([]);
  syncedAdapter(store, snapshot);
  await store.load();
  await store.runSync();
  for (const f of snapshot.bookmarkFolders) {
    f.parentFolderId = f.title === "a" ? "remote-folder:b" : "";
    store.noteLocalChange(f.id);
  }
  http.handler = chainHandlers(http.handler, async req => req.method === "POST" && req.url.includes("/storage/bookmarks") ? {
    status: 200, headers: { "X-Last-Modified": "8" }, body: JSON.stringify({ success: ["mobile"], failed: { b: "rejected" }, modified: 8 }),
  } : undefined);
  expect(await store.runSync()).toMatchObject({ kind: "ok", uploaded: 1 });
  expect(postCalls(http)).toHaveLength(1);
  expect(postedBookmarks(http).some(r => r.id === "a")).toBe(false);
  const saved = deserializeOutbound(storage.outbound)!;
  expect(saved.remoteRaw.b?.cleartext.parentid).toBe("a");
  expect(saved.retryUpload).toBe(true);
  const next = new SyncStore(storage, scriptHttp({ collectionsModified: 8 }));
  syncedAdapter(next, snapshot);
  await next.load();
  expect((await next.runSync()).kind).toBe("ok");
  const settled = deserializeOutbound(storage.outbound)!;
  expect(settled.remoteRaw.a?.cleartext.parentid).toBe("b");
  expect(settled.remoteRaw.b?.cleartext.children).toEqual(["a"]);
  expect(settled.guidByLocalId).toEqual(saved.guidByLocalId);
});

for (const status of [200, 412]) for (const edit of [false, true]) test(`delayed child tombstone after native promotion and restart (POST ${status}, new user edit: ${edit})`, async () => {
  const script: SyncServerScript = { collectionsModified: 1, bookmarksRecords: wireBookmarks([
    folderRecord("mobile", "places", "gp"), folderRecord("gp", "mobile", "gc"), folderRecord("gc", "gp"),
  ]) };
  const { storage, http } = connectedStore(script);
  const snapshot = localSnapshot([]);
  const start = async () => {
    const store = new SyncStore(storage, http, { nowMs: () => 500_000 });
    syncedAdapter(store, snapshot);
    await store.load();
    return store;
  };
  const store = await start();
  await store.runSync();
  script.collectionsModified = 100;
  script.bookmarksRecords = wireBookmarks([{ id: "gp", deleted: true }], 100);
  script.postStatus = status;
  script.postModified = 100.5;
  await store.runSync();
  expect(snapshot.bookmarkFolders).toEqual([{ id: "remote-folder:gc", parentFolderId: "", title: "gc" }]);
  expect(deserializeOutbound(storage.outbound)?.dirty["remote-folder:gc"]?.changedAtMs).toBeLessThanOrEqual(100_000);
  await store.runSync();
  expect(postedBookmarks(http).find(r => r.id === "gc")?.parentid).toBe("mobile");
  expect(postedBookmarks(http).find(r => r.id === "mobile")?.children).toEqual(["gc"]);
  expect(!!deserializeOutbound(storage.outbound)?.dirty["remote-folder:gc"]).toBe(status === 412);
  script.collectionsModified = 101;
  script.bookmarksRecords = wireBookmarks([{ id: "gc", deleted: true }], 100);
  script.postStatus = 200;
  const restarted = await start();
  if (edit) {
    snapshot.bookmarkFolders[0]!.title = "Edited";
    restarted.noteLocalChange("remote-folder:gc", 510_000);
  }
  http.calls = [];
  expect((await restarted.runSync()).kind).toBe("ok");
  expect(snapshot.bookmarkFolders.map(f => f.title)).toEqual(edit ? ["Edited"] : []);
  expect(postedBookmarks(http).filter(r => r.id === "gc").map(r => r.title)).toEqual(edit ? ["Edited"] : []);
});

for (const remove of [false, true]) test(`live ACK cannot clear a user change made during POST (delete: ${remove})`, async () => {
  const script = { collectionsModified: 1, bookmarksRecords: wireBookmarks([folderRecord("mobile", "places", "f"), folderRecord("f", "mobile")]) };
  const { store, http } = connectedStore(script);
  const snapshot = localSnapshot([]);
  syncedAdapter(store, snapshot);
  await store.load();
  await store.runSync();
  const row = snapshot.bookmarkFolders[0]!;
  row.title = "First";
  store.noteLocalChange(row.id, 3000);
  http.handler = chainHandlers(http.handler, async request => {
    if (request.method === "POST" && request.url.includes("/storage/bookmarks") && script.collectionsModified === 1) {
      const before = structuredClone(snapshot);
      if (remove) snapshot.bookmarkFolders = [];
      else row.title = "Second";
      store.noteBookmarkChanges(before, snapshot);
    }
    return undefined;
  });
  await store.runSync();
  expect(store.getState().pendingUploads).toBe(1);
  script.collectionsModified = 2;
  await store.runSync();
  expect(postedBookmarks(http).at(-1)).toMatchObject(remove ? { id: "f", deleted: true } : { id: "f", title: "Second" });
  expect(store.getState().pendingUploads).toBe(0);
});

test("blank remote titles have stable native display values without writing the fallbacks back", async () => {
  const records = [folderRecord("mobile", "places", "f"), { ...folderRecord("f", "mobile", "page"), title: "  ", custom: 3 },
    { id: "page", parentid: "f", type: "bookmark", title: "", bmkUri: "https://blank.example" }];
  const { store, http } = connectedStore({ bookmarksRecords: wireBookmarks(records) });
  const snapshot = localSnapshot([]);
  syncedAdapter(store, snapshot);
  await store.load();
  expect(await store.runSync()).toMatchObject({ kind: "ok", uploaded: 0 });
  expect(snapshot.bookmarkFolders[0]?.title).toBe("Folder");
  expect(snapshot.bookmarks[0]?.title).toBe("https://blank.example");
  snapshot.bookmarks[0]!.folderId = "";
  store.noteLocalChange(snapshot.bookmarks[0]!.id);
  await store.runSync();
  expect(postedBookmarks(http).find(r => r.id === "f")).toMatchObject({ children: [], title: "  ", custom: 3 });
  expect(postedBookmarks(http).find(r => r.id === "page")).toMatchObject({ title: "", parentid: "mobile" });
  snapshot.bookmarkFolders[0]!.title = "My title";
  store.noteLocalChange(snapshot.bookmarkFolders[0]!.id);
  await store.runSync();
  expect(postedBookmarks(http).at(-1)).toMatchObject({ id: "f", title: "My title" });
});

test("interruption after first tree save does not strand unbound local records on an unchanged restart", async () => {
  const snapshot = localSnapshot([{ id: "local", title: "Local", url: "https://local.example", folderId: "parent" }], [{ id: "parent", title: "Parent" }]);
  const { store, storage, http } = connectedStore({ bookmarksRecords: wireBookmarks([
    folderRecord("mobile", "places", "remote"), folderRecord("remote", "mobile"),
  ]) });
  syncedAdapter(store, snapshot);
  const save = storage.saveTree;
  storage.saveTree = async json => { await save(json); throw Error("interrupted"); };
  await store.load();
  await store.runSync();
  expect(postCalls(http)).toHaveLength(0);
  expect(deserializeOutbound(storage.outbound)?.localIdByGuid.remote).toBe("remote-folder:remote");
  storage.saveTree = save;
  const restarted = new SyncStore(storage, http);
  syncedAdapter(restarted, snapshot);
  await restarted.load();
  expect(await restarted.runSync()).toMatchObject({ kind: "ok", uploaded: 3 });
  const saved = deserializeOutbound(storage.outbound)!;
  expect(saved.remoteRaw.mobile?.cleartext.children).toEqual(["remote", saved.guidByLocalId.parent]);
  expect(saved.remoteRaw[saved.guidByLocalId.local!]!.cleartext.parentid).toBe(saved.guidByLocalId.parent);
  expect(bookmarkGetCalls(http)).toBe(1);
});

describe("upload orchestration (V-4)", () => {
  test("D10 initial full upload marks local snapshot dirty and POSTs bookmarks", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([
        { id: "lb1", title: "One", url: "https://local-one.example" },
        { id: "lb2", title: "Two", url: "https://local-two.example" },
      ])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {
      postModified: 8.5,
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.uploaded).toBeGreaterThan(0);
    expect(postCalls(http).length).toBeGreaterThan(0);
    expect(http.storageHawkOk).toBe(true);
    const outbound = deserializeOutbound(storage.outbound);
    expect(Object.keys(outbound?.dirty ?? {}).length).toBe(0);
    expect(store.getState().pendingUploads).toBe(0);
    const tree = readPersistedTree(storage.tree);
    expect(tree?.bookmarksModified).toBe(8.5);
  });

  test("early-skip still uploads when noteLocalChange dirtied outbound", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://local-one.example" }])
    );
    const { store, http } = connectedStoreWithAdapter(adapter, {
      collectionsModified: 8.5,
      postModified: 8.5,
    });
    await store.load();
    await store.runSync();
    const getsAfterFirst = bookmarkGetCalls(http);
    store.noteLocalChange("lb1", 5_000_000_001);
    expect(store.getState().pendingUploads).toBe(1);
    const second = await store.runSync();
    expect(second.kind).toBe("ok");
    if (second.kind === "ok") expect(second.uploaded).toBeGreaterThan(0);
    expect(bookmarkGetCalls(http)).toBe(getsAfterFirst);
    expect(postCalls(http).length).toBeGreaterThanOrEqual(2);
  });

  test("LWW remote wins: older dirty local yields to newer remote without re-upload", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "Local", url: "https://local.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {}, () => 5_000_000_000);
    await store.load();
    await store.runSync();
    const mappedGuid = deserializeOutbound(storage.outbound)?.guidByLocalId.lb1;
    expect(mappedGuid).toBeTruthy();
    const postsAfterFirst = postCalls(http).length;

    const base = http.handler;
    let useLwwRemote = false;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections`) {
        if (useLwwRemote) {
          return { status: 200, body: JSON.stringify({ meta: 1.0, bookmarks: 9.0 }) };
        }
      }
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks?`) &&
        useLwwRemote
      ) {
        const records = mobileRemoteBookmarkRecords(
          mappedGuid!,
          4.0,
          "Remote wins",
          "https://r.example"
        );
        return {
          status: 200,
          body: JSON.stringify(
            records.map((r) => bso(r.id, r.payload, r.modified ?? 1.0))
          ),
        };
      }
      if (
        request.method === "POST" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks`) &&
        useLwwRemote
      ) {
        return { status: 404, body: "" };
      }
      return undefined;
    });

    adapter.incoming = [];
    store.noteLocalChange("lb1", 1_000);
    useLwwRemote = true;
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.uploaded).toBe(0);
    expect(adapter.incoming.some((op) => op.kind === "upsertBookmark")).toBe(true);
    expect(deserializeOutbound(storage.outbound)?.dirty.lb1).toBeUndefined();
    expect(postCalls(http).length).toBe(postsAfterFirst);
  });

  test("LWW local wins: newer dirty local is kept and uploaded", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "Local", url: "https://local.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {}, () => 5_000_000_000);
    await store.load();
    await store.runSync();
    const mappedGuid = deserializeOutbound(storage.outbound)?.guidByLocalId.lb1!;
    const postsAfterFirst = postCalls(http).length;

    const base = http.handler;
    let lwwRound = false;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections` && lwwRound) {
        return { status: 200, body: JSON.stringify({ meta: 1.0, bookmarks: 9.0 }) };
      }
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks?`) &&
        lwwRound
      ) {
        const records = mobileRemoteBookmarkRecords(
          mappedGuid,
          2.0,
          "Stale remote",
          "https://old.example"
        );
        return {
          status: 200,
          body: JSON.stringify(
            records.map((r) => bso(r.id, r.payload, r.modified ?? 1.0))
          ),
        };
      }
      return undefined;
    });

    adapter.incoming = [];
    store.noteLocalChange("lb1", 9_000);
    lwwRound = true;
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.uploaded).toBeGreaterThan(0);
    expect(postCalls(http).length).toBeGreaterThan(postsAfterFirst);
    expect(deserializeOutbound(storage.outbound)?.dirty.lb1).toBeUndefined();
    expect(adapter.incoming.filter((op) => op.kind === "upsertBookmark")).toHaveLength(0);
  });

  test("LWW tie on timestamps: remote wins (PLAN §2)", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "Local", url: "https://local.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {}, () => 5_000_000_000);
    await store.load();
    await store.runSync();
    const mappedGuid = deserializeOutbound(storage.outbound)?.guidByLocalId.lb1!;
    const base = http.handler;
    let tieRound = false;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections` && tieRound) {
        return { status: 200, body: JSON.stringify({ meta: 1.0, bookmarks: 9.0 }) };
      }
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks?`) &&
        tieRound
      ) {
        const records = mobileRemoteBookmarkRecords(
          mappedGuid,
          2.0,
          "Tie remote",
          "https://tie.example"
        );
        return {
          status: 200,
          body: JSON.stringify(
            records.map((r) => bso(r.id, r.payload, r.modified ?? 1.0))
          ),
        };
      }
      return undefined;
    });
    adapter.incoming = [];
    store.noteLocalChange("lb1", 2_000);
    tieRound = true;
    await store.runSync();
    expect(adapter.incoming.some((op) => op.kind === "upsertBookmark")).toBe(true);
    expect(deserializeOutbound(storage.outbound)?.dirty.lb1).toBeUndefined();
  });

  test("412 on POST aborts as server and preserves dirty outbound", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {
      collectionsModified: 8.5,
      postModified: 8.5,
    });
    await store.load();
    await store.runSync();
    store.noteLocalChange("lb1", 6_000_000_000);
    const base = http.handler;
    let rejectPost = true;
    http.handler = chainHandlers(base, async (request) => {
      if (
        rejectPost &&
        request.method === "POST" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks`)
      ) {
        return {
          status: 412,
          headers: { "X-Last-Modified": "8.5" },
          body: JSON.stringify({}),
        };
      }
      return undefined;
    });
    const result = await store.runSync();
    expect(result.kind).toBe("server");
    if (result.kind !== "ok") expect(result.retryAfterSeconds).toBeNull();
    expect(store.getState().pendingUploads).toBeGreaterThan(0);
    expect(deserializeOutbound(storage.outbound)?.dirty.lb1).toBeDefined();
  });

  test("tombstone upload ack clears pendingDeletes", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter);
    await store.load();
    await store.runSync();
    store.noteLocalDelete("lb1", 6_100_000_000);
    expect(store.getState().pendingUploads).toBe(1);
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const post = postCalls(http).at(-1);
    expect(post?.body).toBeDefined();
    const posted = JSON.parse(post!.body!) as Array<{ id: string; payload: string }>;
    const tombstone = posted.find((item) => {
      const cleartext = decryptRecordCleartext(BOOKMARK_KEYS.bundle, {
        id: item.id,
        payload: item.payload,
        modified: 1,
      });
      return cleartext.includes('"deleted":true');
    });
    expect(tombstone).toBeDefined();
    const outbound = deserializeOutbound(storage.outbound);
    expect(outbound?.pendingDeletes.lb1).toBeUndefined();
    expect(store.getState().pendingUploads).toBe(0);
  });

  test("disconnect clears outbound channel after upload bookkeeping", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store, storage } = connectedStoreWithAdapter(adapter);
    await store.load();
    await store.runSync();
    store.noteLocalChange("lb2", 6_000_000_000);
    expect(storage.outboundWrites.length).toBeGreaterThan(0);
    await store.disconnect();
    expect(storage.outboundClears).toBe(1);
    expect(storage.outbound).toBeNull();
    expect(store.getState().pendingUploads).toBe(0);
  });

  test("runSync exposes pendingUploads and ok result received/uploaded counts", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store } = connectedStoreWithAdapter(adapter, {
      collectionsModified: 8.5,
      postModified: 8.5,
    });
    await store.load();
    await store.runSync();
    store.noteLocalChange("lb1", 6_000_000_001);
    expect(store.getState().pendingUploads).toBe(1);
    const syncingSeen: boolean[] = [];
    const unsubscribe = store.subscribe(() => syncingSeen.push(store.getState().syncing));
    const result = await store.runSync();
    unsubscribe();
    expect(syncingSeen).toContain(true);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") {
      expect(result.received).toBe(0);
      expect(result.uploaded).toBeGreaterThan(0);
    }
    expect(store.getState().pendingUploads).toBe(0);
  });

  test("mobile-rooted remote bookmark triggers applyIncoming (echo/merge)", async () => {
    const adapter = new MockLocalAdapter(localSnapshot([]));
    const script = {
      collectionsModified: 7.5,
      bookmarksRecords: mobileRemoteBookmarkRecords("remoteguid01", 5.0),
    };
    const { store } = connectedStoreWithAdapter(adapter, script);
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.received).toBeGreaterThanOrEqual(1);
    expect(adapter.incoming.some((op) => op.kind === "upsertBookmark")).toBe(true);
  });

  test("P0: initial upload forces receive when tree cache matches but remoteRaw empty", async () => {
    const zenGuid = "zenonlyguid01";
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "Local", url: "https://local.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {
      collectionsModified: 7.25,
      bookmarksRecords: mobileRemoteBookmarkRecords(
        zenGuid,
        5.0,
        "Zen Only",
        "https://zen-only.example"
      ),
      postModified: 8.5,
    });
    // Phase-1 leftover: matching tree cache, empty outbound (no remoteRaw).
    storage.tree = JSON.stringify({
      roots: [{ guid: "mobile", type: "folder", title: "mobile", children: [] }],
      fetchedAt: 1,
      bookmarksModified: 7.25,
    });
    await store.load();
    expect(deserializeOutbound(storage.outbound)).toBeNull();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    expect(bookmarkGetCalls(http)).toBeGreaterThan(0);
    const mobilePost = postCalls(http)
      .flatMap((call) => JSON.parse(call.body!) as Array<{ id: string; payload: string }>)
      .find((item) => item.id === "mobile");
    expect(mobilePost).toBeDefined();
    const cleartext = JSON.parse(
      decryptRecordCleartext(BOOKMARK_KEYS.bundle, {
        id: "mobile",
        payload: mobilePost!.payload,
        modified: 1,
      })
    ) as { children?: string[] };
    expect(cleartext.children).toContain(zenGuid);
  });

  test("POST 503 surfaces Retry-After on SyncResult", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store, http } = connectedStoreWithAdapter(adapter, {
      collectionsModified: 8.5,
      postModified: 8.5,
    });
    await store.load();
    await store.runSync();
    store.noteLocalChange("lb1", 6_000_000_000);
    const base = http.handler;
    http.handler = chainHandlers(base, async (request) => {
      if (
        request.method === "POST" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks`)
      ) {
        return {
          status: 503,
          headers: { "Retry-After": "17" },
          body: "",
        };
      }
      return undefined;
    });
    const result = await store.runSync();
    expect(result.kind).toBe("server");
    if (result.kind !== "ok") expect(result.retryAfterSeconds).toBe(17);
    expect(store.getState().pendingUploads).toBeGreaterThan(0);
  });

  test("disconnect waits for in-flight sync so POST ack persists before clear", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store, storage, http } = connectedStoreWithAdapter(adapter, {
      postModified: 8.5,
    });
    await store.load();
    let releasePost: (() => void) | null = null;
    const postGate = new Promise<void>((resolve) => {
      releasePost = resolve;
    });
    const base = http.handler;
    http.handler = async (request) => {
      if (
        request.method === "POST" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks`)
      ) {
        await postGate;
      }
      return base(request);
    };
    const syncing = store.runSync();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const disconnecting = store.disconnect();
    releasePost!();
    await syncing;
    await disconnecting;
    // Cleared after the flight finished — no resurrected connection state.
    expect(store.getState().connection).toBe("disconnected");
    expect(storage.outbound).toBeNull();
    expect(storage.outboundClears).toBe(1);
  });

  test("reconcileLocalToRemote reuses server GUIDs by URL after outbound clear", () => {
    const state = emptyOutboundState();
    noteRemoteRecord(
      state,
      "serverguid01",
      {
        id: "serverguid01",
        type: "bookmark",
        title: "One",
        bmkUri: "https://one.example",
        parentid: "mobile",
      },
      1000
    );
    markAllDirty(
      state,
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }]),
      2000
    );
    reconcileLocalToRemote(
      state,
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    expect(state.guidByLocalId.lb1).toBe("serverguid01");
    expect(state.dirty.lb1).toBeUndefined();
  });

  test("reconcileLocalToRemote ignores menu/toolbar receive-only bookmarks", () => {
    const state = emptyOutboundState();
    noteRemoteRecord(
      state,
      "b1",
      {
        id: "b1",
        type: "bookmark",
        title: "One",
        bmkUri: "https://one.example",
        parentid: "menu________",
      },
      1000
    );
    markAllDirty(
      state,
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }]),
      2000
    );
    reconcileLocalToRemote(
      state,
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    expect(state.guidByLocalId.lb1).toBeUndefined();
    expect(state.dirty.lb1).toBeDefined();
  });

  test("upload encrypts >64 BSOs via async randomSource without crypto.getRandomValues", async () => {
    const bookmarks = Array.from({ length: 70 }, (_, i) => ({
      id: `lb-${i}`,
      title: `Bookmark ${i}`,
      url: `https://example.com/${i}`,
    }));
    const adapter = new MockLocalAdapter(localSnapshot(bookmarks));
    const storage = new FakeStorage();
    storage.secrets = credentialsJson("zen@example.com");
    const http = scriptHttp({
      postModified: 9.0,
      bookmarksRecords: mobileRemoteBookmarkRecords("remoteguid01", 5.0),
    });
    let refillCalls = 0;
    const store = new SyncStore(storage, http, {
      nonce: () => "nonce12345",
      localAdapter: adapter,
      randomSource: {
        randomB64: async (count: number) => {
          refillCalls += 1;
          // Deterministic non-zero non-reserved entropy (0x10 + call index).
          const bytes = new Uint8Array(count);
          for (let i = 0; i < count; i += 1) {
            bytes[i] = (i + refillCalls * 17) & 0xff;
          }
          return encodeBase64Url(bytes);
        },
      },
    });
    await store.load();

    // Simulate Hermes having no global crypto.getRandomValues during uploadDirty.
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, "crypto", {
      value: undefined,
      configurable: true,
    });
    try {
      const result = await store.runSync();
      expect(result.kind).toBe("ok");
      if (result.kind === "ok") expect(result.uploaded).toBe(71); // 70 bookmarks + mobile root
    } finally {
      Object.defineProperty(globalThis, "crypto", {
        value: originalCrypto,
        configurable: true,
      });
    }
    // 70*9 (630 GUID bytes) + 71*16 (1136 IV bytes) = 1766 bytes -> >= 2 refills of 1024 bytes.
    expect(refillCalls).toBeGreaterThanOrEqual(2);
    expect(postCalls(http).length).toBeGreaterThan(0);
  });

  test("Hermes random/TextEncoder runtime errors classify as protocol", async () => {
    const { classifySyncFailure } = await import("../src/domains/sync/lib/syncStore");
    expect(classifySyncFailure(new Error("crypto.getRandomValues must be defined"))).toBe(
      "protocol"
    );
    expect(classifySyncFailure(new Error("sync random pool exhausted"))).toBe("protocol");
    expect(classifySyncFailure(new Error("Can't find variable: TextEncoder"))).toBe(
      "protocol"
    );
  });
});

// ---------------------------------------------------------------------------
// Protocol hardening — meta/global handshake, pagination, incremental
// fetches and quota surfacing.

describe("protocol hardening (meta/global, pagination, incremental, quota)", () => {
  test("fetch follows X-Weave-Next-Offset pagination across pages", async () => {
    const bookmarkPayload = (id: string) =>
      envelope(
        BOOKMARK_KEYS.bundle,
        JSON.stringify({
          id,
          parentid: "menu________",
          type: "bookmark",
          title: id.toUpperCase(),
          bmkUri: `https://${id}.example`,
        })
      );
    const menuPayload = (children: string[]) =>
      envelope(
        BOOKMARK_KEYS.bundle,
        JSON.stringify({
          id: "menu________",
          type: "folder",
          title: "menu",
          children,
        })
      );
    const { store, http } = connectedStore({
      bookmarksPages: [
        [
          { id: "menu________", payload: menuPayload(["b1", "b2"]) },
          { id: "b1", payload: bookmarkPayload("b1") },
        ],
        [{ id: "b2", payload: bookmarkPayload("b2") }],
      ],
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const gets = http.calls.filter(
      (c) => c.method === "GET" && c.url.includes("/storage/bookmarks")
    );
    expect(gets.length).toBe(2);
    expect(gets[1]?.url).toContain("offset=1");
    expect(
      store.getState().tree?.roots[0]?.children?.map((c) => c.guid)
    ).toEqual(["b1", "b2"]);
  });

  test("engine-established sync fetches only the delta via newer=", async () => {
    const { store, http } = connectedStore();
    await store.load();
    await store.runSync();
    const base = http.handler;
    let deltaRound = false;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections` && deltaRound) {
        return {
          status: 200,
          body: JSON.stringify({ meta: 1.0, bookmarks: 9.5 }),
        };
      }
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/bookmarks?`) &&
        request.url.includes("newer=") &&
        deltaRound
      ) {
        return {
          status: 200,
          body: JSON.stringify([
            bso(
              "menu________",
              envelope(
                BOOKMARK_KEYS.bundle,
                JSON.stringify({
                  id: "menu________",
                  type: "folder",
                  title: "menu",
                  children: ["b1", "b2", "b3"],
                })
              ),
              9.5
            ),
            bso(
              "b3",
              envelope(
                BOOKMARK_KEYS.bundle,
                JSON.stringify({
                  id: "b3",
                  parentid: "menu________",
                  type: "bookmark",
                  title: "Three",
                  bmkUri: "https://three.example",
                })
              ),
              9.4
            ),
          ]),
        };
      }
      return undefined;
    });
    deltaRound = true;
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const deltaGet = http.calls.find(
      (c) => c.method === "GET" && c.url.includes("newer=")
    );
    expect(deltaGet?.url).toContain("newer=7.25");
    // The tree is rebuilt from the cumulative view (old page ∪ delta).
    expect(
      store.getState().tree?.roots[0]?.children?.map((c) => c.guid)
    ).toEqual(["b1", "b2", "b3"]);
  });

  test("fresh account declares the bookmarks engine in meta/global once", async () => {
    const { store, http } = connectedStore({ metaRecords: null });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const metaPosts = () =>
      http.calls.filter(
        (c) => c.method === "POST" && c.url.startsWith(`${API_ENDPOINT}/storage/meta`)
      );
    expect(metaPosts().length).toBe(1);
    const posted = JSON.parse(metaPosts()[0]!.body!) as Array<{
      id: string;
      payload: string;
    }>;
    expect(posted[0]?.id).toBe("global");
    // meta/global travels plaintext — the posted payload IS the JSON object.
    const payload = JSON.parse(posted[0]!.payload) as {
      storageVersion: number;
      engines: Record<string, { version: number; syncID: string }>;
    };
    expect(payload.storageVersion).toBe(5);
    expect(payload.engines.bookmarks?.version).toBe(2);
    expect(payload.engines.bookmarks?.syncID.length).toBeGreaterThan(0);
    // The declared engine + observed meta timestamp stick: the next sync
    // skips the handshake entirely.
    const second = await store.runSync();
    expect(second.kind).toBe("ok");
    expect(metaPosts().length).toBe(1);
  });

  test("server-side engine reset (changed syncID) wipes local sync state", async () => {
    const { store, storage, http } = connectedStore();
    await store.load();
    await store.runSync();
    expect(storage.treeClears).toBe(0);
    const resetMeta = JSON.stringify({
      storageVersion: 5,
      syncID: "mglobalsync1",
      engines: { bookmarks: { version: 2, syncID: "reset-sync01" } },
      declined: [],
    });
    const base = http.handler;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections`) {
        return { status: 200, body: JSON.stringify({ meta: 2.0, bookmarks: 7.25 }) };
      }
      if (request.url === `${API_ENDPOINT}/storage/meta?full=1`) {
        return {
          status: 200,
          body: JSON.stringify([bso("global", resetMeta, 2.0)]),
        };
      }
      return undefined;
    });
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    // The cached tree was dropped and re-primed from scratch.
    expect(storage.treeClears).toBe(1);
    expect(
      store.getState().tree?.roots[0]?.children?.map((c) => c.guid)
    ).toEqual(["b1", "b2"]);
  });

  test("unsupported meta/global storage version is a protocol error", async () => {
    const { store } = connectedStore({
      metaRecords: [
        {
          id: "global",
          payload: JSON.stringify({ storageVersion: 6, syncID: "mglobalsync1", engines: {}, declined: [] }),
        },
      ],
    });
    await store.load();
    expect((await store.runSync()).kind).toBe("protocol");
  });

  test("X-Weave-Quota-Remaining ≤ 0 surfaces a quota result", async () => {
    const adapter = new MockLocalAdapter(
      localSnapshot([{ id: "lb1", title: "One", url: "https://one.example" }])
    );
    const { store } = connectedStoreWithAdapter(adapter, {
      postModified: 8.5,
      postHeaders: { "X-Weave-Quota-Remaining": "0" },
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("quota");
    expect(store.getState().lastResult?.kind).toBe("quota");
  });
});

// ---------------------------------------------------------------------------
// Synced tabs (receive-only)

describe("synced tabs (receive-only)", () => {
  test("first sync populates tabs state with per-device records", async () => {
    const { store } = connectedStore({
      tabsCollectionsModified: 3.0,
      tabsRecords: deviceTabsRecords("zenmac01", "Zen on Mac", [
        {
          title: "Docs",
          urlHistory: ["https://a.example", "https://docs.example"],
          lastUsed: 5_000_000_050_000,
        },
        {
          title: "Mail",
          urlHistory: ["https://mail.example"],
          lastUsed: 5_000_000_010_000,
        },
      ]),
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const devices = store.getState().tabs;
    expect(devices?.length).toBe(1);
    expect(devices![0]!.clientName).toBe("Zen on Mac");
    // Tabs ordered by recency; current url is the last urlHistory entry.
    expect(devices![0]!.tabs.map((tab) => tab.url)).toEqual([
      "https://docs.example",
      "https://mail.example",
    ]);
    expect(devices![0]!.tabs[0]!.urlHistory).toEqual(["https://a.example"]);
  });

  test("unchanged tabs timestamp skips the fetch entirely", async () => {
    const { store, http } = connectedStore({
      tabsCollectionsModified: 3.0,
      tabsRecords: deviceTabsRecords("zenmac01", "Zen on Mac", [
        { title: "Docs", urlHistory: ["https://docs.example"] },
      ]),
    });
    await store.load();
    await store.runSync();
    const tabsGets = () =>
      http.calls.filter(
        (c) => c.method === "GET" && c.url.includes("/storage/tabs")
      ).length;
    const afterFirst = tabsGets();
    const second = await store.runSync();
    expect(second.kind).toBe("ok");
    expect(tabsGets()).toBe(afterFirst);
  });

  test("changed timestamp refetches; junk device records are dropped, not fatal", async () => {
    const { store, http } = connectedStore({
      tabsCollectionsModified: 3.0,
      tabsRecords: deviceTabsRecords("zenmac01", "Zen on Mac", [
        { title: "Docs", urlHistory: ["https://docs.example"] },
      ]),
    });
    await store.load();
    await store.runSync();
    expect(store.getState().tabs?.length).toBe(1);
    const base = http.handler;
    let bumped = false;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections` && bumped) {
        return {
          status: 200,
          body: JSON.stringify({ meta: 1.0, bookmarks: 7.25, tabs: 4.0 }),
        };
      }
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/tabs?`) &&
        bumped
      ) {
        return {
          status: 200,
          body: JSON.stringify([
            ...deviceTabsRecords("ffdesktop", "Firefox on Linux", [
              { title: "New", urlHistory: ["https://new.example"] },
            ]),
            // A client that published garbage must not poison the panel.
            { id: "broken01", payload: envelope(DEFAULT_KEYS.bundle, "notjson"), modified: 4.0 },
          ]),
        };
      }
      return undefined;
    });
    bumped = true;
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const devices = store.getState().tabs;
    expect(devices?.map((device) => device.clientName)).toEqual([
      "Firefox on Linux",
    ]);
  });

  test("disconnect clears the tabs panel state", async () => {
    const { store } = connectedStore({
      tabsCollectionsModified: 3.0,
      tabsRecords: deviceTabsRecords("zenmac01", "Zen on Mac", [
        { title: "Docs", urlHistory: ["https://docs.example"] },
      ]),
    });
    await store.load();
    await store.runSync();
    expect(store.getState().tabs).not.toBeNull();
    await store.disconnect();
    expect(store.getState().tabs).toBeNull();
  });

  test("publish: writes device + tabs records once, re-sends only on change", async () => {
    const { store, http, storage } = connectedStore();
    const localTabs = [
      { title: "Docs", url: "https://docs.example", lastUsedMs: 1000 },
      { title: "Mail", url: "https://mail.example", lastUsedMs: 2000 },
    ];
    store.setTabsSource(() => localTabs);
    await store.load();
    const first = await store.runSync();
    expect(first.kind).toBe("ok");
    const clientsPosts = () =>
      http.calls.filter(
        (c) => c.method === "POST" && c.url.startsWith(`${API_ENDPOINT}/storage/clients`)
      );
    const tabsPosts = () =>
      http.calls.filter(
        (c) => c.method === "POST" && c.url.startsWith(`${API_ENDPOINT}/storage/tabs`)
      );
    expect(clientsPosts().length).toBe(1);
    expect(tabsPosts().length).toBe(1);
    const clientBso = (
      JSON.parse(clientsPosts()[0]!.body!) as Array<{ id: string; payload: string }>
    )[0]!;
    const clientPayload = JSON.parse(
      decryptRecordCleartext(DEFAULT_KEYS.bundle, {
        id: clientBso.id,
        payload: clientBso.payload,
        modified: 1,
      })
    ) as { name: string; type: string };
    expect(clientPayload.name).toBe("yeoyu");
    expect(clientPayload.type).toBe("mobile");
    const tabsBso = (
      JSON.parse(tabsPosts()[0]!.body!) as Array<{ id: string; payload: string }>
    )[0]!;
    const tabsPayload = JSON.parse(
      decryptRecordCleartext(DEFAULT_KEYS.bundle, {
        id: tabsBso.id,
        payload: tabsBso.payload,
        modified: 1,
      })
    ) as { clientName: string; tabs: Array<{ title: string; urlHistory: string[] }> };
    expect(tabsPayload.clientName).toBe("yeoyu");
    expect(tabsPayload.tabs.map((tab) => tab.title)).toEqual(["Mail", "Docs"]);
    expect(tabsBso.id).toBe(clientBso.id); // one shared device identity
    expect(deserializeOutbound(storage.outbound)?.client?.id).toBe(clientBso.id);

    // Unchanged list: the whole flight early-exits — nothing re-POSTed.
    const second = await store.runSync();
    expect(second.kind).toBe("ok");
    expect(clientsPosts().length).toBe(1);
    expect(tabsPosts().length).toBe(1);

    // A new tab re-sends the tabs record but not the device record.
    localTabs.push({ title: "New", url: "https://new.example", lastUsedMs: 3000 });
    const third = await store.runSync();
    expect(third.kind).toBe("ok");
    expect(clientsPosts().length).toBe(1);
    expect(tabsPosts().length).toBe(2);
  });

  test("publish: our own device is filtered out of the tabs panel", async () => {
    const { store, storage, http } = connectedStore();
    store.setTabsSource(() => [
      { title: "T", url: "https://t.example", lastUsedMs: 1 },
    ]);
    await store.load();
    await store.runSync(); // identity + first publish
    const clientId = deserializeOutbound(storage.outbound)?.client?.id;
    expect(clientId).toBeTruthy();
    const base = http.handler;
    let echo = false;
    http.handler = chainHandlers(base, async (request) => {
      if (request.url === `${API_ENDPOINT}/info/collections` && echo) {
        return {
          status: 200,
          body: JSON.stringify({ meta: 1.0, bookmarks: 7.25, tabs: 9.0 }),
        };
      }
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/tabs?`) &&
        echo
      ) {
        const own = deviceTabsRecords(clientId!, "yeoyu", [
          { title: "T", urlHistory: ["https://t.example"] },
        ]);
        const other = deviceTabsRecords("zenmac01", "Zen on Mac", [
          { title: "Z", urlHistory: ["https://z.example"] },
        ]);
        return {
          status: 200,
          body: JSON.stringify(
            [...own, ...other].map((r) => bso(r.id, r.payload, 1.0))
          ),
        };
      }
      return undefined;
    });
    echo = true;
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    expect(store.getState().tabs?.map((device) => device.clientId)).toEqual([
      "zenmac01",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Synced history (receive-only)

describe("synced history (receive-only)", () => {
  test("first sync populates history state newest-first with PRTime ms dates", async () => {
    const { store } = connectedStore({
      historyCollectionsModified: 3.0,
      historyRecords: historyRecords([
        {
          id: "hist00000001",
          histUri: "https://older.example",
          title: "Older",
          visits: [{ date: 1_700_000_000_000_000 }],
        },
        {
          id: "hist00000002",
          histUri: "https://newer.example",
          title: "Newer",
          visits: [{ date: 1_700_000_050_000_000 }],
        },
        // Tombstones and junk must not poison the list.
        {
          id: "hist00000003",
          histUri: "https://deleted.example",
          visits: [{ date: 1_700_000_090_000_000 }],
          deleted: true,
        },
        {
          id: "hist00000004",
          histUri: "https://never-visited.example",
          title: "No visits",
          visits: [],
        },
      ]),
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const history = store.getState().history;
    expect(history?.map((visit) => visit.url)).toEqual([
      "https://newer.example",
      "https://older.example",
    ]);
    expect(history![0]!.visitedAtMs).toBe(1_700_000_050_000);
  });

  test("unchanged history timestamp skips the fetch entirely", async () => {
    const { store, http } = connectedStore({
      historyCollectionsModified: 3.0,
      historyRecords: historyRecords([
        {
          id: "hist00000001",
          histUri: "https://docs.example",
          visits: [{ date: 1_700_000_000_000_000 }],
        },
      ]),
    });
    await store.load();
    await store.runSync();
    const historyGets = () =>
      http.calls.filter(
        (c) => c.method === "GET" && c.url.includes("/storage/history")
      ).length;
    const afterFirst = historyGets();
    const second = await store.runSync();
    expect(second.kind).toBe("ok");
    expect(historyGets()).toBe(afterFirst);
  });

  test("a history fetch failure never fails the bookmarks flight", async () => {
    const { store, http } = connectedStore({
      historyCollectionsModified: 3.0,
    });
    const base = http.handler;
    http.handler = chainHandlers(base, async (request) => {
      if (
        request.method === "GET" &&
        request.url.startsWith(`${API_ENDPOINT}/storage/history?`)
      ) {
        return { status: 503, body: "" };
      }
      return undefined;
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    expect(store.getState().history).toBeNull();
  });

  test("disconnect clears the history panel state (V-8)", async () => {
    const { store } = connectedStore({
      historyCollectionsModified: 3.0,
      historyRecords: historyRecords([
        {
          id: "hist00000001",
          histUri: "https://docs.example",
          visits: [{ date: 1_700_000_000_000_000 }],
        },
      ]),
    });
    await store.load();
    await store.runSync();
    expect(store.getState().history).not.toBeNull();
    await store.disconnect();
    expect(store.getState().history).toBeNull();
  });
});

test("only the explicitly requested history flight reads local visits and issues a conditional encrypted POST; 412 is not replayed", async () => {
  const { storage, http } = connectedStore({ historyCollectionsModified: 3.25 });
  let reads = 0;
  const store = new SyncStore(storage, http, { historySource: () => {
    reads++;
    return [{ url: "https://test.example/", at: 1000, title: "test" }];
  } });
  const base = http.handler;
  const posts: HttpRequest[] = [];
  http.handler = async req => {
    if (req.method === "POST" && req.url.endsWith("/storage/history")) {
      posts.push(req);
      return { status: 412, body: "" };
    }
    return base(req);
  };
  await store.load();
  expect((await store.runSync()).kind).toBe("ok");
  expect(reads).toBe(0);
  expect((await store.runSync("history")).kind).not.toBe("ok");
  expect((await store.runSync()).kind).toBe("ok");
  expect(reads).toBe(1);
  expect(posts).toHaveLength(1);
  expect(posts[0]!.headers?.["X-If-Unmodified-Since"]).toBe("3.25");
  expect(posts[0]!.body).not.toContain("test.example");
  const [record] = JSON.parse(posts[0]!.body!);
  expect(JSON.parse(decryptRecordCleartext(DEFAULT_KEYS.bundle, record))).toMatchObject({
    id: record.id, histUri: "https://test.example/", visits: [{ date: 1000000, type: 1 }],
  });
});

test("a declined history engine, unreadable record or truncated baseline never uploads", async () => {
  for (const mode of ["declined", "unreadable", "truncated"]) {
    const meta = JSON.parse(META_GLOBAL_CLEARTEXT);
    if (mode === "declined") meta.declined = ["history"];
    const { storage, http } = connectedStore({ metaRecords: [bso("global", JSON.stringify(meta))], historyCollectionsModified: 2 });
    const base = http.handler;
    http.handler = async req => {
      if (req.method === "GET" && req.url.includes("/storage/history?")) {
        const count = mode === "truncated" ? 2000 : 1;
        return { status: 200, headers: mode === "truncated" ? { "X-Weave-Next-Offset": "more" } : {},
          body: JSON.stringify(Array.from({ length: count }, (_, i) => bso(String(i), "broken"))) };
      }
      return base(req);
    };
    const store = new SyncStore(storage, http, { historySource: () => [{ url: "https://public.example/", at: 100, title: "test" }] });
    await store.load();
    expect((await store.runSync("history")).kind).not.toBe("ok");
    expect(http.calls.some(r => r.method === "POST" && r.url.endsWith("/storage/history"))).toBe(false);
  }
});

test("an explicit Space send patches only the bound workspace name under the collection precondition", async () => {
  const meta = JSON.parse(META_GLOBAL_CLEARTEXT);
  meta.engines.spaces = { version: 3, syncID: "spacesSyncID" };
  const data = { uuid: "space-test", name: "Work", children: [], custom: 123 };
  const { store, http } = connectedStore({
    metaRecords: [bso("global", JSON.stringify(meta))], spacesCollectionsModified: 5.25,
    spacesRecords: zenSpacesRecords([{ id: "space-test", kind: "space", data }]),
  });
  const local = { id: "local-1", name: "Work" };
  const snapshot = { version: 1, revision: 1, activeTabId: "", keyBindings: [], workspaces: [local], tabs: [], bookmarks: [], bookmarkFolders: [], activeWorkspaceId: local.id };
  const unexpected = () => { throw Error("Unexpected host mutation"); };
  store.setSpacesHost({
    getSnapshot: () => snapshot, activateWorkspace: async () => snapshot,
    createWorkspace: unexpected, renameWorkspace: unexpected, removeWorkspace: unexpected,
    moveWorkspace: unexpected, createTab: unexpected, closeTab: unexpected, renameTab: unexpected,
    setFavorite: unexpected, setPinned: unexpected, syncPutFolder: unexpected,
    syncPutBookmark: unexpected, syncRemoveFolder: unexpected, syncRemoveBookmark: unexpected,
  });
  await store.load();
  expect((await store.runSync()).kind).toBe("ok");
  expect(http.calls.some(r => r.method === "POST" && r.url.endsWith("/spaces"))).toBe(false);
  local.name = "Projects";
  const base = http.handler;
  let posted: unknown;
  http.handler = async req => {
    if (req.method !== "POST" || !req.url.endsWith("/storage/spaces")) return base(req);
    expect(req.headers?.["X-If-Unmodified-Since"]).toBe("5.25");
    const [record] = JSON.parse(req.body!);
    posted = JSON.parse(decryptRecordCleartext(DEFAULT_KEYS.bundle, record));
    return { status: 200, body: JSON.stringify({ modified: 6, success: [record.id] }) };
  };
  expect(await store.runSync("spaces")).toMatchObject({ kind: "ok", uploaded: 1 });
  expect(posted).toEqual({ id: "space-test", kind: "space", data: { ...data, name: "Projects" } });
});

test("an unverified Zen engine version cannot send any Space records", async () => {
  for (const version of [1, 2, 4]) {
    const meta = JSON.parse(META_GLOBAL_CLEARTEXT);
    meta.engines.spaces = { version, syncID: "spacesSyncID" };
    const { store, http } = connectedStore({ metaRecords: [bso("global", JSON.stringify(meta))] });
    await store.load();
    expect((await store.runSync("spaces")).kind).not.toBe("ok");
    expect(http.calls.some(req => req.url.includes("/storage/spaces"))).toBe(false);
  }
});

test("creating an empty Zen Space journals the UUID before POST and reuses it after 412 and restart", async () => {
  const meta = JSON.parse(META_GLOBAL_CLEARTEXT);
  meta.engines.spaces = { version: 3, syncID: "spacesSyncID" };
  const { store, storage, http } = connectedStore({ metaRecords: [bso("global", JSON.stringify(meta))] });
  const snapshot = { version: 1, revision: 1, activeTabId: "", keyBindings: [],
    workspaces: [{ id: "workspace-1", name: "Default" }, { id: "workspace-2", name: "Work" }],
    get tabs(): never { throw Error("Space upload read local tabs"); }, bookmarks: [], bookmarkFolders: [], activeWorkspaceId: "workspace-2" };
  const unexpected = () => { throw Error("Unexpected host mutation"); };
  const host = { getSnapshot: () => snapshot, activateWorkspace: unexpected,
    createWorkspace: unexpected, renameWorkspace: unexpected, removeWorkspace: unexpected,
    moveWorkspace: unexpected, createTab: unexpected, closeTab: unexpected, renameTab: unexpected,
    setFavorite: unexpected, setPinned: unexpected, syncPutFolder: unexpected,
    syncPutBookmark: unexpected, syncRemoveFolder: unexpected, syncRemoveBookmark: unexpected };
  const base = http.handler;
  const ids: string[] = [];
  http.handler = async req => {
    if (req.method !== "POST" || !req.url.endsWith("/storage/spaces")) return base(req);
    expect(req.headers?.["X-If-Unmodified-Since"]).toBe("0");
    const records = JSON.parse(req.body!);
    expect(records).toHaveLength(1);
    const [record] = records;
    expect(deserializeOutbound(storage.outbound)?.localSpaceUuids?.["workspace-2"]).toBe(record.id);
    expect(JSON.parse(decryptRecordCleartext(DEFAULT_KEYS.bundle, record))).toEqual({ id: record.id, kind: "space",
      data: { uuid: record.id, name: "Work", icon: null, theme: null, containerGuid: null, children: [] } });
    ids.push(record.id);
    return ids.length === 1 ? { status: 412, body: "" } : { status: 200, body: JSON.stringify({ modified: 6, success: [record.id] }) };
  };
  await store.load();
  store.setSpacesHost(host);
  expect((await store.runSync("spaces")).kind).not.toBe("ok");
  const reopened = new SyncStore(storage, http, { nonce: () => "nonce12345" });
  await reopened.load();
  reopened.setSpacesHost(host);
  expect(await reopened.runSync("spaces")).toMatchObject({ kind: "ok", uploaded: 1 });
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[0]).toMatch(/^\{[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\}$/);
  expect(await reopened.runSync("spaces")).toMatchObject({ kind: "ok", uploaded: 0 });
});

describe("synced spaces (receive-only)", () => {
  test("receives Zen spaces tree; disconnect clears it", async () => {
    const { store } = connectedStore({
      spacesCollectionsModified: 5.0,
      spacesRecords: zenSpacesRecords([
        {
          id: "layout",
          kind: "layout",
          data: { spaces: ["space-work"], essentials: {} },
        },
        {
          id: "space-work",
          kind: "space",
          data: {
            uuid: "space-work",
            name: "Work",
            children: ["tab-docs"],
          },
        },
        {
          id: "tab-docs",
          kind: "tab",
          data: {
            tabId: "tab-docs",
            url: "https://docs.example",
            title: "Docs",
            pinned: true,
          },
        },
      ]),
    });
    await store.load();
    const result = await store.runSync();
    expect(result.kind).toBe("ok");
    const spaces = store.getState().spaces;
    expect(spaces?.spaces).toHaveLength(1);
    expect(spaces?.spaces[0]?.name).toBe("Work");
    expect(spaces?.spaces[0]?.children[0]).toMatchObject({
      kind: "tab",
      url: "https://docs.example",
    });
    await store.disconnect();
    expect(store.getState().spaces).toBeNull();
  });
});
