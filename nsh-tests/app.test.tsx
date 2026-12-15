import { expect, open, test } from "nsh/test";

test("Linux opens the desktop surface and dispatches browser shortcuts", async () => {
  const app = await open("../App.tsx", { platform: "linux", width: 1200, height: 800 });
  await app.waitFor("id:sidebar-new-tab");
  await app.press("id:sidebar-new-tab");
  await app.waitFor("id:desktop-page-tab-2");
  expect(app.shows("id:desktop-page-tab-1")).toBe(false);
  await app.keyboard.press("Control+n");
  expect(app.window("reader-1").state()?.visible).toBe(true);
  await app.window("reader-1").pressClose();
  expect(app.window("reader-1").state()).toBe(null);
  await app.keyboard.press("Control+l");
  await app.waitFor("id:address-input");
});

test("desktop Firefox login is isolated from browser tabs and can be cancelled", async () => {
  const app = await open("../App.tsx", { platform: "linux", width: 1200, height: 800 });
  await app.waitFor("id:sidebar-settings-btn");
  await app.press("id:sidebar-settings-btn");
  await app.press("id:settings-nav-extensions");
  await app.waitFor("id:firefox-addons");
  await app.press("id:settings-nav-sync");
  await app.press("id:sync-connect");
  await app.waitFor("id:firefox-login-page");
  expect(app.window("firefox-login").state()?.visible).toBe(true);
  await app.window("firefox-login").pressClose();
  await app.waitFor("id:sync-connect");
  expect(app.window("firefox-login").state()).toBe(null);
});

test("tablet browser boots, creates tabs, navigates, collapses sidebar, creates Space, and opens settings", async () => {
  const app = await open("../App.tsx", {
    width: 1100,
    height: 760,
    platform: "android",
  });

  // 1. Boots with sidebar and New Tab page
  await app.waitFor("id:yeoyu-root");
  await app.waitFor("id:sidebar-new-tab");
  await app.waitFor("id:new-tab-clock");

  // 2. Create a new tab via sidebar
  await app.press("id:sidebar-new-tab");
  await app.waitFor("id:sidebar-settings-btn");

  // 3. Open address box and navigate
  await app.press("id:address-trigger");
  await app.waitFor("id:address-input");
  await app.type("id:address-input", "https://example.com");
  await app.keyboard.press("Enter");
  await app.waitFor("text:example.com");

  // 4. Collapse sidebar to icon rail and expand back
  await app.press("id:sidebar-toggle-btn");
  await app.waitFor("id:rail-expand-btn");
  await app.press("id:rail-expand-btn");
  await app.waitFor("id:sidebar-toggle-btn");

  // 5. Open Spaces dialog, create a new Space, and close via Android back
  await app.press("id:space-header-btn");
  await app.waitFor("id:space-create-input");
  await app.type("id:space-create-input", "Research");
  await app.press("id:space-create-btn");
  await app.waitFor("text:Research");
  await app.back();

  // 6. Open Settings dialog and browse sections
  await app.press("id:sidebar-settings-btn");
  await app.waitFor("id:settings-title");
  await app.press("id:settings-nav-appearance");
  await app.press("id:settings-nav-privacy");
  await app.press("id:settings-nav-sync");
  await app.press("id:settings-nav-advanced");
  expect(app.shows("id:settings-title")).toBe(true);
  await app.back();
  expect(app.shows("id:settings-title")).toBe(false);
});

test("compact mode reveals the drawer and restores the wide sidebar", async () => {
  const app = await open("../App.tsx", { width: 1100, height: 760, platform: "android" });
  await app.waitFor("id:sidebar-new-tab");
  await app.host.send("BrowserCommand", { command: "compact.toggle" });
  await app.waitFor("id:compact-reveal");
  expect(app.shows("id:sidebar-new-tab")).toBe(false);
  await app.press("id:compact-reveal");
  await app.press("id:sidebar-new-tab");
  await app.waitFor("id:compact-reveal");
  await app.host.send("BrowserCommand", { command: "compact.toggle" });
  await app.waitFor("id:sidebar-new-tab");
});

test("dropping a sidebar tab on the content edge opens a split", async () => {
  const app = await open("../App.tsx", { width: 1100, height: 760, platform: "android" });
  await app.waitFor("id:sidebar-new-tab");
  await app.press("id:sidebar-new-tab");
  await app.waitFor("id:drag-tab-1");
  await app.drag("id:drag-tab-0", { x: 950 });
  await app.waitFor("id:split-divider");
  expect(app.shows("id:pane-1")).toBe(true);
});

