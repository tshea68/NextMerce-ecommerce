import { includesPartNumber, partNumberKey, plausibleIdentifier } from "@/lib/apg-search";
import { canonicalCatalogPath } from "@/lib/seo/catalogSitemap";
import { shoppingOfferImage } from "@/lib/shopping-offer-image";
import { oemAvailability } from "@/lib/oem-availability";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import ProductPageClient, { type ProductVM } from "./ProductPage.client";
import { resolveKeyPartFields } from "@/lib/product-detail-fields";
import JsonLd from "@/components/seo/JsonLd";
import { buildBreadcrumbSchema, buildProductSchema } from "@/lib/seo/schema";

type Kind = "parts" | "offers";

type BrandMeta = {
  image_url: string | null;
  label: string | null;
};

type CompatibleBrandMapRow = {
  mapped_brand_norm: string | null;
  mapped_display: string | null;
  is_valid: boolean | null;
};

function normAlnum(s: string) {
  return String(s ?? "").trim().replace(/[^A-Za-z0-9._-]+/g, "");
}

function normMpn(s: string) {
  return normAlnum(s).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cleanStr(v: any) {
  return String(v ?? "").trim();
}

function brandNorm(v: any) {
  return cleanStr(v).toLowerCase();
}

function normalizeArray(v: any): string[] {
  if (v == null) return [];

  if (Array.isArray(v)) {
    return Array.from(new Set(v.map((x) => cleanStr(x)).filter(Boolean)));
  }

  const s = cleanStr(v);
  if (!s) return [];

  if (s.startsWith("[") && s.endsWith("]")) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.map((x) => cleanStr(x)).filter(Boolean)));
      }
    } catch {}
  }

  return Array.from(
    new Set(
      s
        .split(/[,|\n]+/)
        .map((x) => x.trim())
        .filter(Boolean)
    )
  );
}

function toTitleCase(s: string) {
  return s
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

function getSupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) return null;

  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function fetchPrimary(kind: Kind, slugRaw: string, offer?: string) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const slug = normAlnum(slugRaw);
  const mpn_norm = normMpn(slug);

  if (!slug || !mpn_norm) return null;

  if (kind === "parts") {
    const cols =
      "id,mpn,title,title_display,feed_title,price,image_url,brand,part_type,specific_part_type,canonical_part_type,appliance_type,stock_status_canon,availability_rank,replaced_by,replaces_previous_parts,compatible_models,compatible_brands";

    const { data } = await supabase
      .from("parts")
      .select(cols)
      .eq("mpn_normalized", mpn_norm)
      .maybeSingle();

    if (!data) return null;

    return {
      source: "parts" as const,
      mpn_norm,
      row: data,
    };
  }

  const cols =
    "id,listing_id,mpn,title,price,image_url,brand,part_type,appliance_type,inventory_total,compatible_models,compatible_brands";

  if (offer) {
    if (!/^\d{1,40}$/.test(offer)) return null;
    const { data, error } = await supabase.from("offers").select(cols)
      .eq("mpn_norm", mpn_norm).eq("listing_id", offer).maybeSingle();
    if (error || !data) return null;
    return { source: "offers" as const, mpn_norm, row: data };
  }

  const { data } = await supabase
    .from("offers")
    .select(cols)
    .eq("mpn_norm", mpn_norm)
    .order("inventory_total", { ascending: false, nullsFirst: false })
    .order("price", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (!data) return null;

  return {
    source: "offers" as const,
    mpn_norm,
    row: data,
  };
}

async function fetchAlternates(mpn_norm: string) {
  const supabase = getSupabase();
  if (!supabase) return { newPart: null as any, refurbOffers: [] as any[] };

  const partCols =
    "id,mpn,title,title_display,feed_title,price,image_url,brand,part_type,specific_part_type,canonical_part_type,appliance_type,stock_status_canon,availability_rank,replaced_by,replaces_previous_parts,compatible_models,compatible_brands";
  const offerCols =
    "id,listing_id,mpn,title,price,image_url,brand,part_type,appliance_type,inventory_total,compatible_models,compatible_brands";

  const [newPartRes, offersRes] = await Promise.all([
    supabase
      .from("parts")
      .select(partCols)
      .eq("mpn_normalized", mpn_norm)
      .maybeSingle(),
    supabase
      .from("offers")
      .select(offerCols)
      .eq("mpn_norm", mpn_norm)
      .gt("price", 0)
      .order("inventory_total", { ascending: false, nullsFirst: false })
      .order("price", { ascending: false, nullsFirst: false })
      .limit(8),
  ]);

  return {
    newPart: newPartRes?.data ?? null,
    refurbOffers: Array.isArray(offersRes?.data) ? offersRes.data : [],
  };
}

