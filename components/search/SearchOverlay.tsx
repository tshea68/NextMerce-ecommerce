"use client";

import Link from "next/link";
import { ImageOff, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { searchAPG, plausibleIdentifier, partNumberKey, type SearchIdentity, type SearchPhase } from "@/lib/apg-search";
import { makeSearchPartTitle } from "@/lib/PartsTitle";

type ReplacementDetail = { queryKey: string; title?: string | null; image_url?: string | null;
  brand?: string | null; appliance_type?: string | null; specific_part_type?: string | null;
  canonical_part_type?: string | null; part_type?: string | null; };
type Row = Record<string, any>;
type Part = { mpn: string; key: string; identity?: SearchIdentity; newPart?: Row; refurb?: Row };

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "https://api.appliancepartgeeks.com").replace(/\/+$/, "");
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const rowStyle = "block rounded px-3 py-2 text-sm hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600";
const modelNumber = (r: Row) => String(r.model_number || r.model || r.number || "").trim();
const partNumber = (r: Row) => String(r.mpn || r.part_number || r.manufacturer_part_number || r.mpn_canonical || "").trim();

function buildParts(search: string, identity: SearchIdentity | null, catalog: Row[], newParts: Row[], refurb: Row[]) {
  const parts = new Map<string, Part>();
  const get = (mpn: string) => {
    const key = partNumberKey(mpn);
    if (!key) return;
    if (!parts.has(key)) parts.set(key, { mpn, key });
    return parts.get(key);
  };
  if (identity?.kind === "part") {
    const part = get(identity.identifier);
    if (part) part.identity = identity;
  }
  const add = (row: Row, condition: "newPart" | "refurb") => {
    const part = get(partNumber(row));
    if (part && !part[condition]) part[condition] = row;
  };
  catalog.forEach(row => add(row, row.is_refurb === true ? "refurb" : "newPart"));
  newParts.forEach(row => add(row, "newPart"));
  refurb.forEach(row => add(row, "refurb"));
  const key = partNumberKey(search);
  return [...parts.values()].sort((a, b) => Number(b.key === key) - Number(a.key === key)).slice(0, 10);
}

function isRefurbInStock(row?: Row) {
  return Number(row?.inventory_total ?? row?.total_quantity ?? row?.quantity ?? row?.qty) > 0;
}

function PartThumbnail({ url }: { url?: string | null }) {
  const source = typeof url === "string" && /^https:\/\//i.test(url.trim()) ? url.trim() : "";
  const [failed, setFailed] = useState("");
  return <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white sm:h-16 sm:w-16">
    {source && failed !== source
      ? <img src={source} alt="" width={64} height={64} loading="lazy" decoding="async"
          onError={() => setFailed(source)} className="h-full w-full object-contain" />
      : <ImageOff size={17} className="text-slate-400" />}
  </span>;
}

