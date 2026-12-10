// Uses Jest globals (describe/it/expect) via the jest-expo preset.
//
// AI-assisted (Claude Code, Opus 5.5): tests generated from the US-007
// acceptance criteria in docs/requirements/price-sorting-user-stories.md.
// Reviewed by Anvit Koppella.
import { sortListings, SORT_OPTIONS } from '../src/utils/sortUtils';
import { filterListings } from '../src/utils/searchUtils';

const listings = [
  { id: 0, title: 'CS 3704 Textbook', course: 'CS 3704', desc: 'Used one semester', price: 45 },
  { id: 1, title: 'Mini Fridge', course: '', desc: 'Pickup near West AJ', price: 60 },
  { id: 2, title: 'MATH 2114 Notes', course: 'MATH 2114', desc: 'Practice exams included', price: 15 },
];

const ids = (items: { id: number }[]) => items.map(l => l.id);

describe('sortListings', () => {
  it('sorts by price from low to high', () => {
    expect(ids(sortListings(listings, 'price-asc'))).toEqual([2, 0, 1]);
  });

  it('sorts by price from high to low', () => {
    expect(ids(sortListings(listings, 'price-desc'))).toEqual([1, 0, 2]);
  });

  it('keeps the original order for Default', () => {
    expect(ids(sortListings(listings, 'default'))).toEqual([0, 1, 2]);
  });

  it('returns to the original order when switching back to Default', () => {
    const sorted = sortListings(listings, 'price-desc');
    expect(ids(sortListings(listings, 'default'))).toEqual([0, 1, 2]);
    expect(ids(sorted)).toEqual([1, 0, 2]);
  });

  it('returns an empty array for no listings', () => {
    expect(sortListings([], 'default')).toEqual([]);
    expect(sortListings([], 'price-asc')).toEqual([]);
    expect(sortListings([], 'price-desc')).toEqual([]);
  });

  it('keeps the original order for listings with equal prices', () => {
    const samePrice = [
      { id: 'a', price: 20 },
      { id: 'b', price: 10 },
      { id: 'c', price: 20 },
      { id: 'd', price: 10 },
    ];
    expect(sortListings(samePrice, 'price-asc').map(l => l.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(sortListings(samePrice, 'price-desc').map(l => l.id)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('handles decimal and free (0) prices', () => {
    const prices = [{ price: 9.99 }, { price: 0 }, { price: 10 }];
    expect(sortListings(prices, 'price-asc').map(l => l.price)).toEqual([0, 9.99, 10]);
  });

  it('does not mutate the original array', () => {
    const original = [...listings];
    for (const { value } of SORT_OPTIONS) {
      const result = sortListings(listings, value);
      expect(result).not.toBe(listings);
    }
    expect(listings).toEqual(original);
    expect(ids(listings)).toEqual([0, 1, 2]);
  });

  it('sorts only the listings that match a search', () => {
    const notes = [...listings, { id: 3, title: 'CS 3704 Notes', course: 'CS 3704', desc: '', price: 5 }];
    const results = sortListings(filterListings(notes, 'cs3704'), 'price-asc');
    expect(ids(results)).toEqual([3, 0]);
  });
});

describe('SORT_OPTIONS', () => {
  it('lists Default first, then low-to-high, then high-to-low', () => {
    expect(SORT_OPTIONS.map(o => o.label)).toEqual([
      'Default', 'Price: Low to High', 'Price: High to Low',
    ]);
  });
});
