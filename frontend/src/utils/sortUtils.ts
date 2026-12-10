// Price sorting for marketplace listings.
// Kept free of React imports so it can be unit tested on its own.
//
// AI-assisted (Claude Code, Opus 5.5): generated from the PM2.4 price-sorting
// requirements (docs/requirements/price-sorting-user-stories.md).
// Reviewed by Anvit Koppella.

export type SortOption = 'default' | 'price-asc' | 'price-desc';

// Order and labels for the sort controls on the browse screen
export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
];

// Listing fields needed for sorting
export type SortableListing = {
  price: number;
};

// Return a new array of listings in the chosen order. Never mutates `listings`.
// 'default' keeps the incoming order. Listings with equal prices keep their
// incoming order too, so the list doesn't jump around between renders.
export const sortListings = <T extends SortableListing>(
  listings: readonly T[],
  option: SortOption
): T[] => {
  if (option === 'default') return [...listings];

  const direction = option === 'price-asc' ? 1 : -1;

  return listings
    .map((listing, index) => ({ listing, index }))
    .sort((a, b) => (a.listing.price - b.listing.price) * direction || a.index - b.index)
    .map(entry => entry.listing);
};