async function fetchBrandMetaMap(brands: string[]) {
  const supabase = getSupabase();
  if (!supabase) return new Map<string, BrandMeta>();

  const norms = Array.from(new Set(brands.map((b) => brandNorm(b)).filter(Boolean)));
  if (!norms.length) return new Map<string, BrandMeta>();

  const { data } = await supabase
    .from("brand_logos")
    .select("brand_norm,brand,brand_long,image_url")
    .in("brand_norm", norms);

  const map = new Map<string, BrandMeta>();
  for (const row of data || []) {
    const k = cleanStr((row as any)?.brand_norm).toLowerCase();
    if (!k) continue;

    const image_url = cleanStr((row as any)?.image_url) || null;
    const label =
      cleanStr((row as any)?.brand_long) ||
      cleanStr((row as any)?.brand) ||
      (k ? toTitleCase(k) : null);

    map.set(k, { image_url, label: label || null });
  }

  return map;
}

async function fetchCompatibleBrandMap(rawValues: string[]) {
  const supabase = getSupabase();
  if (!supabase) return new Map<string, CompatibleBrandMapRow>();

  const raws = Array.from(new Set(rawValues.map((v) => cleanStr(v)).filter(Boolean)));
  if (!raws.length) return new Map<string, CompatibleBrandMapRow>();

  const { data } = await supabase
    .from("compatible_brand_map")
    .select("raw_value,mapped_brand_norm,mapped_display,is_valid")
    .in("raw_value", raws);

  const map = new Map<string, CompatibleBrandMapRow>();
  for (const row of data || []) {
    const raw = cleanStr((row as any)?.raw_value);
    if (!raw) continue;
    map.set(raw, {
      mapped_brand_norm: cleanStr((row as any)?.mapped_brand_norm) || null,
      mapped_display: cleanStr((row as any)?.mapped_display) || null,
      is_valid:
        typeof (row as any)?.is_valid === "boolean" ? (row as any).is_valid : null,
    });
  }

  return map;
}

