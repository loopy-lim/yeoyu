import { FXA_CLIENT_ID, FXA_ORIGIN, FXA_PROFILE_URL, FXA_TOKEN_URL, type HttpTransport } from "./fxa";
import { TOKENSERVER_URL } from "./sync15";

export function loginCode(raw: string, expectedState: string) {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.origin !== FXA_ORIGIN || url.username || url.password || url.hash ||
      url.pathname !== `/oauth/success/${FXA_CLIENT_ID}` || !expectedState ||
      url.searchParams.getAll("state").length !== 1 || url.searchParams.get("state") !== expectedState) return null;
  const codes = url.searchParams.getAll("code");
  return codes.length === 1 && codes[0] ? codes[0] : null;
}

export const desktopRequest: HttpTransport["request"] = async (input) => {
  const url = new URL(input.url);
  const storage = /\.(?:storage\.mozilla\.com|sync\.services\.mozilla\.com|sync\.mozilla\.com)$/.test(url.hostname);
  const endpoint = url.origin + url.pathname;
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      !["GET", "POST"].includes(input.method) ||
      !(storage || [FXA_PROFILE_URL, FXA_TOKEN_URL, TOKENSERVER_URL].includes(endpoint))) {
    throw new Error("Invalid Firefox Sync endpoint");
  }
  const response = await fetch(input.url, {
    method: input.method, headers: input.headers, body: input.body,
    redirect: "error", credentials: "omit", signal: AbortSignal.timeout(30000),
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
  return { status: response.status, headers, body: await response.text() };
};
