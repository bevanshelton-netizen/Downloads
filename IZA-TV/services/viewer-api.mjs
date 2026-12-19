const JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff"
});

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders }
  });
}

function queryToken(url, name) {
  const value = url.searchParams.get(name);
  if (!value || value.length > 32 || !/^[A-Za-z][A-Za-z0-9_-]{1,31}$/.test(value)) {
    throw new Error("VIEWER_REQUEST_SCOPE_INVALID");
  }
  return value;
}

/**
 * Framework-neutral HTTP boundary for the IZA-TV web viewer.
 * Inject trusted authentication and tenant-bound data services from the host
 * application. Client-supplied tenant IDs are intentionally ignored.
 */
export function createIzaTvViewerApi({
  catalogueStore,
  playbackService,
  authenticateViewer
} = {}) {
  if (!catalogueStore || typeof catalogueStore.listPublished !== "function" ||
      !playbackService || typeof playbackService.authorize !== "function" ||
      typeof authenticateViewer !== "function") {
    throw new Error("IZA_TV_VIEWER_API_CONFIGURATION_REQUIRED");
  }

  return Object.freeze({
    async handle(request) {
      if (!request || typeof request.url !== "string") return json(400, { error: "BAD_REQUEST" });
      if (request.method !== "GET") {
        return json(405, { error: "METHOD_NOT_ALLOWED" }, { allow: "GET" });
      }

      let url;
      try { url = new URL(request.url); }
      catch { return json(400, { error: "BAD_REQUEST" }); }

      if (url.pathname === "/api/iza-tv/catalogue") {
        try {
          const territory = queryToken(url, "territory");
          const deliveryMode = queryToken(url, "deliveryMode");
          const search = url.searchParams.get("search") || "";
          const cursor = url.searchParams.get("cursor") || null;
          const rawLimit = url.searchParams.get("limit");
          const limit = rawLimit === null ? 24 : Number(rawLimit);
          const result = await catalogueStore.listPublished({
            territory, deliveryMode, search, cursor, limit
          });
          return json(200, result, {
            "cache-control": "private, max-age=30",
            vary: "accept-encoding"
          });
        } catch (error) {
          const message = String(error?.message || "");
          const clientError = /INVALID|REQUIRED/.test(message);
          return json(clientError ? 400 : 503, {
            error: clientError ? "INVALID_CATALOGUE_REQUEST" : "CATALOGUE_UNAVAILABLE"
          }, { "cache-control": "no-store" });
        }
      }

      const playbackMatch = url.pathname.match(/^\/api\/iza-tv\/playback\/([a-z0-9][a-z0-9-]{1,127})$/);
      if (playbackMatch) {
        let authContext;
        try { authContext = await authenticateViewer(request); }
        catch { return json(503, { error: "AUTHENTICATION_UNAVAILABLE" }, { "cache-control": "no-store" }); }
        if (!authContext || authContext.authenticated !== true) {
          return json(401, { error: "AUTHENTICATION_REQUIRED" }, {
            "cache-control": "no-store",
            "www-authenticate": "Bearer"
          });
        }

        try {
          const territory = queryToken(url, "territory");
          const deliveryMode = queryToken(url, "deliveryMode");
          const result = await playbackService.authorize({
            authContext,
            slug: playbackMatch[1],
            territory,
            deliveryMode
          });
          return json(200, {
            allowed: true,
            url: result.url,
            expiresAt: result.expiresAt,
            territory: result.territory,
            deliveryMode: result.deliveryMode
          }, { "cache-control": "no-store", pragma: "no-cache" });
        } catch (error) {
          const message = String(error?.message || "");
          if (/NOT_FOUND|NOT_PUBLISHED/.test(message)) {
            return json(404, { error: "TITLE_UNAVAILABLE" }, { "cache-control": "no-store" });
          }
          if (/RIGHTS_NOT_CLEARED/.test(message)) {
            return json(403, { error: "TITLE_NOT_LICENSED_FOR_REQUEST" }, { "cache-control": "no-store" });
          }
          if (/SCOPE|TENANT|INVALID|REQUIRED|NOT_READY|EVIDENCE/.test(message)) {
            return json(403, { error: "PLAYBACK_NOT_AUTHORIZED" }, { "cache-control": "no-store" });
          }
          return json(503, { error: "PLAYBACK_UNAVAILABLE" }, { "cache-control": "no-store" });
        }
      }

      return json(404, { error: "NOT_FOUND" });
    }
  });
}
