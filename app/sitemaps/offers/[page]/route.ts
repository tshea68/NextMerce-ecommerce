import { catalogSitemap } from "@/lib/seo/sitemapResponses";

export const revalidate = 120;

export async function GET(_request: Request, context: { params: Promise<{ page: string }> }) {
  const { page } = await context.params;
  return catalogSitemap("offers", page);
}
