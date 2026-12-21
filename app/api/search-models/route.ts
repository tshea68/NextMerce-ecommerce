import { createClient } from "@supabase/supabase-js";
import { partNumberKey } from "@/lib/apg-search";

export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") || "").trim().toUpperCase();
  const key = partNumberKey(query);
  if (!/^[A-Z0-9][A-Z0-9./ _-]{3,39}$/.test(query) || key.length < 4 || !/[0-9]/.test(query)) {
    return Response.json({ models: [] });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const credential = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !credential) return Response.json({ models: [] }, { status: 503 });

  const db = createClient(url, credential, { auth: { persistSession: false, autoRefreshToken: false } });
  // The literal first segment uses the catalog's model_number prefix index.
  // Compare the full normalized string before returning any result.
  const first = query.match(/^[A-Z0-9]+/)?.[0] || "";
  const prefix = first.slice(0, 8);
  if (prefix.length < 3) return Response.json({ models: [] });
  const signal = AbortSignal.timeout(2200);
  const lookup = () => db.from("models").select("model_number,brand,appliance_type");
  const [exact, suggestions] = await Promise.all([
    lookup().eq("model_number", query).limit(5).abortSignal(signal),
    lookup().like("model_number", prefix + "%").order("model_number").limit(80).abortSignal(signal),
  ]);
  if (exact.error && suggestions.error) return Response.json({ models: [] }, { status: 503 });

  const models = [...new Map([...(exact.data || []), ...(suggestions.data || [])]
    .filter(row => partNumberKey(row.model_number).startsWith(key))
    .map(row => [row.model_number, row] as const)).values()];
  return Response.json({ models: models.slice(0, 8) }, { headers: { "Cache-Control": "public, s-maxage=60" } });
}
