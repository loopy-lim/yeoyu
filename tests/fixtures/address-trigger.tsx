import { afterEach, expect, mock, test } from "bun:test";
import "../uniwindTestHarness";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { parse } from "@babel/parser";
import { cn } from "../../src/shared/ui/lib/cn";
import { sidebarAddressLabel } from "../../src/domains/workspaces/lib/sidebarModel";
import { compactToolbarAddressWidth, compactToolbarItems } from "../../src/shared/ui/lib/touchTargets";
import { TOUCH_TARGET } from "../../src/shared/ui/constants/theme";
import { translate, type TranslationKey } from "../../src/shared/i18n/lib/i18n";
import { defaultToolbar, peekToolbar } from "../../src/domains/settings/lib/toolbar";
import type { ToolbarControl, ToolbarLayout } from "../../src/domains/settings/lib/toolbar";
import type { BrowserSecurity } from "../../src/app/hooks/useBrowserWorkflows";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View",
  Image: "Image",
  Text: "Text",
  Pressable: "Pressable",
  Animated: { View: "View" },
}));
mock.module("react-native-svg", () => ({ default: "Svg", Path: "Path" }));
const { AddressTrigger } = await import("../../src/domains/navigation/component/AddressTrigger");

// Execute both production App entries so passing a display-only host cannot
// silently disable the security indicator again.
const source = readFileSync(
  new URL("../../src/App.tsx", import.meta.url),
  "utf8"
);
const ast = parse(source, {
  sourceType: "module",
  plugins: ["typescript", "jsx"],
});
const entries: string[] = [];
const placements: boolean[] = [];
let toolbarAddress = "";
let toolbarExpression = "";
let addressExpression = "";
let toolbarPeekControls = "";
let toolbarPeekStrip = "";
function visit(node: any) {
  if (!node || typeof node !== "object") return;
  if (node.type === "VariableDeclarator" && node.id.name === "toolbarControls")
    toolbarExpression = source.slice(node.init.start, node.init.end);
  if (node.type === "VariableDeclarator" && node.id.name === "toolbarPeekControls")
    toolbarPeekControls = source.slice(node.start, node.end);
  if (
    node.type === "JSXExpressionContainer" &&
    node.expression.type === "LogicalExpression" &&
    source.slice(node.start, node.end).includes('"chrome.showToolbar"')
  )
    toolbarPeekStrip = source.slice(node.expression.start, node.expression.end);
  if (node.type === "VariableDeclarator" && node.id.name === "addressValue")
    addressExpression = source.slice(node.init.start, node.init.end);
  if (node.type === "CallExpression" && node.callee.name === "toolbarControls")
    placements.push(node.arguments[0].value);
  if (
    node.type === "JSXElement" &&
    node.openingElement.name.name === "AddressTrigger"
  ) {
    const jsx = source.slice(node.start, node.end);
    if (jsx.includes("inSidebar")) toolbarAddress = jsx;
    else entries.push(jsx);
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") visit(value);
  }
}
visit(ast);
if (!toolbarPeekControls || !toolbarPeekStrip) throw new Error("App toolbar peek boundary changed");
entries.unshift(...placements.map((inSidebar) => `((inSidebar) => (${toolbarAddress}))(${inSidebar})`));
const appEntry = (index: number, url: string, security?: BrowserSecurity) => {
  const compiled = require("@babel/core").transformSync(
    `const addressValue = (${addressExpression}); const value = (${entries[index]});`,
    {
      filename: "App.tsx",
      babelrc: false,
      configFile: false,
      presets: [require.resolve("@react-native/babel-preset")],
    }
  ).code;
  return new Function(
    "React",
    "require",
    "AddressTrigger",
    "targetUrl",
    "NEW_TAB_URL",
    "displayUrl",
    "target",
    "browser",
    "openLocationEditor",
    compiled + "\nreturn value;"
  )(
    React,
    require,
    AddressTrigger,
    url,
    "about:blank",
    sidebarAddressLabel,
    "current",
    { security: { current: security } },
    () => {}
  ) as React.ReactElement;
};
const trees: ReactTestRenderer[] = [];
async function mount(element: React.ReactElement) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(element);
  });
  trees.push(tree);
  return tree;
}
afterEach(async () => {
  await act(() => trees.splice(0).forEach((tree) => tree.unmount()));
});
const secure: BrowserSecurity = {
  tabId: "current",
  origin: "https://www.example.com:8443",
  host: "www.example.com",
  known: true,
  secure: true,
  exception: false,
  mixedActive: false,
  mixedPassive: false,
};
const securityGlyphs = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(
      (node) => node.props.name === "lock" || node.props.name === "warning"
    )
    .map((node) => node.props.name);
const labels = (tree: ReactTestRenderer) =>
  tree.root
    .findAllByType("Text" as React.ElementType)
    .map((node) => node.children.join(""));

const { ExtensionActionsBar } = await import("../../src/domains/extensions/component/ExtensionActionsBar");
const toolbarShowing = (...ids: ToolbarControl[]) =>
  defaultToolbar.map(({ id }) => ({ id, visible: ids.includes(id) }));
