import React from "react";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { URL } from "node:url";
import { sidebarPresentation } from "../src/domains/workspaces/query/sidebarPresentation";
import { translate, type TranslationKey } from "../src/shared/i18n/lib/i18n";
import { parse } from "@babel/parser";
import { appClasses as c } from "../src/shared/ui/constants/appStyles";
import { cn } from "../src/shared/ui/lib/cn";
import { space } from "../src/shared/ui/constants/theme";
const require = createRequire(import.meta.url);
const { transformSync } = require("@babel/core");
const source = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const ast = parse(source, {
  sourceType: "module",
  plugins: ["typescript", "jsx"],
});

function listElement(rail: boolean): string {
  const elements: string[] = [];
  const visit = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (node.type === "JSXElement") {
      const opening = node.openingElement;
      const isExpanded = opening.attributes.some(
        (attribute: any) =>
          attribute.name?.name === "ref" &&
          attribute.value?.expression?.name === "tabListRef"
      );
      const isRail =
        opening.name?.name === "View" &&
        opening.attributes.some(
          (attribute: any) =>
            attribute.name?.name === "className" &&
            attribute.value?.expression?.object?.name === "c" &&
            attribute.value?.expression?.property?.name === "tabScrollWrap"
        );
      if (rail ? isRail : isExpanded)
        elements.push(source.slice(node.start, node.end));
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  };
  visit(ast);
  if (elements.length !== 1)
    throw new Error(
      `Expected one ${rail ? "rail" : "expanded"} App list, found ${
        elements.length
      }`
    );
  return elements[0]!;
}

// Execute the actual App list expressions. Eager .map() used to create every
// tab row before the incoming GeckoView could mount in the same native batch.
function renderList(rail: boolean, grouped = false) {
  const tabs = Array.from({ length: 1000 }, (_, i) => ({
    id: `tab-${i}`,
    workspaceId: "a",
    title: `Tab ${i}`,
    url: "https://example.com",
    favorite: false,
    pinned: false,
  }));
  let rendered = 0;
  const sidebar = sidebarPresentation({
    tabs,
    workspaceId: "a",
    focusedId: "tab-1",
    bookmarks: [],
    folders: grouped ? [{ id: "docs", title: "Docs", workspaceId: "a" }] : [],
    split: grouped
      ? {
          first: "tab-0",
          second: "tab-1",
          orientation: "horizontal",
          ratio: 0.5,
        }
      : null,
  });
  const bindings = {
    React,
    Animated: { View: "View" },
    AnimatedView: "View",
    View: "View",
    Text: "Text",
    FlatList: "FlatList",
    RailList: "RailList",
    UnikitSeparator: "Separator",
    IconButton: "IconButton",
    compactWindow: true,
    iconButtonHitSlop: () => 0,
    controlVariants: () => "",
    goHome: () => {},
    ScrollView: "ScrollView",
    SidebarPressable: "SidebarPressable",
    ChromeIcon: "Icon",
    DragSource: "DragSource",
    Favicon: "Favicon",
    SplitSidebarItem: "SplitSidebarItem",
    SidebarFolderItem: "SidebarFolderItem",
    FolderDisclosure: "FolderDisclosure",
    SidebarSyncRegion: "SidebarSyncRegion",
    SidebarSyncedTabsRegion: "SidebarSyncedTabsRegion",
    syncState: {
      tree: null,
      tabs: null,
      syncing: false,
      lastResult: null,
    },
    createTabInActiveMode: () => {},
    sidebar,
    sidebarMenu: null,
    expandedFolders: new Set(),
    // The harness renders the library view: a null panel pointer short-
    // circuits the panel view branch inside the extracted list element.
    openPanel: null,
    openSplitCollection: () => {},
    renderRailFolder: (item: { folder: { id: string } }) =>
      React.createElement("SidebarFolderItem", { key: item.folder.id }),
    renderSidebarFolderTree: (item: { folder: { id: string } }) =>
      React.createElement("SidebarFolderItem", { key: item.folder.id }),
    tabListRef: null,
    pinnedSectionRef: null,
    ordinarySectionRef: null,
    c,
    cn,
    spaceStyle: {},
    theme: {},
    space,
    activeWorkspace: { name: "A" },
    activeColor: undefined,
    state: { tabs, activeWorkspaceId: "a" },
    ordinaryTabs: tabs,
    railTabs: tabs,
    privateTabs: [],
    createPrivateTabAndShow: () => {},
    initialSidebarRows: 24,
    spaceFolders: [],
    spaceBookmarks: [],
    favoriteTabs: [],
    splitPaneIds: [],
    playing: [],
    renderSidebarTab: (tab: (typeof tabs)[number]) => {
      rendered++;
      return React.createElement("Tab", { key: tab.id, id: tab.id });
    },
    moveDrag: () => {},
    finishDrag: () => {},
    cancelDrag: () => {},
    reducedMotion: false,
    tabLabel: (tab: (typeof tabs)[number]) => tab.title,
    tr: (key: TranslationKey, values?: Record<string, string | number>) =>
      translate("en", key, values),
  };
  const code = transformSync("return (" + listElement(rail) + ");", {
    filename: "App.tsx",
    babelrc: false,
    configFile: false,
    parserOpts: { allowReturnOutsideFunction: true },
    presets: [require.resolve("@react-native/babel-preset")],
  }).code;
  const tree = new Function("require", ...Object.keys(bindings), code)(
    require,
    ...Object.values(bindings)
  );
  const nodes: React.ReactElement<Record<string, any>>[] = [];
  function walk(node: React.ReactNode) {
    React.Children.forEach(node, (child) => {
      if (!React.isValidElement<Record<string, any>>(child)) return;
      nodes.push(child);
      walk(child.props.children);
      walk(child.props.ListHeaderComponent);
      walk(child.props.header);
      walk(child.props.actions);
    });
  }
  walk(tree);
  return { nodes, tabs, sidebar, rendered: () => rendered };
}

