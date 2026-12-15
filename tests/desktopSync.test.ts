import { expect, test } from "bun:test";
import { desktopRequest, loginCode } from "../src/domains/sync/lib/desktopTransport";
import { FXA_CLIENT_ID, FXA_ORIGIN, FXA_TOKEN_URL } from "../src/domains/sync/lib/fxa";

const success = `${FXA_ORIGIN}/oauth/success/${FXA_CLIENT_ID}`;

test("desktop OAuth accepts one code only for the expected client, origin and state", () => {
  expect(loginCode(`${success}?code=a%2Bb&state=nonce`, "nonce")).toBe("a+b");
  for (const url of [
    `${success}?code=old&state=wrong`, `${success}?state=nonce&code=a&code=b`,
    `${success}?state=nonce&code=a&state=nonce`, `${success}/more?code=a&state=nonce`,
    `${success.replace(".com", ".com.example")}?code=a&state=nonce`,
    `${success.replace("https:", "http:")}?code=a&state=nonce`,
    `${success.replace(FXA_CLIENT_ID, "wrong")}?code=a&state=nonce`,
    `${success}?code=a&state=nonce#extra`, "about:blank",
  ]) expect(loginCode(url, "nonce")).toBeNull();
});

test("Sync refuses off-site endpoints before fetch and never follows redirects with credentials", async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = (async (url, options) => {
      calls.push(String(url));
      expect(options?.redirect).toBe("error");
      expect(options?.credentials).toBe("omit");
      return new Response("{}", { headers: { "X-Weave-Next-Offset": "next" } });
    }) as typeof fetch;
    for (const url of ["http://sync.storage.mozilla.com/", "https://example.org/", "https://storage.mozilla.com.example.org/", "https://x@sync.storage.mozilla.com/", "https://sync.storage.mozilla.com:8443/"]) {
      await expect(desktopRequest({ method: "GET", url })).rejects.toThrow("Invalid Firefox Sync endpoint");
    }
    await desktopRequest({ method: "POST", url: FXA_TOKEN_URL, body: "test" });
    const url = "https://sync-1-us-east-1.storage.mozilla.com/1.5/123/storage/tabs";
    const response = await desktopRequest({ method: "GET", url });
    expect(response.headers["x-weave-next-offset"]).toBe("next");
    expect(calls).toEqual([FXA_TOKEN_URL, url]);
  } finally {
    globalThis.fetch = original;
  }
});