const fourSlots = toolbarShowing("address", "extensions");
const oneSlot = toolbarShowing("back", "forward", "reload", "address", "extensions");
const compiled = require("@babel/core").transformSync(`const render = ${toolbarExpression};`, {
  filename: "App.tsx", babelrc: false, configFile: false,
  presets: [require.resolve("@react-native/babel-preset")],
}).code;
const IconButton = ({ label }: { label: string }) =>
  React.createElement("Pressable", { accessibilityLabel: label });
const buttonLabels = (tree: ReactTestRenderer) =>
  tree.root.findAllByType("Pressable" as React.ElementType)
    .map((button) => button.props.accessibilityLabel as string);
async function renderToolbar(
  toolbar: ToolbarLayout,
  overrides: Record<string, unknown>,
  bottom: boolean,
) {
  const bindings = {
    React, require, View: "View", IconButton, ExtensionActionsBar, AddressTrigger, compactToolbarItems,
    tr: (key: TranslationKey) => translate("en", key),
    ui: { toolbar }, compactWindow: true, windowWidth: 360, canvasToolbarFrameDp: 20,
    safeInsets: { left: 0, right: 0 }, target: null, addressValue: "",
    goBack: () => {}, canGoBack: false, canGoForward: false, targetLoading: false,
    canToggleReader: false, readerActive: false, toggleReaderMode: () => {},
    extensionActions: [{ id: "example", name: "Example", actionEnabled: true, icon: "", badge: "" }],
    openExtensionAction: () => {},
    ...overrides,
  };
  const controls = new Function(...Object.keys(bindings), "bottomChrome", compiled + "\nreturn render(false);");
  const tree = await mount(<>{controls(...Object.values(bindings), bottom)}</>);
  const fixed = toolbar.filter(({ id, visible }) => visible && id !== "extensions").length;
  expect(compactToolbarAddressWidth(360, buttonLabels(tree).length - fixed, 20, toolbar, bottom))
    .toBeGreaterThanOrEqual(TOUCH_TARGET.floor);
  return tree;
}

test("App keeps an installed extension beside the address when navigation is hidden", async () => {
  for (const bottom of [false, true]) {
    const tree = await renderToolbar(fourSlots, {}, bottom);
    expect(buttonLabels(tree)).toContain("Open Example controls");
  }
});

test("a disabled extension action yields its slot to enabled actions and the reader toggle", async () => {
  const action = (name: string, actionEnabled: boolean) => ({
    id: name, name, actionEnabled, icon: "", badge: "",
  });
  const off = action("Off", false);
  const reader = { canToggleReader: true, readerActive: true };
  const navigation = ["Back", "Forward", "Reload", "Edit address"];
  for (const bottom of [false, true]) {
    const four = await renderToolbar(fourSlots, {
      ...reader,
      extensionActions: [
        action("One", true), action("Two", true), action("Three", true), off, action("Four", true),
      ],
    }, bottom);
    expect(buttonLabels(four)).toEqual([
      "Edit address", "Open One controls", "Open Two controls",
      "Open Three controls", "Open Four controls",
    ]);
    const behind = await renderToolbar(oneSlot, {
      ...reader, extensionActions: [off, action("On", true)],
    }, bottom);
    expect(buttonLabels(behind)).toEqual([...navigation, "Open On controls"]);
    const alone = await renderToolbar(oneSlot, { ...reader, extensionActions: [off] }, bottom);
    expect(buttonLabels(alone)).toEqual([
      ...navigation, bottom ? "Exit reader mode" : "Open Off controls",
    ]);
  }
});

test("expanded and compact App addresses show verified trust while displaying a short host", async () => {
  expect(placements).toEqual([true, false, false]);
  expect(entries).toHaveLength(5);
  for (let index = 0; index < entries.length; index++) {
    const tree = await mount(
      appEntry(index, "https://www.example.com:8443/docs?q=tab", secure)
    );
    expect(securityGlyphs(tree)).toEqual(["lock"]);
    expect(labels(tree)).toEqual(["example.com:8443"]);
    expect(
      tree.root.findByType("Pressable" as React.ElementType).props
        .accessibilityHint
    ).toContain("https://www.example.com:8443/docs?q=tab");
  }
});

test("each App address exposes certificate, mixed-content and plain-HTTP warnings", async () => {
  const cases = [
    {
      url: "https://www.example.com:8443/docs",
      security: { ...secure, exception: true },
    },
    {
      url: "https://www.example.com:8443/docs",
      security: { ...secure, mixedActive: true },
    },
    {
      url: "http://www.example.com:8443/docs",
      security: {
        ...secure,
        origin: "http://www.example.com:8443",
        secure: false,
      },
    },
  ];
  for (let index = 0; index < entries.length; index++) {
    for (const item of cases) {
      const tree = await mount(appEntry(index, item.url, item.security));
      expect(securityGlyphs(tree)).toEqual(["warning"]);
    }
  }
});