test("the collapsed rail supplies all four actions to its scrollable list", () => {
  const { nodes } = renderList(true);
  const actions = nodes.find((node) => node.type === "RailList")!.props.actions;
  const labels = React.Children.toArray(actions.props.children).flatMap((child) => {
    if (!React.isValidElement<Record<string, string>>(child)) return [];
    return child.props.accessibilityLabel ?? child.props.label ?? [];
  });
  expect(labels).toEqual(["chrome.openSpaces", "chrome.androidHome", "chrome.settings", "chrome.newTab"]
    .map((key) => translate("en", key as TranslationKey)));
});

for (const rail of [false, true]) {
  test(`${
    rail ? "rail" : "expanded"
  } sidebar defers a thousand offscreen rows`, () => {
    const { nodes, tabs, sidebar, rendered } = renderList(rail);
    expect(rendered()).toBe(0);
    expect(nodes.filter((node) => node.type === "DragSource")).toHaveLength(0);
    const lists = nodes.filter((node) => node.type === (rail ? "RailList" : "FlatList"));
    expect(lists).toHaveLength(1);
    const props = lists[0]!.props;
    expect(props.data).toEqual(rail ? sidebar.railTabs : sidebar.ordinaryTabs);
    expect(props.initialNumToRender).toBeLessThan(1000);
    expect(props.keyExtractor(tabs[997])).toBe("tab-997");
    expect(typeof props.renderItem).toBe("function");
  });

  test(`${
    rail ? "rail" : "expanded"
  } App renders one pair and a folder instead of two split members`, () => {
    const { nodes } = renderList(rail, true);
    expect(
      nodes.filter((node) => node.type === "SplitSidebarItem")
    ).toHaveLength(1);
    expect(
      nodes.filter((node) => node.type === "SidebarFolderItem")
    ).toHaveLength(1);
    const data = nodes.find((node) => node.type === (rail ? "RailList" : "FlatList"))!.props.data;
    expect(data.map((tab: { id: string }) => tab.id)).not.toContain("tab-0");
    expect(data.map((tab: { id: string }) => tab.id)).not.toContain("tab-1");
  });
}
