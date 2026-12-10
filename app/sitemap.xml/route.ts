import { eligibleCatalogQuery, SITEMAP_PAGE_SIZE } from "@/lib/seo/catalogSitemap";
import { createClient } from "@supabase/supabase-js";

const baseUrl = "https://www.appliancepartgeeks.com";


export const revalidate = 86400;

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sitemapEntry(loc: string, lastmod?: string): string {
  return [
    "  <sitemap>",
    `    <loc>${xmlEscape(loc)}</loc>`,
    lastmod ? `    <lastmod>${xmlEscape(lastmod)}</lastmod>` : "",
    "  </sitemap>",
  ]
    .filter(Boolean)
    .join("\n");
}

function getSupabaseClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) return null;

  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });
}

export async function GET() {
  const entries: string[] = [
    sitemapEntry(`${baseUrl}/sitemaps/static`),
    sitemapEntry(`${baseUrl}/sitemaps/grid`),
  ];
  const supabase = getSupabaseClient();
  if (!supabase) return new Response("Catalog temporarily unavailable", { status: 503 });
  const results = await Promise.all((["parts", "offers"] as const).map(async kind => {
    const { count, error } = await eligibleCatalogQuery(supabase, kind, true);
    return { kind, count, error };
  }));
  if (results.some(({ count, error }) => error || count === null)) {
    return new Response("Catalog sitemap temporarily unavailable", { status: 503 });
  }
  for (const { kind, count } of results) {
    for (let page = 1; page <= Math.ceil((count ?? 0) / SITEMAP_PAGE_SIZE); page++) {
      entries.push(sitemapEntry(`${baseUrl}/sitemaps/${kind}/${page}`));
    }
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</sitemapindex>
`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600",
    },
  });
}
