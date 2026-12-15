import { nativeModule, Storage } from "nsh";
import type { YeoyuDesktopModule } from "yeoyu-native";
import { encodeBase64Url } from "@/domains/sync/lib/base64";

export function desktopHost() {
  return nativeModule<{ YeoyuDesktop: YeoyuDesktopModule }>("yeoyu-native").YeoyuDesktop;
}

const syncSlot = "yeoyu.firefoxSync.slot";

export async function readDesktopSecrets() {
  const id = await Storage.getItem(syncSlot);
  return id ? (await desktopHost().readSync(id)) || null : null;
}

export async function writeDesktopSecrets(json: string) {
  let id = await Storage.getItem(syncSlot);
  if (!id) {
    if (!json) return;
    id = crypto.randomUUID();
    await Storage.setItem(syncSlot, id);
  }
  await desktopHost().writeSync(id, json);
  if (!json) await Storage.removeItem(syncSlot);
}

export async function desktopRandom(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 1024) throw new Error("Invalid random byte count");
  return encodeBase64Url(crypto.getRandomValues(new Uint8Array(count)));
}
