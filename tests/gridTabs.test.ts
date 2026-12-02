import { expect, test } from "bun:test";
import type { Tab } from "@generated/types";
import { detachGridPane, gridLayoutFor } from "../src/domains/workspaces/lib/gridTabs";

test("detach keeps the other panes in order, including the transition to two panes", () => {
  expect(detachGridPane(["a", "b", "c", "d"], "a")).toMatchObject({ first: "b", second: "c", gridTail: ["d"] });
  expect(detachGridPane(["b", "c", "d"], "d")).toMatchObject({ first: "b", second: "c", gridTail: [] });
  expect(detachGridPane(["b", "c", "d"], "x")).toBeNull();
});

function tab(id: string, overrides: Partial<Tab> = {}): Tab {
  return { id, workspaceId: "home", url: "https://example.test", title: id, ...overrides };
}

test("grid keeps the focused page and at most three eligible live companions", () => {
  const tabs = [tab("blank", { url: "about:blank" }), tab("other", { workspaceId: "away" }),
    tab("private", { private: true }), tab("panel", { panel: true }), tab("window"), tab("paused", { suspended: true }),
    tab("a"), tab("b"), tab("c"), tab("d"), tab("e")];
  expect(gridLayoutFor(tabs, "home", "d", ["window"])).toEqual({ first: "d", second: "a", gridTail: ["b", "c"], orientation: "horizontal", ratio: 0.5 });
  expect(gridLayoutFor(tabs, "home", "private", [])).toBeNull();
  expect(gridLayoutFor(tabs, "home", "window", ["window"])).toBeNull();
});
