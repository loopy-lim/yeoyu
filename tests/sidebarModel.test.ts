import { expect, test } from "bun:test";
import {
  activatableTabs,
  bookmarkTabsForSpace,
  libraryItemsForSpace,
  favoriteDropIndex,
  favoriteMoveIndex,
  isStalePanelPointer,
  sidebarAddressLabel,
  sidebarTabMoveIndex,
  sidebarDropChange,
  liveSplitLayout,
  batchCloseTargets,
  batchMoveTargets,
  clearUnpinnedTargets,
} from "../src/domains/workspaces/lib/sidebarModel";

test("a retained saved tab cannot survive in a frozen split after its live page closes", () => {
  const layout = { first: "saved", second: "ordinary", ratio: 0.5 };
  expect(liveSplitLayout(layout, [{ id: "saved" }, { id: "ordinary" }])).toBe(
    layout
  );
  expect(
    liveSplitLayout(layout, [
      { id: "saved", suspended: true },
      { id: "ordinary" },
    ])
  ).toBeNull();
  expect(liveSplitLayout(layout, [{ id: "ordinary" }])).toBeNull();
});

test("tab reordering follows measured rows and keeps unrelated tabs in place", () => {
  const tabs = [{ id: "a" }, { id: "other-space" }, { id: "b" }, { id: "c" }];
  const rows = [
    { id: "a", y: 100, height: 34 },
    { id: "b", y: 140, height: 34 },
    { id: "c", y: 180, height: 34 },
  ];
  expect(sidebarTabMoveIndex(tabs, "a", 210, rows)).toBe(3);
  expect(sidebarTabMoveIndex(tabs, "c", 90, rows)).toBe(0);
  expect(sidebarTabMoveIndex(tabs, "b", 157, rows)).toBe(2);
  expect(sidebarTabMoveIndex(tabs, "a", 150, rows)).toBe(1);
  expect(sidebarTabMoveIndex(tabs, "a", 160, rows)).toBe(2);
  expect(sidebarTabMoveIndex(tabs, "a", 100, [])).toBeNull();
});

test("only crossing sidebar regions changes the saved-tab role", () => {
  expect(sidebarDropChange({ pinned: true }, "pinned")).toBeNull();
  expect(sidebarDropChange({ favorite: true }, "favorites")).toBeNull();
  expect(sidebarDropChange({ favorite: true }, "pinned")).toBe("pin");
  expect(sidebarDropChange({ pinned: true }, "ordinary")).toBe("unpin");
  expect(sidebarDropChange({ favorite: true }, "ordinary")).toBe("unfavorite");
  expect(sidebarDropChange({}, "pinned")).toBe("pin");
  expect(sidebarDropChange({ pinned: true }, "favorites")).toBe("favorite");
});

test("dropping an ordinary tab between favorites uses the existing favorite grid", () => {
  const tabs = [
    { id: "a", favorite: true },
    { id: "new" },
    { id: "b", favorite: true },
  ];
  expect(favoriteMoveIndex(tabs, "new", 0)).toBe(0);
  expect(favoriteMoveIndex(tabs, "new", 1)).toBe(1);
  expect(favoriteMoveIndex(tabs, "new", 2)).toBe(2);
});

test("favorite drop follows measured wrapped tiles rather than a fixed stride", () => {
  const tiles = [
    { x: 0, y: 0, width: 70, height: 40 },
    { x: 76, y: 0, width: 70, height: 40 },
    { x: 152, y: 0, width: 70, height: 40 },
    { x: 0, y: 46, width: 70, height: 40 },
  ];
  expect(favoriteDropIndex(90, 20, tiles)).toBe(1);
  expect(favoriteDropIndex(220, 20, tiles)).toBe(3);
  expect(favoriteDropIndex(10, 65, tiles)).toBe(3);
  expect(favoriteDropIndex(90, 65, tiles)).toBe(4);
  expect(favoriteDropIndex(20, 20, [])).toBe(0);
});

