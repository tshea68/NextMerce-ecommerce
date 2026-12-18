// Paginate two independently ordered catalog streams without scanning their union.
type Reader<Row> = {
  read: (offset: number, limit: number) => Promise<Row[]>;
  count: () => Promise<number>;
};

export async function readMixedCatalogPage<Row>(
  offers: Reader<Row>, parts: Reader<Row>, page: number, size: number, desiredOffers: number,
) {
  const before = (page - 1) * size;
  const offerSlots = size === 1 ? 0.5 : Math.min(Math.max(desiredOffers, 1), size - 1);
  const offsetOffers = Math.floor((page - 1) * offerSlots);
  const offsetParts = before - offsetOffers;
  const offerQuota = Math.floor(page * offerSlots) - offsetOffers;
  const partQuota = size - offerQuota;
  const limit = size + 1;

  let [offerRows, partRows] = await Promise.all([
    offers.read(offsetOffers, limit), parts.read(offsetParts, limit),
  ]);
  if (!offerRows.length && !partRows.length) {
    return { offers: [], parts: [], hasMore: false };
  }

  // A shortage on an earlier page was filled by the opposite stream. A count
  // is needed only when a nonzero nominal offset passes the end of a stream.
  if (!offerRows.length && offsetOffers > 0) {
    const shortage = Math.max(0, offsetOffers - await offers.count());
    if (shortage) partRows = await parts.read(offsetParts + shortage, limit);
  } else if (!partRows.length && offsetParts > 0) {
    const shortage = Math.max(0, offsetParts - await parts.count());
    if (shortage) offerRows = await offers.read(offsetOffers + shortage, limit);
  }

  let offerTake = Math.min(offerRows.length, offerQuota);
  let partTake = Math.min(partRows.length, partQuota);
  offerTake += Math.min(offerRows.length - offerTake, size - offerTake - partTake);
  partTake += Math.min(partRows.length - partTake, size - offerTake - partTake);
  return {
    offers: offerRows.slice(0, offerTake),
    parts: partRows.slice(0, partTake),
    hasMore: offerRows.length > offerTake || partRows.length > partTake,
  };
}
