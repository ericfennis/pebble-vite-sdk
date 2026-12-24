/** Web requests as the phone makes them: to any site, through the dev server. */
export const NativeWebSocket = globalThis.WebSocket;
const nativeFetch = globalThis.fetch?.bind(globalThis);

let relay = "";

/** Where the dev server relays requests. */
export function useRelay(url: string): void {
  relay = url;
}

export interface WebRequest {
  url: string;
  method: string;
  headers: [string, string][];
  body?: string | ArrayBuffer | ArrayBufferView | null;
  signal?: AbortSignal;
}

export interface WebResponse {
  /** After redirects. */
  url: string;
  status: number;
  statusText: string;
  headers: [string, string][];
  body: Promise<ArrayBuffer>;
}

/** Rejects when there is no answer; a status such as 404 is an answer. */
export async function webRequest({ url, method, headers, body, signal }: WebRequest): Promise<WebResponse> {
  const response = await nativeFetch(relay, {
    method: "POST",
    headers: { "x-alloy-request": encodeURIComponent(JSON.stringify({ url, method, headers })) },
    body: (body as BodyInit | null | undefined) ?? null,
    signal: signal ?? null,
  });
  const answer = response.headers.get("x-alloy-response");
  if (!answer) throw new Error(await response.text());
  return { ...(JSON.parse(decodeURIComponent(answer)) as Omit<WebResponse, "body">), body: response.arrayBuffer() };
}
