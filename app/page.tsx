import type { Metadata } from "next";
import { Suspense } from "react";
import PartsExplorer from "@/app/grid/PartsExplorer.client";
import HomeHeroRebuild from "@/components/home/HomeHeroRebuild";
import { getHeroLogos } from "@/lib/home/getHeroLogos";

const SITE_URL = "https://www.appliancepartgeeks.com/";
const BRAND_NAME = "Appliance Part Geeks";
const LOGO_URL = "https://djvyjctjcehjyglwjniv.supabase.co/storage/v1/object/public/part_images/logofull2.png";
const DESCRIPTION =
  "Shop new and refurbished OEM appliance replacement parts by model number, part number, brand, or appliance type.";

export const metadata: Metadata = {
  title: "Appliance Part Geeks | New & Refurbished OEM Appliance Parts",
  description: DESCRIPTION,
  alternates: { canonical: SITE_URL },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: BRAND_NAME,
    title: "Appliance Part Geeks | New & Refurbished OEM Appliance Parts",
    description: DESCRIPTION,
    images: [{ url: LOGO_URL, alt: BRAND_NAME }],
  },
};

const homepageStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": SITE_URL + "#website",
      name: BRAND_NAME,
      alternateName: "AppliancePartGeeks",
      url: SITE_URL,
      publisher: { "@id": SITE_URL + "#organization" },
    },
    {
      "@type": "OnlineStore",
      "@id": SITE_URL + "#organization",
      name: BRAND_NAME,
      alternateName: "AppliancePartGeeks",
      url: SITE_URL,
      description: DESCRIPTION,
      logo: { "@type": "ImageObject", url: LOGO_URL },
      telephone: "+1-202-882-1699",
      email: "support@appliancepartgeeks.com",
      address: {
        "@type": "PostalAddress",
        streetAddress: "6101 Blair Rd NW Suite C",
        addressLocality: "Washington",
        addressRegion: "DC",
        addressCountry: "US",
      },
    },
  ],
};

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (await searchParams) ?? {};
  const heroLogos = await getHeroLogos();

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homepageStructuredData).replace(/</g, "\\u003c") }}
      />
      <main className="flex-grow">
        <HomeHeroRebuild heroLogos={heroLogos} />

        <section className="bg-white py-6">
          <div className="mx-auto w-[96%] max-w-[1500px] rounded-[2rem] border border-slate-200 bg-slate-50/80 p-4 shadow-sm">
            <Suspense fallback={null}>
              <PartsExplorer
                initial={{
                  condition:
                    typeof sp.condition === "string" ? sp.condition : "refurb",
                  availability:
                    typeof sp.availability === "string"
                      ? sp.availability
                      : "all",
                  q: typeof sp.q === "string" ? sp.q : "",
                  applianceType:
                    typeof sp.appliance_type === "string"
                      ? sp.appliance_type
                      : "",
                  brands: [],
                  partTypes: [],
                  page: 1,
                  perPage: 30,
                }}
              />
            </Suspense>
          </div>
        </section>
      </main>
    </div>
  );
}
