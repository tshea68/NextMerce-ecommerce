"use client";

import Link from "next/link";
import CartWidget from "@/components/cart/CartWidget.client";
import HeaderMenu from "@/components/site/HeaderMenu";
import SearchOverlay from "@/components/search/SearchOverlay";
import TopBar from "@/components/site/TopBar";

export default function Header() {
  return <>
    <TopBar />
    <header className="relative z-[95] border-b border-black/10 bg-white text-black shadow-sm">
      <div className="mx-auto grid w-full max-w-[1700px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-4 xl:min-h-[144px] xl:grid-cols-[auto_minmax(0,1fr)_auto] xl:grid-rows-2 xl:gap-x-6 xl:py-4">
        <Link href="/" className="col-start-1 row-start-1 min-w-0 xl:row-span-2">
          <img src="https://djvyjctjcehjyglwjniv.supabase.co/storage/v1/object/public/part_images/logofull2.png"
            alt="Appliance Part Geeks" className="h-[82px] max-w-full object-contain xl:h-[100px]" />
        </Link>
        <div className="hidden xl:col-start-2 xl:row-start-1 xl:flex"><HeaderMenu /></div>
        <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-2 xl:col-start-3 xl:row-span-2">
          <div className="hidden xl:flex"><CartWidget variant="header" /></div>
          <div className="flex items-center gap-2 xl:hidden"><CartWidget variant="compact" /><HeaderMenu /></div>
        </div>
        <div className="col-span-2 row-start-2 w-full max-w-[960px] xl:col-span-1 xl:col-start-2">
          <SearchOverlay />
        </div>
      </div>
    </header>
  </>;
}
