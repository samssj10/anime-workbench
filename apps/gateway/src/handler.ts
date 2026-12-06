function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/**
 * Routes a request. Kept free of Cloudflare-specific APIs so it can be unit tested
 * with the standard Request/Response types. Phase 7 adds an `env` parameter for bindings.
 */
export function handleRequest(request: Request): Response {
  const { pathname } = new URL(request.url);

  if (pathname === "/health") {
    if (request.method !== "GET") {
      return json({ error: "method_not_allowed" }, 405);
    }
    return json({ status: "ok" });
  }

  return json({ error: "not_found" }, 404);
}
