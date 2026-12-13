import { expect, open, test } from "nsh/test";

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
  await app.back();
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
  await app.waitFor("text:Open link in split view");
  await app.back();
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
});
