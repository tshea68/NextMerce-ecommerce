import assert from "node:assert/strict";
import test from "node:test";
import { canonicalCatalogPath, eligibleCatalogQuery, parseSitemapPage, SITEMAP_PAGE_SIZE, VERIFIED_RELIABLE_SNAPSHOT } from "../lib/seo/catalogSitemap";

function mockClient() {
  const calls: unknown[][] = [];
  const query: any = new Proxy({}, { get: (_, name) => (...args: unknown[]) => {
    calls.push([name, ...args]); return query;
  }});
  return { query, calls };
}
test("catalog pages preserve raw OEM canonical path and normalize refurbished path", () => {
  assert.equal(canonicalCatalogPath("parts", { mpn: "WP-123" }), "/parts/WP-123");
  assert.equal(canonicalCatalogPath("offers", { mpn: "WP-123", mpn_norm: "wp123" }), "/offers/wp123");
  assert.equal(canonicalCatalogPath("offers", { mpn: "WP-123", mpn_norm: "" }), null);
  assert.equal(canonicalCatalogPath("parts", { mpn: " " }), null);
});
test("index and pages use the same verified new-part filter", () => {
  const a = mockClient(), b = mockClient();
  eligibleCatalogQuery(a.query, "parts", true);
  eligibleCatalogQuery(b.query, "parts");
  assert.deepEqual(a.calls.slice(2), b.calls.slice(2));
  assert.ok(b.calls.some(c => c[0] === "gte" && c[1] === "reliable_snapshot_at" && c[2] === VERIFIED_RELIABLE_SNAPSHOT));
  assert.ok(b.calls.some(c => c[0] === "or" && String(c[1]).includes("backorder,special order")));
  assert.deepEqual(a.calls[1], ["select", "mpn,mpn_normalized,reliable_snapshot_at", { count: "exact", head: true }]);
});
test("refurbished listings require actual stock not supplier freshness", () => {
  const {query,calls} = mockClient();
  eligibleCatalogQuery(query,"offers");
  assert.ok(calls.some(c => c[0] === "gt" && c[1] === "inventory_total" && c[2] === 0));
  assert.ok(!calls.some(c => c[0] === "gte"));
});
test("pages are bounded and fit the default PostgREST maximum", () => {
  assert.equal(SITEMAP_PAGE_SIZE,1000);
  for (const invalid of ["0","-1","1x","01","Infinity","10001"]) assert.equal(parseSitemapPage(invalid),null);
  assert.equal(parseSitemapPage("67"),67);
});
