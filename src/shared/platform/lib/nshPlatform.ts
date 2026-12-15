import { Clipboard, locale, Storage } from "nsh";
import { Haptics } from "nsh/mobile";
import { hostCall, hostPost } from "./nshHost";
import { desktopRandom, readDesktopSecrets, writeDesktopSecrets } from "./desktopHost";
import { findDesktopText, isDesktop, loadDesktopPage, zoomDesktopPage } from "./desktopPages";
import type {
  BrowserExtensionsNative,
  BrowserRuntime,
  PortableFiles,
} from "./runtimeTypes";

export type { BrowserExtensionsNative, BrowserRuntime, PortableFiles };

const storageKey = (bucket: string) => `yeoyu.fallback.${bucket}`;

const readFallback = async (bucket: string): Promise<string | null> => {
  try {
    return (await Storage.getItem(storageKey(bucket))) ?? null;
  } catch {
    return null;
  }
};

const saveFallback = async (bucket: string, value: string): Promise<void> => {
  try {
    await Storage.setItem(storageKey(bucket), value);
  } catch {
    // Ignore when storage is unavailable in minimal headless environments.
  }
};

const removeFallback = async (bucket: string): Promise<void> => {
  try {
    await Storage.removeItem(storageKey(bucket));
  } catch {
    // Ignore when storage is unavailable in minimal headless environments.
  }
};

