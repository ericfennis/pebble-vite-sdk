/** Web requests as the phone makes them: to any site, when the dev server can help. */
export const NativeWebSocket = globalThis.WebSocket;
export const nativeFetch = globalThis.fetch?.bind(globalThis);

let relay: string | undefined;

/** Where the dev server relays requests. A hosted page has none, and asks the sites itself. */
export function useRelay(url: string | undefined): void {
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

async function askDirectly({ url, method, headers, body, signal }: WebRequest): Promise<WebResponse> {
  let response: Response;
  try {
    response = await nativeFetch(url, { method, headers, body: (body as BodyInit | null | undefined) ?? null, signal: signal ?? null });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      "the site is down, or it does not let other pages read it (CORS). " +
        "This hosted preview is bound by that; the watch and the preview of the dev server are not",
    );
  }
  const { status, statusText } = response;
  return { url: response.url, status, statusText, headers: [...response.headers], body: response.arrayBuffer() };
}

/** Rejects when there is no answer; a status such as 404 is an answer. */
export async function webRequest({ url, method, headers, body, signal }: WebRequest): Promise<WebResponse> {
  if (!relay) return askDirectly({ url, method, headers, body, signal });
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
