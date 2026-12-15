import { createClient } from "@supabase/supabase-js";
import { canonicalCatalogPath, eligibleCatalogQuery, SITEMAP_PAGE_SIZE } from "@/lib/seo/catalogSitemap";

const SITE_URL = "https://www.appliancepartgeeks.com";
const MIN_UNITS = 5;

function xmlEscape(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

export async function GET() {
  const databaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!databaseUrl || !key) return unavailable();

  const db = createClient(databaseUrl, key, { auth: { persistSession: false } });
  const paths = new Set<string>();
  for (let start = 0; start < 50_000; start += SITEMAP_PAGE_SIZE) {
    const { data, error } = await eligibleCatalogQuery(db, "offers")
      .gte("inventory_total", MIN_UNITS)
      .order("id", { ascending: true })
      .range(start, start + SITEMAP_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) return unavailable();
    for (const row of data) {
      const path = canonicalCatalogPath("offers", row);
      if (path) paths.add(path);
    }
    if (data.length < SITEMAP_PAGE_SIZE) {
      if (!paths.size) return unavailable();
      const entries = Array.from(paths, (path) => `  <url><loc>${xmlEscape(SITE_URL + path)}</loc></url>`).join("\n");
      return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`, {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=3600",
        },
      });
    }
  }
  return unavailable();
}

function unavailable() {
  return new Response("Priority sitemap temporarily unavailable", {
    status: 503, headers: { "Cache-Control": "no-store" },
  });
}