export default function SearchOverlay() {
  const [active, setActive] = useState(false);
  const [query, setQuery] = useState("");
  const [more, setMore] = useState({ parts: false, models: false });
  const [identity, setIdentity] = useState<SearchIdentity | null>(null);
  const [phase, setPhase] = useState<SearchPhase>("browse");
  const [loading, setLoading] = useState(false);
  const [models, setModels] = useState<Row[]>([]);
  const [parts, setParts] = useState<Row[]>([]);
  const [refurb, setRefurb] = useState<Row[]>([]);
  const [catalog, setCatalog] = useState<Row[]>([]);
  const [completions, setCompletions] = useState<string[]>([]);
  const [verified, setVerified] = useState<Record<string, ReplacementDetail>>({});
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const search = query.trim();
  const open = active && search.length >= 2;
  const key = partNumberKey(search);
  const resetResults = () => {
    setIdentity(null); setModels([]); setParts([]); setRefurb([]); setCatalog([]);
    setCompletions([]); setPhase("browse"); setVerified({}); setMore({ parts: false, models: false });
  };

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchAPG(search, API_BASE, controller.signal, event => {
        if (event.type === "identity") setIdentity(event.identity);
        else if (event.type === "phase") setPhase(event.phase);
        else if (event.type === "catalog") setCatalog(event.rows as Row[]);
        else if (event.type === "models") setModels(event.rows as Row[]);
        else if (event.type === "parts") setParts(event.rows as Row[]);
        else if (event.type === "refurb") setRefurb(event.rows as Row[]);
        else if (event.type === "completions") setCompletions(event.rows as string[]);
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, search]);

  useEffect(() => {
    if (!active) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setActive(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [active]);

  const partRows = useMemo(() => buildParts(search, identity, catalog, parts, refurb), [search, identity, catalog, parts, refurb]);
  const candidates = plausibleIdentifier(search) && identity?.kind !== "model"
    ? partRows.filter(row => row.key !== key).slice(0, 9).map(row => row.key).join(",")
    : "";
  useEffect(() => {
    if (!open || !candidates) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: search, candidates });
      void fetch(`/api/search-replacements?${params}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]),
      }).then(async res => {
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted || !Array.isArray(data.replacements)) return;
        setVerified(prev => ({
          ...prev,
          ...Object.fromEntries(data.replacements.map((candidate: string) => [candidate, {
            ...data.details?.[candidate],
            queryKey: key,
          }])),
        }));
      }).catch(() => { /* Do not claim a replacement without evidence. */ });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, search, key, candidates]);

  const modelRows = [...new Map(
    [...(identity?.kind === "model" ? [{ ...identity, model_number: identity.identifier }] : []), ...models]
      .filter(m => modelNumber(m)).map(m => [partNumberKey(modelNumber(m)), m] as const).reverse()
  ).values()].reverse().sort((a, b) => {
    const rank = (row: Row) => {
      const number = partNumberKey(modelNumber(row));
      return number === key ? 2 : key.length >= 4 && number.startsWith(key) ? 1 : 0;
    };
    return rank(b) - rank(a);
  }).slice(0, 10);
  const ranked = [...partRows].sort((a, b) =>
    Number(b.key === key) - Number(a.key === key) ||
    Number(verified[b.key]?.queryKey === key) - Number(verified[a.key]?.queryKey === key)
  );
  const exactPart = ranked.some(p => p.key === key);
  const exactModel = modelRows.some(m => partNumberKey(modelNumber(m)) === key);
  const modelPrefix = key.length >= 4 && /[0-9]/.test(key) &&
    modelRows.some(m => partNumberKey(modelNumber(m)).startsWith(key));
  const modelsFirst = exactModel || (!exactPart && modelPrefix);
  const completionRows = exactPart || exactModel || modelPrefix ? [] : completions
    .filter(value => !ranked.some(part => part.key === partNumberKey(value))).slice(0, 4);
  const hasRows = ranked.length > 0 || modelRows.length > 0 || completionRows.length > 0;
  const sectionClass = "overflow-hidden rounded-lg border border-slate-200 bg-white";
  const headingClass = "border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700";

  function change(value: string) {
    if (value.trim() !== search) {
      resetResults();
      setLoading(value.trim().length >= 2);
    }
    setQuery(value);
    setActive(true);
  }

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape" && active) {
      e.preventDefault();
      input.current?.focus();
      setActive(false);
      return;
    }
    if (!open) return;
    const options = Array.from(results.current?.querySelectorAll<HTMLElement>("a[data-result], button[data-result]") || []);
    if (!options.length) return;
    const current = options.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? current + 1 : (current === -1 ? options.length - 1 : current - 1);
      if (next < 0) input.current?.focus();
      else options[Math.min(next, options.length - 1)]?.focus();
    } else if (e.key === "Enter" && e.target === input.current) {
      e.preventDefault();
      options[0].click();
    }
  }

  const moreButton = (section: "models" | "parts", count: number) => <button type="button" data-result
    onClick={() => setMore(prev => ({ ...prev, [section]: !prev[section] }))} aria-expanded={more[section]}
    className={rowStyle + " w-full border-t border-slate-100 text-left text-xs font-semibold text-blue-800"}>
    {more[section] ? `Show fewer ${section}` : `Show ${count - 3} more ${section}`}
  </button>;

  const partList = ranked.length > 0 && <section className={sectionClass}>
    <h3 className={headingClass}>Parts</h3>
    {ranked.slice(0, more.parts ? undefined : 3).map(part => {
      const replacement = verified[part.key];
      const isReplacement = part.key !== key && replacement?.queryKey === key;
      const isExact = part.key === key;
      const preferRefurb = !!part.refurb && (!part.newPart || isRefurbInStock(part.refurb));
      const condition = preferRefurb ? "Refurbished OEM" : part.newPart && Number(part.newPart.price) > 0 ? "New OEM" : "";
      const source = preferRefurb ? part.refurb : part.newPart;
      const amount = Number(source?.price ?? source?.sale_price ?? source?.current_price);
      const title = makeSearchPartTitle(part.mpn, [
        isReplacement ? replacement : undefined, part.newPart, part.refurb, part.identity,
      ]);
      const image = source?.image_url || source?.image || source?.picture ||
        (isReplacement && replacement.image_url) || part.identity?.image_url;
      const inStock = preferRefurb ? isRefurbInStock(source) : source?.in_stock === true && !source?.is_nla;
      const suffix = isReplacement ? `?replaces=${encodeURIComponent(search)}` : "";
      const sourceUrl = !source && !isReplacement && part.identity?.source_url;
      const href = typeof sourceUrl === "string" && /^https?:\/\//i.test(sourceUrl)
        ? sourceUrl
        : `/${preferRefurb ? "offers" : "parts"}/${encodeURIComponent(part.mpn)}${suffix}`;
      return <Link key={part.key} data-result href={href}
        onClick={() => setActive(false)} data-condition={preferRefurb ? "refurbished" : condition ? "new" : undefined}
        className={rowStyle + " group flex items-center gap-3 rounded-none border-b border-slate-100 last:border-b-0 " + (preferRefurb ? "bg-[#f2f8ff]" : "bg-white")}>
        <PartThumbnail url={image} />
        <span className="min-w-0 flex-1">
          {isReplacement && <span className="mb-1 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-900">
            Replacement part — different MPN
          </span>}
          <span className="block break-words font-semibold leading-snug text-slate-900 group-hover:text-blue-800">{title}</span>
          {isExact && <span className="mt-1 inline-block rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-900">
            Exact part number match
          </span>}
          {isReplacement && <span className="mt-1 block text-xs leading-snug text-slate-700">
            Listed as a replacement for <strong>{search}</strong>. Confirm fit with your model number.
          </span>}
          {condition && <span className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs text-slate-600">
            <span>{condition}</span>
            {amount > 0 && <strong className="text-slate-900">{currency.format(amount)}</strong>}
            {inStock && <span className="font-medium text-emerald-800">In stock</span>}
          </span>}
        </span>
      </Link>;
    })}
    {ranked.length > 3 && moreButton("parts", ranked.length)}
  </section>;

  const modelList = modelRows.length > 0 && <section className={sectionClass}>
    <h3 className={headingClass}>Appliance models</h3>
    {modelRows.slice(0, more.models ? undefined : 3).map(row => {
      const model = modelNumber(row);
      const info = [row.brand, row.appliance_type].filter(Boolean).join(" · ");
      return <Link key={model} data-result href={`/model?model=${encodeURIComponent(model)}`}
        onClick={() => setActive(false)} className={rowStyle + " flex items-center justify-between gap-3 rounded-none border-b border-slate-100 last:border-b-0"}>
        <span className="min-w-0">
          <span className="block break-words font-semibold">{model}</span>
          {info && <span className="block text-xs text-slate-600">{info}</span>}
        </span>
        <span className="shrink-0 text-xs font-semibold text-blue-800">View parts →</span>
      </Link>;
    })}
    {modelRows.length > 3 && moreButton("models", modelRows.length)}
  </section>;

  return <div ref={root} onKeyDown={navigate}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false); }}
    className={`relative w-full text-slate-900 ${active ? "z-[100]" : ""}`}>
    <div className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 shadow-sm focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-200">
      <Search size={18} aria-hidden="true" className="shrink-0 text-slate-500" />
      <input ref={input} type="search" aria-label="Search by part or model number" autoComplete="off"
        value={query} onFocus={() => { setActive(true); if (!hasRows && search.length >= 2) setLoading(true); }}
        onChange={e => change(e.target.value)} placeholder="Search by part or model number"
        className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-slate-500" />
    </div>
    {open && <div ref={results} className="absolute inset-x-0 top-full z-[100] mt-1 max-h-[min(31rem,53dvh)] w-full max-w-[44rem] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
      {hasRows ? <div className="space-y-1.5">
        {modelsFirst ? <>{modelList}{partList}</> : <>{partList}{modelList}</>}
        {completionRows.length > 0 && <section className={sectionClass}>
          <h3 className="px-3 pt-2 text-xs font-semibold text-slate-500">Possible part numbers</h3>
          {completionRows.map(value => <button key={value} type="button" data-result
            onClick={() => { change(value); input.current?.focus(); }}
            className={rowStyle + " w-full text-left font-semibold"}>{value}</button>)}
        </section>}
      </div> : <p role="status" className="px-3 py-2 text-sm text-slate-600">
        {phase === "internet" ? "Checking additional sources…" : loading ? "Searching…" :
          phase === "error" ? "Search is temporarily unavailable." : "No matching parts or models."}
      </p>}
    </div>}
  </div>;
}