test("host command opens command palette and split view toggles cleanly", async () => {
  const app = await open("../App.tsx", {
    width: 1100,
    height: 760,
    platform: "android",
    host: {},
  });

  await app.waitFor("id:yeoyu-root");
  await app.host.send("BrowserCommand", { command: "commandPalette.open" });
  await app.waitFor("id:command-palette-input");
  await app.type("id:command-palette-input", "Split horizontally");
  await app.waitFor("text:Split horizontally");
  await app.keyboard.press("Enter");
  await app.waitFor("id:split-controls");
  await app.waitFor("id:pane-1");
  const width = app.layout("id:pane-0")!.width;
  await app.drag("id:split-divider", { x: 90 });
  expect(app.layout("id:pane-0")!.width > width + 60).toBe(true);
  await app.host.send("BrowserCommand", { command: "browser.split.close" });
  await app.waitFor("id:pane-0");
  expect(app.shows("id:pane-1")).toBe(false);
  expect(app.shows("id:command-palette-input")).toBe(false);

  await app.host.send("BrowserCommand", { command: "find.open" });
  await app.waitFor("id:find-input");
});

test("Android BrowserContentContextMenu linkUri and BrowserNavigation events wire into UI", async () => {
  const app = await open("../App.tsx", {
    width: 1100,
    height: 760,
    platform: "android",
    host: {},
  });

  await app.waitFor("id:yeoyu-root");
  await app.waitFor("id:sidebar-new-tab");

  // Context menu emitted with Android's linkUri key populates actions.
  await app.host.send("BrowserContentContextMenu", {
    requestId: "ctx-1",
    tabId: "tab-1",
    linkUri: "https://example.org/docs",
    title: "Example Docs",
  });
  await app.waitFor("text:Example Docs");
  expect((app.layout("id:action-menu")?.height ?? 0) > 200).toBe(true);
  await app.waitFor("text:Open link in split view");
  await app.back();
});

async function openWithSessions() {
  return open("../App.tsx", {
    width: 1100, height: 760, platform: "android",
    host: { handlers: {
      "runtime.readSnapshot": null,
      "runtime.readLastGoodSnapshot": null,
      "runtime.saveSnapshot": null,
      "runtime.reconcileTabs": true,
      "runtime.configureKeys": true,
      "runtime.consumeContentContext": (data: unknown) => {
        const { requestId } = data as { requestId: string };
        if (requestId === "expired") throw new Error("Page changed");
        return `https://example.org/${requestId}`;
      },
    } },
  });
}

function sessions(app: Awaited<ReturnType<typeof open>>) {
  const post = app.host.posts().filter(message => message.name === "runtime.reconcileTabs").at(-1);
  if (!post) throw new Error("No session reconciliation");
  return (post.data as { tabs: { id: string; private: boolean }[] }).tabs;
}

test("private link splits stay private and cannot be saved", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:sidebar-new-private-tab");
  await app.press("id:sidebar-new-private-tab");
  const previous = sessions(app);
  const source = previous.at(-1)!.id;
  await app.waitFor(`id:private-row-${source}`);
  await app.host.send("BrowserContentContextMenu", {
    requestId: "private", tabId: source, linkUri: "https://example.org/private",
  });
  await app.waitFor("text:Open link in split view");
  await app.press("text:Open link in split view");
  await app.waitFor("id:split-controls");
  const added = sessions(app).filter(tab => !previous.some(old => old.id === tab.id));
  expect(added.length).toBe(1);
  expect(added[0].private).toBe(true);
  await app.waitFor(`id:private-row-${added[0].id}`);
  await app.host.send("BrowserCommand", { command: "browser.splitGroup.save" });
  await app.waitFor("text:Private tabs cannot be saved in a group.");
  expect(app.shows("id:group-save")).toBe(false);
});

test("preview returns to its source or becomes a split, then grid panes detach", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:sidebar-new-tab");
  await app.press("id:sidebar-new-tab");
  const previous = sessions(app);
  const source = previous.at(-1)!.id;
  await app.waitFor(`id:tab-row-${source}`);
  const preview = { tabId: source, requestId: "docs", trigger: "alt" };
  await app.host.send("BrowserLinkPreview", { ...preview, requestId: "expired" });
  expect(app.shows("id:preview-split")).toBe(false);
  expect(sessions(app).length).toBe(previous.length);
  await app.host.send("BrowserLinkPreview", preview);
  await app.waitFor("id:preview-split");
  await app.back();
  await app.waitFor("id:new-tab-clock");
  expect(sessions(app).length).toBe(previous.length);
  await app.host.send("BrowserLinkPreview", { ...preview, requestId: "second" });
  await app.waitFor("id:preview-split");
  await app.press("id:preview-split");
  await app.waitFor("id:split-controls");
  await app.press("id:sidebar-new-tab");
  await app.press("id:sidebar-new-tab");
  await app.host.send("BrowserCommand", { command: "browser.split.grid" });
  await app.waitFor("id:pane-3");
  await app.press("id:detach-3");
  await app.waitFor("id:pane-2");
  expect(app.shows("id:pane-3")).toBe(false);
});

