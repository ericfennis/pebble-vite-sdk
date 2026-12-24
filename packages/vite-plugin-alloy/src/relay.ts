import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/*
 * The phone reaches any site, but a page in the browser may not. So the
 * preview sends the app's requests to the dev server, which makes them.
 *
 * The preview POSTs the body, with { url, method, headers } as encoded JSON in
 * the header x-alloy-request. The answer has the site's body, with { url,
 * status, statusText, headers } in x-alloy-response. Without that header, the
 * body says why there is no answer.
 */

interface Request {
  url: string;
  method: string;
  headers: [string, string][];
}

// Node sets these itself.
const OWN_HEADERS = new Set(["connection", "content-length", "expect", "host", "keep-alive", "transfer-encoding", "upgrade"]);

/** Other sites that are open in the browser must not use the relay. */
function isOwnPage({ headers }: IncomingMessage): boolean {
  const site = headers["sec-fetch-site"];
  if (site) return site === "same-origin";
  // Browsers leave that out without https, except on localhost.
  const { origin, host } = headers;
  return !!origin && URL.canParse(origin) && new URL(origin).host === host;
}

function readRequest(req: IncomingMessage): Request | undefined {
  const { method, headers } = req;
  if (method !== "POST" || !isOwnPage(req)) return;
  const described = headers["x-alloy-request"];
  if (typeof described !== "string") return;
  try {
    return JSON.parse(decodeURIComponent(described)) as Request;
  } catch {
    return;
  }
}

function explain(error: unknown): string {
  const { message, cause } = error as Error;
  // Node hides the useful part of a failed fetch in its cause.
  const reason = cause as (Error & { code?: string }) | undefined;
  return reason?.message || reason?.code || message;
}

export async function relay(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const refuse = (status: number, reason: string): void => {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/plain");
    res.end(reason);
  };
  const request = readRequest(req);
  if (!request) return refuse(403, "Only the preview page can use this.");
  if (!/^https?:\/\//i.test(request.url)) return refuse(400, "only http or https");

  const abort = new AbortController();
  res.on("close", () => abort.abort());
  try {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    const body = parts.length && !["GET", "HEAD"].includes(request.method) ? new Uint8Array(Buffer.concat(parts)) : undefined;
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers.filter(([name]) => !OWN_HEADERS.has(name.toLowerCase())),
      body,
      signal: abort.signal,
    });
    const { url, status, statusText } = response;
    let headers = [...response.headers];
    // Node has unpacked the body already.
    if (response.headers.has("content-encoding")) {
      headers = headers.filter(([name]) => name !== "content-encoding" && name !== "content-length");
    }
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("x-alloy-response", encodeURIComponent(JSON.stringify({ url, status, statusText, headers })));
    if (!response.body) return void res.end();
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), res);
  } catch (error) {
    if (res.headersSent) res.destroy();
    else refuse(502, explain(error));
  }
}
