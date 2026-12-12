import { expect, test } from "bun:test";
import type { Tab } from "@/shared/core/types";
import { detachGridPane, gridLayoutFor } from "../src/domains/workspaces/lib/gridTabs";

test("detach keeps the other panes in order, including the transition to two panes", () => {
  const four = { first: "a", second: "b", gridTail: ["c", "d"], orientation: "vertical" as const, ratio: 0.65, crossRatio: 0.3 };
  const three = { ...four, first: "b", second: "c", gridTail: ["d"] };
  expect(detachGridPane(four, "a")).toEqual(three);
  expect(detachGridPane(three, "d")).toEqual({ ...three, gridTail: [] });
  expect(detachGridPane(three, "x")).toBeNull();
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
