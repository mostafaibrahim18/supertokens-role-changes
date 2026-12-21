import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import type { HttpRequest } from "supertokens-node/types";

// Counts the calls the SDK makes to SuperTokens Core while one API request is handled.
type CoreCallLog = { count: number; calls: string[] };

const store = new AsyncLocalStorage<CoreCallLog>();

// Passed to SuperTokens.init as supertokens.networkInterceptor.
export function countCoreCall(request: HttpRequest): HttpRequest {
  const log = store.getStore();
  // /apiversion is fetched once per process to pick the API version; it isn't part of the check itself.
  if (log && !new URL(request.url).pathname.endsWith("/apiversion")) {
    log.count += 1;
    log.calls.push(`${request.method.toUpperCase()} ${new URL(request.url).pathname}`);
  }
  return request;
}

// Express middleware: opens a log for the request and reports it in response headers.
export function coreCallCounter(req: Request, res: Response, next: NextFunction) {
  const log: CoreCallLog = { count: 0, calls: [] };
  const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => Response;
  (res as unknown as { writeHead: (...args: unknown[]) => Response }).writeHead = (...args: unknown[]) => {
    res.setHeader("x-core-calls", String(log.count));
    res.setHeader("x-core-paths", log.calls.join(", ") || "none");
    return writeHead(...args);
  };
  store.run(log, () => next());
}