test("moving a favorite translates insertion slots after removing its old position", () => {
  const tabs = [
    { id: "a", favorite: true },
    { id: "ordinary", favorite: false },
    { id: "b", favorite: true },
    { id: "c", favorite: true },
  ];
  expect(favoriteMoveIndex(tabs, "a", 3)).toBe(3);
  expect(favoriteMoveIndex(tabs, "c", 0)).toBe(0);
  expect(favoriteMoveIndex(tabs, "a", 1)).toBe(0);
  expect(favoriteMoveIndex(tabs, "b", 3)).toBe(3);
  expect(favoriteMoveIndex(tabs, "missing", 0)).toBeNull();
});

test("favorite reordering translates visible slots while split members stay at their saved positions", () => {
  const tabs = [
    { id: "paired", favorite: true },
    { id: "a", favorite: true },
    { id: "b", favorite: true },
    { id: "new" },
  ];
  expect(favoriteMoveIndex(tabs, "b", 0, ["a", "b"])).toBe(1);
  expect(favoriteMoveIndex(tabs, "a", 2, ["a", "b"])).toBe(2);
  expect(favoriteMoveIndex(tabs, "new", 1, ["a", "b"])).toBe(2);
  expect(favoriteMoveIndex(tabs, "new", 0, [])).toBe(3);
});

test("sidebar address exposes the domain while retaining non-web destinations", () => {
  expect(sidebarAddressLabel("https://www.example.com/path?q=private")).toBe(
    "example.com"
  );
  expect(sidebarAddressLabel("http://localhost:8080/page")).toBe(
    "localhost:8080"
  );
  expect(sidebarAddressLabel("about:blank")).toBe("");
  expect(sidebarAddressLabel("file:///storage/document.pdf")).toBe(
    "document.pdf"
  );
});

test("sidebar item ownership is stable after navigation and belongs to the selected Space", () => {
  const tabs = [
    {
      id: "a",
      bookmarkId: "docs-first",
      workspaceId: "first",
      url: "https://docs.example/away",
    },
    {
      id: "b",
      bookmarkId: "docs-second",
      workspaceId: "second",
      url: "https://docs.example/home",
    },
    { id: "global", bookmarkId: "news", workspaceId: "second", favorite: true },
  ];
  expect(bookmarkTabsForSpace(tabs, "first").get("docs-first")?.id).toBe("a");
  expect(bookmarkTabsForSpace(tabs, "second").get("docs-second")?.id).toBe("b");
  expect(bookmarkTabsForSpace(tabs, "first").has("docs-second")).toBe(false);
  expect(bookmarkTabsForSpace(tabs, "first").has("news")).toBe(false);
  expect(bookmarkTabsForSpace(tabs, "second").get("news")?.id).toBe("global");
  expect(bookmarkTabsForSpace(tabs, "third").size).toBe(0);
});

test("Space libraries isolate bookmarks and folders, including empty and unknown Spaces", () => {
  const bookmarks = [
    { id: "personal", workspaceId: "personal", folderId: "personal-folder" },
    { id: "work", workspaceId: "work", folderId: "work-folder" },
    { id: "unmigrated" },
  ];
  const folders = [
    { id: "work-folder", workspaceId: "work" },
    { id: "personal-folder", workspaceId: "personal" },
  ];
  expect(
    libraryItemsForSpace(bookmarks, "work").map((item) => item.id)
  ).toEqual(["work"]);
  expect(libraryItemsForSpace(folders, "work").map((item) => item.id)).toEqual([
    "work-folder",
  ]);
  expect(
    libraryItemsForSpace(bookmarks, "personal").map((item) => item.id)
  ).toEqual(["personal"]);
  expect(libraryItemsForSpace(bookmarks, "new-space")).toEqual([]);
  expect(libraryItemsForSpace(folders, "new-space")).toEqual([]);
  expect(libraryItemsForSpace([], "work")).toEqual([]);
});