test("closing a focused grid pane keeps the remaining grid even with other tabs", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:sidebar-new-tab");
  for (let i = 0; i < 5; i++) await app.press("id:sidebar-new-tab");
  await app.host.send("BrowserCommand", { command: "tab.activate.1" });
  await app.host.send("BrowserCommand", { command: "browser.split.grid" });
  await app.waitFor("id:pane-3");
  const first = app.layout("id:pane-0")!;
  const fourth = app.layout("id:pane-3")!;
  expect(fourth.x > first.x && fourth.y > first.y).toBe(true);
  await app.host.send("BrowserCommand", { command: "tab.close" });
  expect(app.shows("id:pane-2")).toBe(true);
  expect(app.shows("id:pane-3")).toBe(false);
});

test("split commands use the preview and its source without creating a blank tab", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:sidebar-new-tab");
  await app.press("id:sidebar-new-tab");
  const source = sessions(app).at(-1)!.id;
  for (const command of ["browser.split", "browser.split.vertical", "browser.split.horizontal"]) {
    await app.host.send("BrowserLinkPreview", { tabId: source, requestId: command, trigger: "alt" });
    await app.waitFor("id:preview-split");
    const before = sessions(app).map(tab => tab.id);
    await app.host.send("BrowserCommand", { command });
    await app.waitFor("id:split-controls");
    expect(app.shows("id:preview-split")).toBe(false);
    expect(sessions(app).map(tab => tab.id)).toEqual(before);
    await app.host.send("BrowserCommand", { command: "browser.split.close" });
    await app.press(`id:tab-row-${source}`);
  }
});

test("a split survives preview close and a new tab takes over the preview", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:sidebar-new-tab");
  await app.host.send("BrowserCommand", { command: "browser.split.horizontal" });
  await app.waitFor("id:split-controls");
  const source = sessions(app).at(-1)!.id;
  const preview = { tabId: source, requestId: "first", trigger: "alt" };
  await app.host.send("BrowserLinkPreview", preview);
  await app.waitFor("id:preview-split");
  await app.host.send("BrowserCommand", { command: "tab.close" });
  expect(app.shows("id:preview-split")).toBe(false);
  expect(app.shows("id:split-controls")).toBe(true);
  await app.host.send("BrowserLinkPreview", { ...preview, requestId: "again" });
  await app.waitFor("id:preview-split");
  await app.host.send("BrowserCommand", { command: "tab.new" });
  expect(app.shows("id:preview-split")).toBe(false);
  expect(app.shows("id:split-controls")).toBe(false);
  await app.waitFor("id:new-tab-clock");
});

test("toolbar is recoverable without shortcuts and keyboard edits reject duplicates", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:address-trigger");
  await app.host.send("BrowserCommand", { command: "toolbar.toggle" });
  await app.waitFor("id:restore-toolbar");
  expect(app.shows("id:address-trigger")).toBe(false);
  await app.press("id:restore-toolbar");
  await app.waitFor("id:address-trigger");
  await app.press("id:sidebar-settings-btn");
  await app.press("id:settings-nav-advanced");
  await app.press("text:Keyboard shortcuts");
  await app.waitFor("id:shortcut-add-tab.new");
  await app.press("id:shortcut-add-tab.new");
  await app.type("id:shortcut-key", "t");
  await app.press("id:shortcut-save");
  await app.waitFor("text:That shortcut is already assigned.");
});

test("site searches validate the template and become available as an engine", async () => {
  const app = await openWithSessions();
  await app.waitFor("id:sidebar-settings-btn");
  await app.press("id:sidebar-settings-btn");
  await app.type("id:site-keyword", "docs");
  await app.press("id:site-save");
  await app.waitFor("text:Use an HTTP or HTTPS URL without credentials. Put %s once after the domain.");
  await app.type("id:site-template", "https://example.org/search?q=%s");
  await app.press("id:site-save");
  await app.waitFor("text:docs (docs)");
});

test("compact phone viewport shows bottom navigation bar", async () => {
  const app = await open("../App.tsx", {
    width: 390,
    height: 844,
    platform: "android",
  });

  await app.waitFor("id:yeoyu-root");
  await app.waitFor("id:phone-tabs-btn");
  expect(app.shows("id:sidebar-toggle-btn")).toBe(false);
});

test("secondary OS window mounts YeoyuWindow from host params", async () => {
  const app = await open("../App.tsx", {
    width: 800,
    height: 600,
    platform: "android",
    host: {
      params: { root: "window", windowId: "win-test-1", initialTabId: "tab-1" },
    },
  });

  await app.waitFor("id:address-trigger");
  expect(app.shows("id:sidebar-toggle-btn")).toBe(false);
  await app.press("id:window-tabs");
  await app.waitFor("text:Show tabs in this Space");
});
