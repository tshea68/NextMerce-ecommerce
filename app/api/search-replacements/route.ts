import { createClient } from "@supabase/supabase-js";
import { includesPartNumber, partNumberKey, plausibleIdentifier } from "@/lib/apg-search";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const searched = (params.get("q") || "").trim();
  const key = partNumberKey(searched);
  const raw = params.get("candidates") || "";
  const candidates = [...new Set(raw.split(","))].filter(value => value !== key);
  if (!plausibleIdentifier(searched) || !candidates.length || candidates.length > 5 ||
      candidates.some(value => !/^[a-z0-9]{1,40}$/.test(value))) {
    return Response.json({ replacements: [] }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const credential = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !credential) return Response.json({ replacements: [] }, { status: 503 });

  const db = createClient(url, credential, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.from("parts").select("mpn_normalized,replaces_previous_parts,title,title_display,image_url")
    .in("mpn_normalized", candidates).abortSignal(AbortSignal.timeout(2200));
  if (error) return Response.json({ replacements: [] }, { status: 503 });

  const details: Record<string, { title: string | null; image_url: string | null }> = {};
  for (const row of data || []) {
    if (!candidates.includes(row.mpn_normalized) || !includesPartNumber(row.replaces_previous_parts, searched)) continue;
    const previous = details[row.mpn_normalized];
    details[row.mpn_normalized] = {
      title: previous?.title || row.title_display || row.title || null,
      image_url: previous?.image_url || row.image_url || null,
    };
  }
  return Response.json({ replacements: Object.keys(details), details });
}