export const nshPlatform: BrowserRuntime = {
  getDeviceLanguage: () => hostCall<string>("runtime.getDeviceLanguage", {}, () => locale()),
  setAppLanguage: (language) => hostPost("runtime.setAppLanguage", { language }),
  goHome: () => hostCall<void>("runtime.goHome", {}, () => undefined),
  minimizeToCaller: () => hostCall<boolean>("runtime.minimizeToCaller", {}, () => false),
  setWindowTranslucent: (translucent) =>
    hostCall<boolean>("runtime.setWindowTranslucent", { translucent }, () => false),
  exitContentFullscreen: (id) => hostPost("runtime.exitContentFullscreen", { id }),
  prepareColdSpaceTransition: (previousTabId, nextTabId, nextUrl) =>
    hostCall<void>(
      "runtime.prepareColdSpaceTransition",
      { previousTabId, nextTabId, nextUrl },
      () => undefined
    ),
  prepareSpaceTransition: (previousTabId, nextTabId) =>
    hostCall<void>(
      "runtime.prepareSpaceTransition",
      { previousTabId, nextTabId },
      () => undefined
    ),
  prepareTabTransition: (previousTabId, nextTabId, nextVisibleTabIdsJson) =>
    hostCall<void>(
      "runtime.prepareTabTransition",
      { previousTabId, nextTabId, nextVisibleTabIdsJson },
      () => undefined
    ),
  configureExternalPictureInPicture: (enabled, visibleTabIdsJson, blocked) =>
    hostPost("runtime.configureExternalPictureInPicture", {
      enabled,
      visibleTabIdsJson,
      blocked,
    }),
  getExternalPictureInPictureState: () =>
    hostCall<string>(
      "runtime.getExternalPictureInPictureState",
      {},
      () => JSON.stringify({ active: false, supported: false })
    ),
  acknowledgeExternalPictureInPictureReturn: (token) =>
    hostPost("runtime.acknowledgeExternalPictureInPictureReturn", { token }),
  getPictureInPictureState: () =>
    hostCall<string>(
      "runtime.getPictureInPictureState",
      {},
      () => JSON.stringify({ supported: false, allowed: false, active: false })
    ),
  configurePictureInPicture: (enabled, tabId, blocked) =>
    hostPost("runtime.configurePictureInPicture", { enabled, tabId, blocked }),
  enterPictureInPicture: () =>
    hostCall<string>("runtime.enterPictureInPicture", {}, () => "unsupported"),
  openPictureInPictureSettings: () =>
    hostCall<void>("runtime.openPictureInPictureSettings", {}, () => undefined),
  addListener: () => undefined,
  removeListeners: () => undefined,
  initializeBrowserTools: () =>
    hostCall<string>(
      "runtime.initializeBrowserTools",
      {},
      () => JSON.stringify({ ready: true })
    ),
  configureBrowserTools: (json) =>
    hostCall<void>("runtime.configureBrowserTools", { json }, () => undefined),
  getBrowserDiagnostics: () =>
    hostCall<string>("runtime.getBrowserDiagnostics", {}, () => "{}"),
  clearBrowserData: (hostName, category) =>
    hostCall<void>("runtime.clearBrowserData", { host: hostName, category }, () => undefined),
  releaseInactiveTabs: () =>
    hostCall<string>("runtime.releaseInactiveTabs", {}, () => "[]"),
  retryTab: (tabId) => hostCall<void>("runtime.retryTab", { tabId }, () => undefined),
  pendingExternalLinks: () =>
    hostCall<string>("runtime.pendingExternalLinks", {}, () => "[]"),
  pendingShortcutCommands: () =>
    hostCall<string>("runtime.pendingShortcutCommands", {}, () => "[]"),
  openInNewWindow: (tabId) =>
    hostCall<void>("runtime.openInNewWindow", { tabId }, () => undefined),
  bindWindowTab: (tabId) =>
    hostCall<void>("runtime.bindWindowTab", { tabId }, () => undefined),
  windowMissionFor: (windowId) =>
    hostCall<string>("runtime.windowMissionFor", { windowId }, () => "{}"),
  bindWindowTabFor: (windowId, tabId) =>
    hostCall<void>("runtime.bindWindowTabFor", { windowId, tabId }, () => undefined),
  visibleWindowPreview: (windowId, tabId) =>
    hostCall<string | null>(
      "runtime.visibleWindowPreview",
      { windowId, tabId },
      () => null
    ),
  closeWindowFor: (windowId) =>
    hostCall<void>("runtime.closeWindowFor", { windowId }, () => undefined),
  closeWindowForTab: (tabId) =>
    hostCall<boolean>("runtime.closeWindowForTab", { tabId }, () => false),
  closeWindow: () => hostCall<void>("runtime.closeWindow", {}, () => undefined),
  windowTabs: () => hostCall<string>("runtime.windowTabs", {}, () => "[]"),
  getInputViewport: (scope) =>
    hostCall<string>(
      "runtime.getInputViewport",
      { scope },
      () => JSON.stringify({ scope, keyboardInset: 0, visibleHeight: 0 })
    ),
  windowMission: () => hostCall<string>("runtime.windowMission", {}, () => "{}"),
  configureWindowPermissionPrompt: (tabId, enabled) =>
    hostPost("runtime.configureWindowPermissionPrompt", { tabId, enabled }),
  acknowledgeExternalLink: (id) =>
    hostCall<void>("runtime.acknowledgeExternalLink", { id }, () => undefined),
  rejectExternalLink: (id) =>
    hostCall<void>("runtime.rejectExternalLink", { id }, () => undefined),
  getDefaultBrowserStatus: () =>
    hostCall<string>(
      "runtime.getDefaultBrowserStatus",
      {},
      () => JSON.stringify({ isDefault: false, supported: false })
    ),
  requestDefaultBrowser: () =>
    hostCall<string>(
      "runtime.requestDefaultBrowser",
      {},
      () => JSON.stringify({ isDefault: false, supported: false })
    ),
  setAppearance: (colorMode, resolvedMode, chromeColor) =>
    hostCall<void>(
      "runtime.setAppearance",
      { colorMode, resolvedMode, chromeColor },
      () => undefined
    ),
  getDownloadHistoryStatus: () =>
    hostCall<string>("runtime.getDownloadHistoryStatus", {}, () => JSON.stringify({ corrupt: false })),
  recoverDownloadHistory: () =>
    hostCall<string>("runtime.recoverDownloadHistory", {}, () => "[]"),
  listDownloads: () => hostCall<string>("runtime.listDownloads", {}, () => "[]"),
  cancelDownload: (id) => hostCall<boolean>("runtime.cancelDownload", { id }, () => false),
  openDownload: (id) => hostCall<void>("runtime.openDownload", { id }, () => undefined),
  shareUrl: (url) => hostCall<void>("runtime.shareUrl", { url }, () => undefined),
  consumeContentContext: (requestId, target) =>
    hostCall<string>("runtime.consumeContentContext", { requestId, target }, () => ""),
  downloadUrl: (tabId, url) =>
    hostCall<void>("runtime.downloadUrl", { tabId, url }, () => undefined),
  configureKeys: (json) => hostPost("runtime.configureKeys", { json }),
  setAddressInputActive: (enabled) => hostPost("runtime.setAddressInputActive", { enabled }),
  ensureAddressImeSession: () => hostPost("runtime.ensureAddressImeSession", {}),
  setChromeModalActive: (enabled) => hostPost("runtime.setChromeModalActive", { enabled }),
  reconcileTabs: (tabs, workspaces) =>
    hostPost("runtime.reconcileTabs", { tabs, workspaces }),
  setTabMetadataCount: (count) => hostPost("runtime.setTabMetadataCount", { count }),
  loadTabUrl: isDesktop ? loadDesktopPage : (id, url) => hostPost("runtime.loadTabUrl", { id, url }),
  resolveNewSession: (requestId, tabId, isPrivate) =>
    hostCall<void>(
      "runtime.resolveNewSession",
      { requestId, tabId, isPrivate },
      () => undefined
    ),
  cancelNewSession: (requestId) => hostPost("runtime.cancelNewSession", { requestId }),
  refreshMedia: () => hostPost("runtime.refreshMedia", {}),
  pauseMedia: (id) => hostPost("runtime.pauseMedia", { id }),
  setFullscreen: (enabled) => hostPost("runtime.setFullscreen", { enabled }),
  findInPage: isDesktop ? findDesktopText : (tabId, text, backward) =>
    hostPost("runtime.findInPage", { tabId, text, backward }),
  findClose: isDesktop ? id => void findDesktopText(id, "", false) : (tabId) => hostPost("runtime.findClose", { tabId }),
  zoom: isDesktop ? zoomDesktopPage : (tabId, direction) => hostPost("runtime.zoom", { tabId, direction }),
  setReaderMode: (tabId, enabled) =>
    hostCall<boolean>("runtime.setReaderMode", { tabId, enabled }, () => false),
  translatePage: (tabId, target) =>
    hostCall<void>("runtime.translatePage", { tabId, target }, () => undefined),
  configureReaderStyle: (json) => hostPost("runtime.configureReaderStyle", { json }),
  copyToClipboard: (text) => {
    if (!hostPost("runtime.copyToClipboard", { text })) {
      void Clipboard.writeText(text).catch(() => undefined);
    }
  },
  haptic: (kind) => {
    if (!hostPost("runtime.haptic", { kind })) {
      try {
        if (kind === "tick") Haptics.selection();
        else Haptics.impact("light");
      } catch {
        // Haptics optional on desktop/headless.
      }
    }
  },
  setBoosts: (json) => hostPost("runtime.setBoosts", { json }),
  setSitePermissionRules: (json) => hostPost("runtime.setSitePermissionRules", { json }),
  resolvePermission: (requestId, allow, rememberDenial) =>
    hostPost("runtime.resolvePermission", { requestId, allow, rememberDenial }),
  captureRendering: (tabId) => hostPost("runtime.captureRendering", { tabId }),
  capturePagePdf: (tabId) => hostCall<string>("runtime.capturePagePdf", { tabId }, () => ""),
  sharePagePdf: (path) => hostCall<void>("runtime.sharePagePdf", { path }, () => undefined),
  requestAndroidPermission: (kind) =>
    hostCall<boolean>("runtime.requestAndroidPermission", { kind }, () => false),
  readFavicon: (hostName) =>
    hostCall<string | null>("runtime.readFavicon", { host: hostName }, () => null),
  saveFavicon: (hostName, data) =>
    hostCall<void>("runtime.saveFavicon", { host: hostName, data }, () => undefined),
  clearFavicon: (hostName) => hostPost("runtime.clearFavicon", { host: hostName }),
  readHistory: () =>
    hostCall<string | null>("runtime.readHistory", {}, () => readFallback("history")),
  saveHistory: (json) =>
    hostCall<void>("runtime.saveHistory", { json }, () => saveFallback("history", json)),
  getAndroidPermissionStatus: () =>
    hostCall<string>("runtime.getAndroidPermissionStatus", {}, () => "{}"),
  openAndroidPermissionSettings: () =>
    hostCall<void>("runtime.openAndroidPermissionSettings", {}, () => undefined),
  resetSitePermission: (origin, kind) =>
    hostCall<void>("runtime.resetSitePermission", { origin, kind }, () => undefined),
  readSitePermissions: () =>
    hostCall<string | null>("runtime.readSitePermissions", {}, () =>
      readFallback("sitePermissions")
    ),
  saveSitePermissions: (json) =>
    hostCall<void>("runtime.saveSitePermissions", { json }, () =>
      saveFallback("sitePermissions", json)
    ),
  readUiPreferences: () =>
    hostCall<string | null>("runtime.readUiPreferences", {}, () =>
      readFallback("uiPreferences")
    ),
  saveUiPreferences: (json) =>
    hostCall<void>("runtime.saveUiPreferences", { json }, () =>
      saveFallback("uiPreferences", json)
    ),
  readSnapshot: () =>
    hostCall<string | null>("runtime.readSnapshot", {}, () => Storage.getItem(storageKey("snapshot"))),
  saveSnapshot: (json) =>
    hostCall<void>("runtime.saveSnapshot", { json }, async () => {
      const previous = await Storage.getItem(storageKey("snapshot"));
      if (previous) await Storage.setItem(storageKey("lastGoodSnapshot"), previous);
      await Storage.setItem(storageKey("snapshot"), json);
    }),
  readLastGoodSnapshot: () =>
    hostCall<string | null>("runtime.readLastGoodSnapshot", {}, () =>
      Storage.getItem(storageKey("lastGoodSnapshot"))
    ),
  quarantineSnapshot: (json) =>
    hostCall<void>("runtime.quarantineSnapshot", { json }, async () => {
      await Storage.setItem(storageKey("quarantineSnapshot"), json);
      await Storage.removeItem(storageKey("snapshot"));
    }),
  httpRequest: (requestJson) =>
    hostCall<string>("runtime.httpRequest", { requestJson }),
  readSyncSecrets: isDesktop ? readDesktopSecrets : () => hostCall<string | null>("runtime.readSyncSecrets", {}),
  saveSyncSecrets: isDesktop ? writeDesktopSecrets : json => hostCall<void>("runtime.saveSyncSecrets", { json }),
  clearSyncSecrets: isDesktop ? () => writeDesktopSecrets("") : () => hostCall<void>("runtime.clearSyncSecrets", {}),
  readSyncTree: () =>
    hostCall<string | null>("runtime.readSyncTree", {}, () => readFallback("syncTree")),
  saveSyncTree: (json) =>
    hostCall<void>("runtime.saveSyncTree", { json }, () => Storage.setItem(storageKey("syncTree"), json)),
  clearSyncTree: () =>
    hostCall<void>("runtime.clearSyncTree", {}, () => removeFallback("syncTree")),
  loadOutbound: () =>
    hostCall<string | null>("runtime.loadOutbound", {}, () => readFallback("outbound")),
  saveOutbound: (json) =>
    hostCall<void>("runtime.saveOutbound", { json }, () => Storage.setItem(storageKey("outbound"), json)),
  clearOutbound: () =>
    hostCall<void>("runtime.clearOutbound", {}, () => removeFallback("outbound")),
  secureRandomB64: isDesktop ? desktopRandom : (count) =>
    hostCall<string>("runtime.secureRandomB64", { count }),
  setSyncLoginCapture: (enabled, tabId) =>
    hostPost("runtime.setSyncLoginCapture", { enabled, tabId: tabId ?? null }),
};