test("batch close skips saved roles and closed sessions", () => {
  const tabs = [
    { id: "a", favorite: true },
    { id: "b", pinned: true },
    { id: "c" },
    { id: "d", suspended: true },
    { id: "e" },
  ];
  expect(
    batchCloseTargets(["a", "b", "c", "d", "e", "missing"], tabs)
  ).toEqual(["c", "e"]);
});

test("batch move skips favorites, private tabs, and same-Space rows", () => {
  const tabs = [
    { id: "a", favorite: true, workspaceId: "home" },
    { id: "b", private: true, workspaceId: "home" },
    { id: "c", workspaceId: "home" },
    { id: "d", workspaceId: "work" },
  ];
  expect(batchMoveTargets(["a", "b", "c", "d"], tabs, "work")).toEqual([
    "c",
  ]);
});

test("clear unpinned keeps favorites, pins, private tabs, and other Spaces", () => {
  const tabs = [
    { id: "fav", favorite: true, workspaceId: "home" },
    { id: "pin", pinned: true, workspaceId: "home" },
    { id: "priv", private: true, workspaceId: "home" },
    { id: "closed", suspended: true, workspaceId: "home" },
    { id: "today", workspaceId: "home" },
    { id: "other", workspaceId: "work" },
  ];
  expect(clearUnpinnedTargets(tabs, "home")).toEqual(["today"]);
});

test("activation candidates keep sidebar panels out of every selectable list", () => {
  const tabs = [
    { id: "page", workspaceId: "home" },
    { id: "panel", workspaceId: "home", panel: true },
    { id: "panel-fav", favorite: true, workspaceId: "work", panel: true },
    { id: "fav", favorite: true, workspaceId: "work" },
    { id: "asleep", workspaceId: "home", suspended: true },
    { id: "other-space", workspaceId: "work" },
  ];
  // Tab cycling, number keys, and quick-open all draw from this list; a
  // panel picked from it would hit the domain's activation rejection.
  expect(activatableTabs(tabs, "home").map((tab) => tab.id)).toEqual([
    "page",
    "fav",
  ]);
  expect(activatableTabs([], "home")).toEqual([]);
  expect(activatableTabs(null, "home")).toEqual([]);
  expect(activatableTabs(undefined, "home")).toEqual([]);
});

test("split candidates and split panes never take a sidebar panel", () => {
  const tabs = [
    { id: "page", workspaceId: "home" },
    { id: "panel", workspaceId: "home", panel: true },
    { id: "fav", favorite: true, workspaceId: "work" },
  ];
  // The split picker and the splitCandidate probe draw from the activation
  // list: a panel in a pane would double-own the sidebar panel session.
  const candidates = activatableTabs(tabs, "home");
  expect(candidates.map((tab) => tab.id)).toEqual(["page", "fav"]);
  // A persisted layout that somehow references a panel never validates live.
  expect(
    liveSplitLayout({ first: "page", second: "panel" }, candidates)
  ).toBeNull();
});

test("panel pointer survives the boot race and only sweeps once both sources land", () => {
  const tabs = [
    { id: "page", workspaceId: "home" },
    { id: "panel", workspaceId: "home", panel: true },
  ];
  // The preferences read can beat the snapshot restore: before hydration or
  // without a tab list, an unresolved pointer means "not loaded yet", not
  // gone — clearing it then would persist the erasure across restarts.
  expect(isStalePanelPointer(false, tabs, "panel")).toBe(false);
  expect(isStalePanelPointer(true, null, "panel")).toBe(false);
  expect(isStalePanelPointer(true, undefined, "panel")).toBe(false);
  // Once both sources are in, the sweep behaves like the old guard.
  expect(isStalePanelPointer(true, tabs, "panel")).toBe(false);
  expect(isStalePanelPointer(true, tabs, "gone")).toBe(true);
  // An id that no longer marks a panel tab is just as dead as a removed one.
  expect(isStalePanelPointer(true, tabs, "page")).toBe(true);
  expect(isStalePanelPointer(true, tabs, undefined)).toBe(false);
  expect(isStalePanelPointer(true, tabs, null)).toBe(false);
});
