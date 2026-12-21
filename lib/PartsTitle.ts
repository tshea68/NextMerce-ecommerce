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
  const category = read("appliance_type");
  const type = read("specific_part_type") || read("canonical_part_type") || read("part_type");
  const raw = read("title_display") || read("title");
  const description = removeTitleToken(removeTitleToken(raw, mpn), brand);
  // A clear appliance + component phrase in the catalog title takes precedence
  // over conflicting metadata. Don't treat a standalone hardware "washer" as an appliance.
  const explicitAppliance = description.match(/^(washer|washing machine|dryer|dishwasher|refrigerator|freezer|range|oven|microwave|cooktop)\s+(?=(?:main\s+|motor\s+)?control\b|door\b|drain\b|circulation\b|evaporator\b|compressor\b|heating\b|igniter\b)/i)?.[1];
  const appliance = explicitAppliance
    ? explicitAppliance[0].toUpperCase() + explicitAppliance.slice(1).toLowerCase()
    : category;
  let descriptor = type ? removeTitleToken(removeTitleToken(type, mpn), brand) : description;
  if (appliance) descriptor = removeTitleToken(descriptor, appliance);
  if (explicitAppliance && category && category.toLowerCase() !== appliance.toLowerCase() && type) {
    descriptor = removeTitleToken(descriptor, category);
  }
  return [mpn, brand, appliance, descriptor].filter(Boolean).join(" ") || "Part";
}
