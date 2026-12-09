import test from "node:test";
import assert from "node:assert/strict";
import { createIzaTvCatalogueStore } from "./catalogue-store.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const rows = [
  { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", slug: "film-one", title: "Film One", asset_kind: "film",
    synopsis: "A story", language_code: "en", age_rating: "PG", duration_seconds: 3600, published_at: "2026-12-08T12:00:00.000Z" },
  { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", slug: "film-two", title: "Film Two", asset_kind: "documentary",
    synopsis: null, language_code: "zu", age_rating: "PG-13", duration_seconds: 1800, published_at: "2026-12-07T12:00:00.000Z" },
  { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", slug: "film-three", title: "Film Three", asset_kind: "episode",
    synopsis: "Three", language_code: "en", age_rating: "16", duration_seconds: 2400, published_at: "2026-12-06T12:00:00.000Z" }
];

function setup(queryRows = rows) {
  const calls = [];
  const tenants = [];
  const store = {
    async withTenant(id, operation) {
      tenants.push(id);
      return operation({
        async query(sql, params) {
          calls.push({ sql, params });
          return { rows: queryRows };
        }
      });
    }
  };
  return { catalogue: createIzaTvCatalogueStore({ store, tenantId }), calls, tenants };
}

test("public catalogue lists only through configured tenant and current rights query", async () => {
  const { catalogue, calls, tenants } = setup();
  const result = await catalogue.listPublished({ territory: "ZA", deliveryMode: "vod", search: "film", limit: 2 });
  assert.equal(tenants[0], tenantId);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /publication_status = 'published'/);
  assert.match(calls[0].sql, /processing_state = 'processed-private'/);
  assert.match(calls[0].sql, /qc_status = 'passed'/);
  assert.match(calls[0].sql, /editorial_status = 'approved'/);
  assert.match(calls[0].sql, /rights_grants/);
  assert.match(calls[0].sql, /territories @> ARRAY\[\$2\]/);
  assert.match(calls[0].sql, /delivery_modes @> ARRAY\[\$3\]/);
  assert.deepEqual(calls[0].params, [tenantId, "ZA", "vod", "film", 3]);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].title, "Film One");
  assert.ok(result.nextCursor);
  assert.equal("masterPlaylistKey" in result.items[0], false);
});

test("catalogue cursor uses stable published_at/id keyset and configured tenant", async () => {
  const { catalogue, calls, tenants } = setup([rows[2]]);
  const first = await catalogue.listPublished({ territory: "ZA", deliveryMode: "vod", limit: 1 });
  const next = await catalogue.listPublished({ territory: "ZA", deliveryMode: "vod", cursor: first.nextCursor, limit: 1 });
  assert.equal(tenants.length, 2);
  assert.ok(calls[1].sql.includes("(ci.published_at, ci.id) < ($5::timestamptz, $6::uuid)"));
  assert.equal(calls[1].params[4], "2026-12-06T12:00:00.000Z");
  assert.equal(calls[1].params[5], rows[2].id);
  assert.equal(calls[1].params[6], 2);
  assert.equal(next.items[0].slug, "film-three");
});

test("catalogue detail returns null for unavailable, unapproved or rights-ineligible title", async () => {
  const { catalogue } = setup([]);
  assert.equal(await catalogue.getPublishedBySlug({ slug: "not-available", territory: "ZA", deliveryMode: "vod" }), null);
});

test("catalogue detail maps approved public metadata without exposing storage keys", async () => {
  const { catalogue } = setup([rows[0]]);
  const item = await catalogue.getPublishedBySlug({ slug: "film-one", territory: "ZA", deliveryMode: "vod" });
  assert.equal(item.title, "Film One");
  assert.equal(item.kind, "film");
  assert.equal(item.publishedAt, rows[0].published_at);
  assert.equal("masterPlaylistKey" in item, false);
});

test("catalogue rejects invalid tenant, territory, mode, search, limit, slug and cursor", async () => {
  const { catalogue } = setup();
  assert.throws(() => createIzaTvCatalogueStore({ store: {}, tenantId }), /TENANT_STORE_REQUIRED/);
  assert.throws(() => createIzaTvCatalogueStore({ store: { withTenant() {} }, tenantId: "not-a-uuid" }), /TENANT_STORE_REQUIRED/);
  await assert.rejects(catalogue.listPublished({ territory: "Z/A", deliveryMode: "vod" }), /TERRITORY_INVALID/);
  await assert.rejects(catalogue.listPublished({ territory: "ZA", deliveryMode: "bad mode" }), /DELIVERY_MODE_INVALID/);
  await assert.rejects(catalogue.listPublished({ territory: "ZA", deliveryMode: "vod", search: "x".repeat(101) }), /SEARCH_INVALID/);
  await assert.rejects(catalogue.listPublished({ territory: "ZA", deliveryMode: "vod", limit: 1000 }), /LIMIT_INVALID/);
  await assert.rejects(catalogue.listPublished({ territory: "ZA", deliveryMode: "vod", cursor: "not-base64-json" }), /CURSOR_INVALID/);
  await assert.rejects(catalogue.getPublishedBySlug({ slug: "../film", territory: "ZA", deliveryMode: "vod" }), /SLUG_INVALID/);
});
