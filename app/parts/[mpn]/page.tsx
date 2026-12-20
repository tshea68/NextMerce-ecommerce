import type { Metadata } from "next";
import ProductPageServer from "@/components/ProductPage.server";
import { notFound } from "next/navigation";
import { generateProductMetadata } from "@/lib/seo/productMetadata";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type MaybePromise<T> = T | Promise<T>;

export async function generateMetadata({
  params,
}: {
  params: MaybePromise<{ mpn: string }>;
}): Promise<Metadata> {
  const { mpn } = await params;
  return generateProductMetadata("parts", mpn);
}

export default async function PartsByMpnPage({
  params,
  searchParams,
}: {
  params: MaybePromise<{ mpn: string }>;
  searchParams: MaybePromise<{ replaces?: string | string[] }>;
}) {
  const { mpn } = await params;

  if (!mpn) notFound();

  const query = await searchParams;
  return <ProductPageServer kind="parts" slug={mpn} requestedMpn={typeof query.replaces === "string" ? query.replaces : undefined} />;
}
