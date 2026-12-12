import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { parse } from "@babel/parser";

// Execute the actual main canvas props and modal predicate. Native TalkBack is
// a device boundary; this guards the RN contract that excludes background nodes.
const source = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const ast = parse(source, {
  sourceType: "module",
  plugins: ["typescript", "jsx"],
});
const declarations = new Map<string, string>();
let bodyAttributes: any[] = [];
function visit(node: any) {
  if (!node || typeof node !== "object") return;
  if (
    node.type === "VariableDeclarator" &&
    node.id?.type === "Identifier" &&
    node.init
  )
    declarations.set(
      node.id.name,
      source.slice(node.init.start, node.init.end)
    );
  if (
    node.type === "JSXOpeningElement" &&
    node.name?.name === "View" &&
    node.attributes.some(
      (attribute: any) =>
        attribute.name?.name === "className" &&
        attribute.value?.expression?.object?.name === "c" &&
        attribute.value?.expression?.property?.name === "body"
    )
  )
    bodyAttributes = node.attributes;
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") visit(value);
  }
}
visit(ast);
const modalStates = [
  "quickOpen",
  "palette",
  "bookmarkManager",
  "settings",
  "keys",
  "spaceSwitcher",
  "tabSwitcher",
  "historyOpen",
  "boostsOpen",
  "ctxMenuTabId",
  "sidebarMenu",
  "splitPickerTabId",
  "newFolderOpen",
];
function bodyProps(active?: string) {
  const values = Object.fromEntries(
    modalStates.map((key) => [key, key === active])
  );
  const overlayOpen = new Function(
    ...modalStates,
    `return (${declarations.get("overlayOpen")});`
  )(...modalStates.map((key) => values[key]));
  const accessibilityBlocking = new Function(
    "overlayOpen",
    "permissionRequest",
    `return (${declarations.get("accessibilityBlocking")});`
  )(overlayOpen, active === "permissionRequest" ? { id: "request" } : null);
  const valueFor = (name: string) => {
    const expression = bodyAttributes.find(
      (attribute) => attribute.name?.name === name
    )?.value?.expression;
    if (!expression) throw new Error(`Main canvas must provide ${name}`);
    return new Function(
      "accessibilityBlocking",
      `return (${source.slice(expression.start, expression.end)});`
    )(accessibilityBlocking);
  };
  return {
    hidden: valueFor("accessibilityElementsHidden"),
    importance: valueFor("importantForAccessibility"),
  };
}

test.each([...modalStates, "permissionRequest"])(
  "main %s excludes sidebar and page accessibility nodes while its sibling sheet remains visible",
  (active) => {
    expect(bodyProps(active)).toEqual({
      hidden: true,
      importance: "no-hide-descendants",
    });
  }
);

test("Back closes the tab switcher before the underlying find bar", () => {
  const closeTop = new Function(
    ...modalStates, "permissionRequest", "closeQuickOpen", "closeSpaces", "closeNewFolder",
    "findTab", "closeFind", "setTabSwitcher",
    `const modals = ${declarations.get("modals")}; return (${declarations.get("closeTopModal")})();`
  );
  let switcher = true;
  let find: string | null = "tab-a";
  const back = () => closeTop(
    ...modalStates.map((key) => key === "tabSwitcher" && switcher),
    null, undefined, undefined, undefined, find, () => { find = null; },
    (open: boolean) => { switcher = open; }
  );
  expect(back()).toBe(true);
  expect({ switcher, find }).toEqual({ switcher: false, find: "tab-a" });
  expect(back()).toBe(true);
  expect(find).toBeNull();
  expect(back()).toBe(false);
});

test("closing folder creation dismisses the IME before releasing its parent selection", () => {
  const events: unknown[] = [];
  const close = new Function(
    "Keyboard", "setNewFolderParent", `return (${declarations.get("closeNewFolder")});`
  )({ dismiss: () => events.push("dismiss") }, (value: unknown) => events.push(value));
  close();
  expect(events).toEqual(["dismiss", null]);
});

test("find stays nonmodal and closing a sheet restores background accessibility", () => {
  expect(bodyProps("findTab")).toEqual({ hidden: false, importance: "auto" });
  expect(bodyProps()).toEqual({ hidden: false, importance: "auto" });
});
