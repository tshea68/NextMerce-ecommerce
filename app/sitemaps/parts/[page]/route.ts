import { canonicalCatalogPath, eligibleCatalogQuery, parseSitemapPage, SITEMAP_PAGE_SIZE } from "@/lib/seo/catalogSitemap";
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

function urlEntry(url: string, lastmod?: string): string {
  return `  <url>
    <loc>${xmlEscape(url)}</loc>
${lastmod ? `    <lastmod>${xmlEscape(lastmod)}</lastmod>\n` : ""}
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`;
}

async function resolveParams(
  params: Promise<{ page: string }> | { page: string }
): Promise<{ page: string }> {
  return await Promise.resolve(params);
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ page: string }> | { page: string } }
) {
  const { page: pageRaw } = await resolveParams(context.params);
  const page = Number.parseInt(pageRaw, 10);

  if (!Number.isFinite(page) || page < 1) {
    return new Response("Invalid sitemap page", { status: 404 });
  }

  const supabase = getSupabaseClient();

  if (!supabase) {
    return new Response("Supabase env vars missing", { status: 500 });
  }

  const from = (page - 1) * SITEMAP_PAGE_SIZE;
  const to = from + SITEMAP_PAGE_SIZE - 1;

  const { data, error } = await eligibleCatalogQuery(supabase, "parts")
    .order("mpn_normalized", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to);
  if (error) return new Response("Catalog sitemap temporarily unavailable", { status: 503 });
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const row of (data || []) as Record<string, unknown>[]) {
    const path = canonicalCatalogPath("parts", row);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    urls.push(urlEntry(baseUrl + path, typeof row.reliable_snapshot_at === "string" ? row.reliable_snapshot_at : undefined));
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600",
    },
  });
}
