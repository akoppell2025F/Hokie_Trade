# Implementation Sketch: Price Sorting

**Requirement:** [US-007](../requirements/price-sorting-user-stories.md)

## Goal
Let students sort the browse screen by **Default**, **Price: Low to High**, or **Price: High to Low**, on top of the existing search, without changing the stored listings and with as few changes to `App.tsx` as possible (a teammate is adding category filters in the same file).

## New logic (`frontend/src/utils/sortUtils.ts`)

**`SortOption`**: `'default' | 'price-asc' | 'price-desc'`. A string union instead of free-form strings, so TypeScript catches typos.

**`SORT_OPTIONS`**: the three options with their labels, in display order. The UI maps over this array, so adding an option later means changing one file.

**`sortListings(listings, option)`**: returns a **new** array in the chosen order.
- `'default'` → a copy of the incoming array, in the same order.
- `'price-asc'` / `'price-desc'` → compare by `price`, multiplied by `1` or `-1` for the direction.
- **Equal prices** keep their incoming order. Each listing is paired with its original index, and the index is used as a tie-breaker. This makes the sort stable on every JavaScript engine instead of depending on the engine's `Array.prototype.sort`.
- **No mutation:** `Array.prototype.sort` sorts in place, so the function sorts a mapped copy, never the input. The parameter is typed `readonly T[]`, so TypeScript rejects in-place changes.
- **Generic** (`<T extends SortableListing>`, where `SortableListing` only needs `price: number`): it returns the same full `Listing` objects that `App.tsx` passes in, like `filterListings` does.

## How `App.tsx` uses it
Search runs first, then sorting:

```ts
const filtered = filterListings(listings, query);
const [sortOption, setSortOption] = useState<SortOption>('default');
const sorted = sortListings(filtered, sortOption);
```

```
listings (state, newest first) ──► filterListings(query) ──► sortListings(sortOption) ──► cards
          never reordered                 filtered                    sorted
```

- "Default" works because `listings` itself is never sorted. Going back to Default just skips the sort step, so the original order (newest listing first) comes back.
- The result count still uses `filtered.length`; sorting never changes how many listings match.
- The card list renders `sorted` instead of `filtered`. The card markup is unchanged.
- The sort option stays selected while the user types a new search, posts a listing, or opens a listing and comes back.

### UI
A row of three pill-shaped buttons ("chips") between the search box and the result count. They reuse the app's existing colors: white with the `#E6D9CE` border when not selected, and filled maroon (`#7A1B3A`) with cream text when selected, the same as the meetup spot picker's selected state. The row is a horizontal `ScrollView`, so the labels never wrap or get cut off on narrow phones.

Each chip has `accessibilityRole="radio"` and `accessibilityState={{ selected }}` inside a `radiogroup`, following the meetup spot picker, so screen readers announce which option is active.

## Design decisions
| Decision | Why | Alternative considered |
|----------|-----|------------------------|
| Pure function in `utils/` | Unit testable without rendering, matching `searchUtils.ts`, `listingForm.ts`, `meetupSpots.ts`. | Sorting inline in `App.tsx`: harder to test and adds more lines to a shared file. |
| Sort after search, not before | Sorting only the matching listings is less work and keeps the two steps independent. A category filter can be added before `sortListings` without touching it. | Sorting the whole list first: same result, but more work and harder to combine with filters. |
| Compute on each render (no stored sorted copy) | With a handful of listings this is instant, and there is no second copy of the list that could go out of sync. | `useMemo`, or keeping a sorted array in state: not needed at this size. Easy to add with `useMemo` if the list grows. |
| Chips instead of a dropdown | Three options fit on screen, need one tap, and show the current choice. React Native has no built-in dropdown, and adding one would be a new dependency. | `@react-native-picker/picker` or a modal menu: extra dependency or extra taps. |
| Explicit index tie-breaker | Guarantees equal prices keep their order on any engine and makes the test deterministic. | Relying on the engine's sort being stable. |

## Testing
`frontend/__tests__/sortUtils.test.ts` (Jest, via the `jest-expo` preset) covers low to high, high to low, Default order, switching back to Default, empty arrays, equal prices in both directions, decimal and `0` prices, no mutation of the input for every option, sorting search results, and the order of `SORT_OPTIONS`. Run with `npm test` from `frontend/`.

The UI wiring in `App.tsx` is not covered by automated tests (the project has no component tests yet), so it should be checked by hand in Expo Go: switch between the three options, search `cs3704` while sorted, and post a new listing while sorted.

**Known limits:** the selected sort is not saved between app launches. There is no sort by date, seller rating, or distance.

---

*AI disclosure: drafted with Claude Code (Opus 5.5) from the actual code and tests. Reviewed by Anvit Koppella.*