export default async function ProductPageServer(props: { kind: Kind; slug: string; offer?: string; requestedMpn?: string }) {
  const primary = await fetchPrimary(props.kind, props.slug, props.offer);
  if (!primary) notFound();

  const { newPart, refurbOffers } = await fetchAlternates(primary.mpn_norm);
  const primaryRow = primary.row;

  const effectiveOffer = primary.source === "offers" ? primaryRow : null;
  const effectivePart = primary.source === "parts" ? primaryRow : newPart;

  const detailFields = resolveKeyPartFields({
    kind: primary.source === "offers" ? "offer" : "part",
    primary: primaryRow,
    matchedPart: effectivePart ?? null,
  });

  const rawCompatibleBrands = normalizeArray(
    effectivePart?.compatible_brands ?? primaryRow?.compatible_brands
  );

  const compatibleBrandMap = await fetchCompatibleBrandMap(rawCompatibleBrands);

  const brandCandidates = [
    primaryRow?.brand,
    newPart?.brand,
    ...((refurbOffers || []).map((o: any) => o?.brand)),
    ...rawCompatibleBrands,
    ...Array.from(compatibleBrandMap.values()).map((row) => row.mapped_brand_norm),
  ]
    .map((x) => cleanStr(x))
    .filter(Boolean);

  const brandMetaMap = await fetchBrandMetaMap(brandCandidates);

  const getBrandLogoUrl = (brand: any) => {
    const norm = brandNorm(brand);
    return norm ? brandMetaMap.get(norm)?.image_url ?? null : null;
  };

  const toDisplayBrand = (brand: any) => {
    const raw = cleanStr(brand);
    if (!raw) return null;

    const mapped = compatibleBrandMap.get(raw);
    if (mapped) {
      if (mapped.is_valid === false) return null;
      if (mapped.mapped_display) return mapped.mapped_display;

      const mappedNorm = brandNorm(mapped.mapped_brand_norm);
      if (mappedNorm) {
        const meta = brandMetaMap.get(mappedNorm);
        if (meta?.label) return meta.label;
      }
    }

    const norm = brandNorm(raw);
    const meta = norm ? brandMetaMap.get(norm) : null;
    if (meta?.label) return meta.label;

    return toTitleCase(raw.replace(/[_-]+/g, " "));
  };

  const displayMpn =
    cleanStr(primaryRow?.mpn) ||
    cleanStr(props.slug);

  const brand =
    cleanStr(primaryRow?.brand) ||
    cleanStr(effectivePart?.brand) ||
    null;

  const applianceType =
    cleanStr(primaryRow?.appliance_type) ||
    cleanStr(effectivePart?.appliance_type) ||
    null;

  const specificPartType =
    cleanStr(effectivePart?.specific_part_type) ||
    null;

  const partType =
    cleanStr(
      primary.source === "offers"
        ? effectivePart?.part_type ??
            effectivePart?.canonical_part_type ??
            primaryRow?.part_type
        : primaryRow?.part_type ??
            primaryRow?.canonical_part_type ??
            effectivePart?.part_type ??
            effectivePart?.canonical_part_type
    ) || null;

  const compatibleBrands = Array.from(
    new Set(
      rawCompatibleBrands
        .map((b) => toDisplayBrand(b))
        .filter((b): b is string => Boolean(b))
    )
  );

  const breadcrumb_items = [
    { label: "Home", href: "/" },
    ...(displayMpn ? [{ label: displayMpn }] : []),
  ];

  const vm: ProductVM = {
    mpn: displayMpn || null,
    part_number: displayMpn || null,

    title:
      primary.source === "offers"
        ? null
        : cleanStr(primaryRow?.title) || null,

    title_display:
      primary.source === "parts"
        ? cleanStr(primaryRow?.title_display) || null
        : null,

    feed_title:
      primary.source === "parts"
        ? cleanStr(primaryRow?.feed_title) || null
        : null,

    description: cleanStr(primaryRow?.description) || null,

    brand,
    brand_logo_url: getBrandLogoUrl(brand),
    appliance_type: applianceType,
    specific_part_type: specificPartType,
    part_type: partType,

    image_url:
      (primary.source === "offers" ? shoppingOfferImage(primary.row) : cleanStr(primaryRow?.image_url)) ||
      cleanStr(effectivePart?.image_url) ||
      null,

    price:
      primary.source === "offers"
        ? effectiveOffer?.price ?? effectivePart?.price ?? null
        : primaryRow?.price ?? effectiveOffer?.price ?? null,

    is_refurb: primary.source === "offers",
    condition: primary.source === "offers" ? "Refurbished" : "Genuine OEM",

    stock_status_canon: effectivePart?.stock_status_canon ?? null,
    availability_rank: effectivePart?.availability_rank ?? null,
    inventory_total:
      primary.source === "offers"
        ? Number(effectiveOffer?.inventory_total ?? 0) || 0
        : null,

    compatible_models: detailFields.compatible_models,
    compatible_models_count: detailFields.compatible_models.length,
    compatible_brands: compatibleBrands,

    replaces_previous_parts: detailFields.replaces_previous_parts,
    replaced_by: detailFields.replaced_by,
    replaces_requested_mpn: props.requestedMpn && plausibleIdentifier(props.requestedMpn) &&
      partNumberKey(props.requestedMpn) !== partNumberKey(displayMpn) &&
      includesPartNumber(detailFields.replaces_previous_parts, props.requestedMpn)
      ? props.requestedMpn : null,

    weight: null,
    dimensions: null,
    alternate_numbers: [],

    breadcrumb_items,

    reliable: null,
  };

  const SITE_URL =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://www.appliancepartgeeks.com";

  const schemaMpn = vm?.mpn || vm?.part_number || "";
  const detailPath = vm?.is_refurb
    ? canonicalCatalogPath("offers", { mpn: schemaMpn, mpn_norm: primary.mpn_norm }) || "/offers"
    : `/parts/${encodeURIComponent(schemaMpn)}`;

  const canonicalUrl = `${SITE_URL.replace(/\/+$/, "")}${detailPath}`;

  // A selected listing keeps its purchase URL, while Product identity is shared by the MPN.
  const purchaseUrl = primary.source === "offers" && props.offer
    ? `${canonicalUrl}?offer=${encodeURIComponent(props.offer)}`
    : canonicalUrl;

  const productSchema = {
  "@context": "https://schema.org",
  "@type": "Product",
  url: canonicalUrl,

  name:
    vm.title_display ||
    vm.feed_title ||
    vm.title ||
    vm.part_type ||
    vm.mpn ||
    "Appliance Part",

  sku: vm.mpn,

  image: vm.image_url ? [vm.image_url] : undefined,

  brand: vm.brand
    ? {
        "@type": "Brand",
        name: vm.brand,
      }
    : undefined,

  offers: {
    "@type": "Offer",
    url: purchaseUrl,
    priceCurrency: "USD",
    price: vm.price ?? "0",

    availability: (
      vm.is_refurb
        ? Number(vm.inventory_total) > 0
        : oemAvailability(vm.stock_status_canon, vm.availability_rank) === "in_stock"
    ) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",

    itemCondition: vm.is_refurb
      ? "https://schema.org/RefurbishedCondition"
      : "https://schema.org/NewCondition",
  },
};
  const breadcrumbSchema = buildBreadcrumbSchema(vm?.breadcrumb_items || null, SITE_URL);

  return (
    <>
      <JsonLd data={productSchema} />
      <JsonLd data={breadcrumbSchema} />
      <ProductPageClient vm={vm} />
    </>
  );
}