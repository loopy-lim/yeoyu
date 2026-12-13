import { host } from "nsh";

export interface HostEventSubscription {
  remove(): void;
}

export interface YeoyuHostParams {
  root?: "main" | "window";
  windowId?: string;
  initialTabId?: string | null;
  isLittleArc?: boolean;
}

export function getHostParams(): YeoyuHostParams {
  const raw = host.params;
  if (!raw || typeof raw !== "object") return { root: "main" };
  return raw as YeoyuHostParams;
}

function isUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  return code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM";
}

export async function hostCall<T>(
  name: string,
  args?: Record<string, unknown>,
  fallback?: () => T | Promise<T>,
  timeout?: number
): Promise<T> {
  try {
    return (await host.call(name, args ?? {}, timeout ? { timeout } : undefined)) as T;
  } catch (error) {
    if (fallback && isUnavailableError(error)) {
      return await fallback();
    }
    throw error;
  }
}

export function hostPost(name: string, args?: Record<string, unknown>): boolean {
  try {
    host.post(name, args ?? {});
    return true;
  } catch (error) {
    if (!isUnavailableError(error)) {
      throw error;
    }
    return false;
  }
}

export function onHostEvent<T = unknown>(
  name: string,
  listener: (data: T) => void
): HostEventSubscription {
  const stop = host.on(name, (data: unknown) => {
    listener(data as T);
  });
  return {
    remove() {
      stop();
    },
  };
}
