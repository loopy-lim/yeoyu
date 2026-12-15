import { expect, open, test } from "nsh/test";

test("desktop window mounts a browser tab and restores its sidebar", async () => {
  const app = await open("../App.tsx", { platform: "linux", width: 1200, height: 800 });
  await app.waitFor("id:sidebar-new-tab");
  await app.press("id:sidebar-new-tab");
  await app.waitFor("id:desktop-page-tab-2");
  await app.press("id:sidebar-toggle-btn");
  await app.press("id:rail-expand-btn");
  await app.waitFor("id:address-trigger");
  await app.press("id:address-trigger");
  expect(app.shows("id:address-input")).toBe(true);
});
