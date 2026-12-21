export function makePartTitle(part: any, forcedMpn?: string): string {
  const mpn = (
    forcedMpn ??
    part?.mpn ??
    part?.part_number ??
    part?.manufacturer_part_number ??
    part?.sku ??
    part?.id ??
    ""
  )
    .toString()
    .trim();

  const brand = (part?.brand ?? part?.manufacturer ?? "").toString().trim();
  const appliance = (part?.appliance_type ?? "").toString().trim();
  const partType = (part?.specific_part_type ?? part?.part_type ?? "").toString().trim();

  const structured = [mpn, brand, appliance, partType].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

  if (structured) return structured;

  const fallbackName = (
    part?.name ??
    part?.part_name ??
    part?.title ??
    "Part"
  )
    .toString()
    .trim();

  const fallback = [brand, mpn, fallbackName].filter(Boolean).join(" – ").trim();
  return fallback || "Part";
}
type SearchTitleFields = {
  brand?: string | null;
  manufacturer?: string | null;
  appliance_type?: string | null;
  specific_part_type?: string | null;
  canonical_part_type?: string | null;
  part_type?: string | null;
  title_display?: string | null;
  title?: string | null;
};

const cleanTitleField = (s?: string | null) => typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "";

function removeTitleToken(value: string, token: string) {
  if (!token) return value;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return value.replace(new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, "gi"), "$1")
    .replace(/\s{2,}/g, " ").replace(/^[\s·|,;:–—-]+|[\s·|,;:–—-]+$/g, "");
}

/** Same storefront search format regardless of offer condition. */
export function makeSearchPartTitle(mpn: string, records: Array<SearchTitleFields | null | undefined>) {
  const read = (field: keyof SearchTitleFields) => records.map(r => cleanTitleField(r?.[field])).find(Boolean) || "";
  const brand = read("brand") || read("manufacturer");
  const appliance = read("appliance_type");
  const type = read("specific_part_type") || read("canonical_part_type") || read("part_type");
  const raw = read("title_display") || read("title");
  let descriptor = removeTitleToken(removeTitleToken(type || raw, mpn), brand);
  if (appliance) descriptor = removeTitleToken(descriptor, appliance);
  return [mpn, brand, appliance, descriptor].filter(Boolean).join(" ") || "Part";
}
