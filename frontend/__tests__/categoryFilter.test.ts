/**
 * AI DISCLOSURE (CS3704 AI Policy)
 * Generated with Claude (Anthropic).
 * Prompt: I asked Claude for a feature idea, chose the category filter, and asked
 * it to write filterByCategory, the App.tsx changes, and these tests.
 * Reviewed and run by me; all tests pass with `npm test`.
 * Function under test: filterByCategory in categoryFilter.ts.
 */
import { filterByCategory } from '../src/utils/categoryFilter';

const items = [
  { id: 1, category: 'Textbook' },
  { id: 2, category: 'Dorm Gear' },
  { id: 3, category: 'Textbook' },
  { id: 4 },
];

test('returns everything when no category is selected', () => {
  expect(filterByCategory(items, null)).toHaveLength(4);
});

test('returns only items in the selected category', () => {
  const result = filterByCategory(items, 'Textbook');
  expect(result.map(i => i.id)).toEqual([1, 3]);
});

test('returns an empty list when nothing matches', () => {
  expect(filterByCategory(items, 'Service')).toEqual([]);
});

test('excludes items that have no category when one is selected', () => {
  expect(filterByCategory(items, 'Dorm Gear').map(i => i.id)).toEqual([2]);
});

test('does not change the original list', () => {
  filterByCategory(items, 'Textbook');
  expect(items).toHaveLength(4);
});