test("loading, unverified and stale origins cannot claim a trusted connection", async () => {
  const url = "https://www.example.com:8443/docs";
  for (const security of [
    undefined,
    { ...secure, known: false },
    { ...secure, origin: "https://www.example.com" },
    { ...secure, origin: "http://www.example.com:8443" },
  ]) {
    const tree = await mount(
      <AddressTrigger url={url} security={security} onPress={() => {}} />
    );
    expect(securityGlyphs(tree)).toEqual([]);
  }
});

test("new tabs and local files keep their existing readable labels without a network trust claim", async () => {
  const empty = await mount(appEntry(0, "about:blank", secure));
  expect(securityGlyphs(empty)).toEqual([]);
  expect(
    empty.root.findAll((node) => node.props.name === "search")
  ).toHaveLength(1);
  const file = await mount(
    appEntry(1, "file:///storage/My%20Document.pdf", secure)
  );
  expect(securityGlyphs(file)).toEqual([]);
  expect(labels(file)).toEqual(["My Document.pdf"]);
  expect(
    file.root.findByType("Pressable" as React.ElementType).props
      .accessibilityHint
  ).toContain("file:///storage/My%20Document.pdf");
});

const peekCompiled = require("@babel/core").transformSync(
  `const Peek = () => {
    const [toolbarPeek, setToolbarPeek] = React.useState(false);
    const ${toolbarPeekControls};
    return ${toolbarPeekStrip};
  };`,
  {
    filename: "App.tsx",
    babelrc: false,
    configFile: false,
    presets: [require.resolve("@react-native/babel-preset")],
  }
).code;
const pressable = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) => node.type === ("Pressable" as React.ElementType) && node.props.accessibilityLabel === label
  );
async function renderToolbarPeek(toolbar: ToolbarLayout, bottom: boolean) {
  const updateUi = mock((_action: { type: string }) => {});
  const bindings = {
    React, require, View: "View", Pressable: "Pressable", IconButton, AddressTrigger,
    ChromeIcon: () => null, cn, peekToolbar,
    tr: (key: TranslationKey) => translate("en", key),
    ui: { toolbarHidden: true, toolbar }, contentFullscreen: false, isLittleArc: false,
    bottomChrome: bottom, canGoBack: false, goBack: () => {}, addressValue: "",
    target: null, browser: { security: {} }, openLocationEditor: () => {}, updateUi,
  };
  const Peek = new Function(
    ...Object.keys(bindings),
    peekCompiled + "\nreturn Peek;"
  )(...Object.values(bindings));
  const tree = await mount(React.createElement(Peek));
  const views = () => tree.root.findAllByType("View" as React.ElementType);
  const strip = () => views()[0];
  return {
    tree, updateUi, views,
    classes: () => String(strip().props.className).split(" "),
    enter: (pointerType: string) =>
      act(() => strip().props.onPointerEnter({ nativeEvent: { pointerType } })),
    leave: () => act(() => strip().props.onPointerLeave()),
  };
}

test("the hidden-toolbar peek previews only the visible controls it hosts, in the user's order", async () => {
  const show = "Show navigation toolbar";
  const layout = (visible: ToolbarControl[], ids: ToolbarControl[] = defaultToolbar.map(({ id }) => id)) =>
    ids.map((id) => ({ id, visible: visible.includes(id) }));
  const cases: [ToolbarControl[], string[], boolean][] = [
    [["back", "address"], ["Back", "Edit address", show], true],
    [["address"], ["Edit address", show], true],
    [["back"], ["Back", show], false],
    [["forward", "reload", "extensions", "split"], [show], false],
    [[], [show], false],
  ];
  for (const bottom of [false, true]) {
    const place = bottom ? "bottom-0" : "top-0";
    for (const [visible, opened, wide] of cases) {
      const peek = await renderToolbarPeek(layout(visible), bottom);
      expect(buttonLabels(peek.tree)).toEqual([show]);
      expect(peek.classes()).toContain(place);
      expect(peek.classes()).not.toContain("left-0");
      expect(pressable(peek.tree, show).props.className).toContain("size-[48px]");
      await peek.enter("touch");
      expect(buttonLabels(peek.tree)).toEqual([show]);
      await peek.enter("mouse");
      expect(buttonLabels(peek.tree)).toEqual(opened);
      expect(peek.classes().includes("left-0")).toBe(wide);
      await peek.leave();
      expect(buttonLabels(peek.tree)).toEqual([show]);
      expect(peek.classes()).not.toContain("left-0");
      await peek.enter("mouse");
      await act(() => pressable(peek.tree, show).props.onPress());
      expect(peek.updateUi.mock.calls).toEqual([[{ type: "showToolbar" }]]);
      expect(buttonLabels(peek.tree)).toEqual([show]);
    }
  }
  const addressFirst = await renderToolbarPeek(
    layout(["back", "address"], ["address", "back", "forward", "reload", "extensions", "split"]),
    false
  );
  await addressFirst.enter("mouse");
  expect(buttonLabels(addressFirst.tree)).toEqual(["Edit address", "Back", show]);
  expect(addressFirst.views()[1].props.className).toBe("flex-1");
});
