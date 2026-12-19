import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvViewerApi } from "./viewer-api.mjs";

const authContext = {
  authenticated: true,
  brandId: "iza-tv",
  tenantId: "11111111-1111-4111-8111-111111111111"
};

function fixture({ authenticated = true, playbackError = null } = {}) {
  const calls = { catalogue: 0, playback: 0, auth: 0 };
  const api = createIzaTvViewerApi({
    catalogueStore: {
      async listPublished(input) {
        calls.catalogue += 1;
        assert.deepEqual(input, {
          territory: "ZA", deliveryMode: "ott", search: "music", cursor: null, limit: 24
        });
        return { items: [{ slug: "test-title", title: "Test title" }], nextCursor: null };
      }
    },
    playbackService: {
      async authorize(input) {
        calls.playback += 1;
        assert.equal(input.authContext, authContext);
        assert.equal(input.slug, "test-title");
        assert.equal(input.territory, "ZA");
        assert.equal(input.deliveryMode, "ott");
        if (playbackError) throw new Error(playbackError);
        return {
          allowed: true,
          url: "https://media.example.test/signed/master.m3u8?token=opaque",
          expiresAt: "2026-12-10T04:05:00.000Z",
          territory: "ZA",
          deliveryMode: "ott"
        };
      }
    },
    async authenticateViewer() {
      calls.auth += 1;
      return authenticated ? authContext : null;
    }
  });
  return { api, calls };
}

test("serves only the rights-filtered catalogue contract", async () => {
  const { api, calls } = fixture();
  const response = await api.handle(new Request("https://iza-tv.example/api/iza-tv/catalogue?territory=ZA&deliveryMode=ott&search=music"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, max-age=30");
  assert.deepEqual(await response.json(), {
    items: [{ slug: "test-title", title: "Test title" }], nextCursor: null
  });
  assert.deepEqual(calls, { catalogue: 1, playback: 0, auth: 0 });
});

test("requires authenticated viewer before issuing playback URLs", async () => {
  const { api, calls } = fixture({ authenticated: false });
  const response = await api.handle(new Request("https://iza-tv.example/api/iza-tv/playback/test-title?territory=ZA&deliveryMode=ott"));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(calls, { catalogue: 0, playback: 0, auth: 1 });
});

test("returns only the short-lived playback result and never caches it", async () => {
  const { api, calls } = fixture();
  const response = await api.handle(new Request("https://iza-tv.example/api/iza-tv/playback/test-title?territory=ZA&deliveryMode=ott"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    allowed: true,
    url: "https://media.example.test/signed/master.m3u8?token=opaque",
    expiresAt: "2026-12-10T04:05:00.000Z",
    territory: "ZA",
    deliveryMode: "ott"
  });
  assert.deepEqual(calls, { catalogue: 0, playback: 1, auth: 1 });
});

test("maps rights and internal playback failures to safe public errors", async () => {
  const { api } = fixture({ playbackError: "PLAYBACK_RIGHTS_NOT_CLEARED" });
  const response = await api.handle(new Request("https://iza-tv.example/api/iza-tv/playback/test-title?territory=ZA&deliveryMode=ott"));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "TITLE_NOT_LICENSED_FOR_REQUEST" });
});

test("rejects unsupported methods, malformed scope and unknown routes", async () => {
  const { api } = fixture();
  const method = await api.handle(new Request("https://iza-tv.example/api/iza-tv/catalogue", { method: "POST" }));
  assert.equal(method.status, 405);
  const scope = await api.handle(new Request("https://iza-tv.example/api/iza-tv/catalogue?territory=ZA%3BDROP&deliveryMode=ott"));
  assert.equal(scope.status, 400);
  const missing = await api.handle(new Request("https://iza-tv.example/api/iza-tv/other"));
  assert.equal(missing.status, 404);
});
