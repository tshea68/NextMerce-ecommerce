import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import {
  canonicalCatalogPath, eligibleCatalogQuery, parseSitemapPage, SITEMAP_PAGE_SIZE,
  type CatalogKind,
} from "@/lib/seo/catalogSitemap";
import snapshot from "@/lib/seo/sitemapRecoverySnapshot.json";

const base = "https://www.appliancepartgeeks.com";
const dataTtl = 86400;
const liveTimeoutMs = 6000;
const ns = "http://www.sitemaps.org/schemas/sitemap/0.9";
const partsSeed: Record<string, string[]> = snapshot.parts;

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase configuration");
  return createClient(url, key, { auth: { persistSession: false } });
}

const countCatalog = unstable_cache(async (kind: CatalogKind) => {
  const { count, error } = await eligibleCatalogQuery(client(), kind, true)
    .abortSignal(AbortSignal.timeout(liveTimeoutMs));
  // Throw rather than replacing the last successful cached result with a failure.
  if (error || count === null) throw new Error(error?.code || "missing catalog count");
  return Math.ceil(count / SITEMAP_PAGE_SIZE);
}, ["apg-sitemap-page-count-v1"], { revalidate: dataTtl });

const readCatalogPage = unstable_cache(async (kind: CatalogKind, page: number) => {
  const from = (page - 1) * SITEMAP_PAGE_SIZE;
  const { data, error } = await eligibleCatalogQuery(client(), kind)
    .order(kind === "parts" ? "mpn_normalized" : "mpn_norm", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + SITEMAP_PAGE_SIZE - 1)
    .abortSignal(AbortSignal.timeout(liveTimeoutMs));
  if (error || !Array.isArray(data)) throw new Error(error?.code || "missing catalog rows");
  return Array.from(new Set((data as Record<string, unknown>[]).flatMap(row => {
    const path = canonicalCatalogPath(kind, row);
    return path ? [path] : [];
  })));
}, ["apg-sitemap-catalog-page-v1"], { revalidate: dataTtl });

function seedPage(kind: CatalogKind, page: number): string[] {
  if (kind === "parts") return partsSeed[String(page)] ?? [];
  const start = (page - 1) * SITEMAP_PAGE_SIZE;
  return snapshot.offers.slice(start, start + SITEMAP_PAGE_SIZE).map(mpn => "/offers/" + mpn);
}

function escapeXml(v: string) {
  return v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function xml(root: "sitemapindex" | "urlset", paths: string[], source: "catalog" | "snapshot") {
  const tag = root === "sitemapindex" ? "sitemap" : "url";
  const urls = paths.map(path => `  <${tag}><loc>${escapeXml(base + path)}</loc></${tag}>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="${ns}">\n${urls}\n</${root}>\n`, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": source === "catalog"
        ? "public, s-maxage=86400, stale-while-revalidate=3600"
        : "public, s-maxage=120, stale-while-revalidate=120",
      "X-APG-Sitemap-Source": source,
      ...(source === "snapshot" ? { "X-APG-Sitemap-Snapshot-Date": snapshot.asOf } : {}),
    },
  });
}

export async function sitemapIndex() {
  const kinds = ["parts", "offers"] as const;
  const counts = await Promise.allSettled(kinds.map(kind => countCatalog(kind)));
  // A failed count for one partition must not hide unaffected sitemaps.
  const paths = ["/sitemaps/static", "/sitemaps/grid"];
  let usedSnapshot = false;
  for (const [i, result] of counts.entries()) {
    const kind = kinds[i];
    if (result.status === "fulfilled") {
      for (let page = 1; page <= result.value; page++) paths.push(`/sitemaps/${kind}/${page}`);
    } else {
      usedSnapshot = true;
      console.warn("[sitemap] count unavailable; using recovery snapshot", kind);
      const pages = kind === "parts" ? Object.keys(partsSeed).map(Number).sort((a, b) => a - b)
        : Array.from({ length: Math.ceil(snapshot.offers.length / SITEMAP_PAGE_SIZE) }, (_, j) => j + 1);
      for (const page of pages) paths.push(`/sitemaps/${kind}/${page}`);
    }
  }
  return xml("sitemapindex", paths, usedSnapshot ? "snapshot" : "catalog");
}

export async function catalogSitemap(kind: CatalogKind, pageRaw: string) {
  const page = parseSitemapPage(pageRaw);
  if (page === null) return new Response("Invalid sitemap page", { status: 404 });
  try {
    const paths = await readCatalogPage(kind, page);
    if (paths.length === 0) return new Response("No URLs on this sitemap page", { status: 404 });
    return xml("urlset", paths, "catalog");
  } catch {
    console.warn("[sitemap] catalog page unavailable; checking recovery snapshot", kind, page);
    const paths = seedPage(kind, page);
    if (paths.length > 0) return xml("urlset", paths, "snapshot");
    return new Response("Catalog sitemap temporarily unavailable", {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "120" },
    });
  }
}
