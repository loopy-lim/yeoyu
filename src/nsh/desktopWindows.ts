import { computed, signal } from "nsh";
import { Window } from "nsh/desktop";

export const readerCommands = new Map<string, (command: string) => void>();
const owners = signal<Record<string, string>>({});
export const desktopWindowTabs = computed(() => Object.values(owners()));

export function claimDesktopTab(windowId: string, tabId: string) {
  if (owners()[windowId] === tabId) return;
  if (desktopWindowTabs().includes(tabId)) throw new Error("Tab already open in another window");
  owners.set({ ...owners(), [windowId]: tabId });
}

export function releaseDesktopTab(windowId: string) {
  const next = { ...owners() };
  delete next[windowId];
  owners.set(next);
}

export function focusDesktopTab(tabId: string) {
  const id = Object.keys(owners()).find(key => owners()[key] === tabId);
  if (!id) return false;
  Window.get(id)?.focus();
  return true;
}
