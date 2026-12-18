import { sitemapIndex } from "@/lib/seo/sitemapResponses";

export const revalidate = 120;

export async function GET() {
  return sitemapIndex();
}
