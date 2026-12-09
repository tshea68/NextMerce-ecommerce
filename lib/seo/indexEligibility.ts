import { oemAvailability } from "../oem-availability";

type Row = { price?: unknown; inventory_total?: unknown; stock_status_canon?: unknown; availability_rank?: unknown; image_url?: unknown };
export function isProductIndexable(kind: "parts" | "offers", row: Row | null | undefined): boolean {
  if (!row || !Number.isFinite(Number(row.price)) || Number(row.price) <= 0) return false;
  const image = String(row.image_url ?? "").trim();
  if (!/^https?:\/\//i.test(image) || /imagecomingsoon|placeholder|no[-_ ]?image/i.test(image)) return false;
  return kind === "offers"
    ? Number.isFinite(Number(row.inventory_total)) && Number(row.inventory_total) > 0
    : oemAvailability(row.stock_status_canon, row.availability_rank) === "in_stock";
}