export const nshPortableFiles: PortableFiles = {
  chooseImport: () => hostCall<string | null>("data.chooseImport", {}, () => null),
  chooseExport: (contents, html) =>
    hostCall<"saved" | null>("data.chooseExport", { contents, html }, () => null),
};

export const nshBrowserExtensions: BrowserExtensionsNative = {
  list: () => hostCall<string>("extensions.list", {}, () => "[]"),
  install: (slug) => hostCall<string>("extensions.install", { slug }, () => "[]"),
  search: (query) => hostCall<string>("extensions.search", { query }, () => "[]"),
  revokeOptional: (id, kind, value) =>
    hostCall<string>("extensions.revokeOptional", { id, kind, value }, () => "[]"),
  modify: (id, operation, value) =>
    hostCall<string>("extensions.modify", { id, operation, value }, () => "[]"),
  openAction: (id, anchorX, anchorY) =>
    hostCall<void>("extensions.openAction", { id, anchorX, anchorY }, () => undefined),
  openOptions: (id) =>
    hostCall<void>("extensions.openOptions", { id }, () => undefined),
  setActiveTab: (id) => hostPost("extensions.setActiveTab", { id }),
  claimTabRequest: (id) =>
    hostCall<boolean>("extensions.claimTabRequest", { id }, () => false),
  resolveTabRequest: (id, success) =>
    hostPost("extensions.resolveTabRequest", { id, success }),
};
