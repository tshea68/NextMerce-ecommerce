// Keep the sitemap index and its child routes on exactly the same selection.
export const SITEMAP_PAGE_SIZE = 1000;
// Reliable's first completed import with corrected matching and orderability evidence.
export const VERIFIED_RELIABLE_SNAPSHOT = "2026-12-09T00:00:00Z";

export type CatalogKind = "parts" | "offers";

export function eligibleCatalogQuery(client: any, kind: CatalogKind, count = false) {
  const fields = kind === "parts" ? "mpn,mpn_normalized,reliable_snapshot_at" : "mpn,mpn_norm,created_at";
  const normalized = kind === "parts" ? "mpn_normalized" : "mpn_norm";
  let query = client.from(kind)
    .select(fields, count ? { count: "exact", head: true } : {})
    .not(normalized, "is", null).neq(normalized, "")
    .not("mpn", "is", null).neq("mpn", "").gt("price", 0);
  if (kind === "parts") {
    query = query.gte("reliable_snapshot_at", VERIFIED_RELIABLE_SNAPSHOT)
      .in("availability_rank", [1, 2])
      .or("and(availability_rank.eq.1,stock_status_canon.eq.in stock),and(availability_rank.eq.2,stock_status_canon.in.(backorder,special order))");
  } else {
    query = query.gt("inventory_total", 0);
  }
  return query;
}

export function canonicalCatalogPath(kind: CatalogKind, row: Record<string, unknown>): string | null {
  const mpn = String(row.mpn ?? "").trim();
  if (!mpn) return null;
  if (kind === "parts") return "/parts/" + encodeURIComponent(mpn);
  const normalized = String(row.mpn_norm ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return normalized ? "/offers/" + encodeURIComponent(normalized) : null;
}

export function parseSitemapPage(value: string): number | null {
  if (!/^[1-9][0-9]*$/.test(value)) return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page <= 10000 ? page : null;
}
