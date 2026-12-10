# User Stories: Hokie Trade – Price Sorting

## US-007 — Sort listings by price

**Story:** As a VT student browsing Hokie Trade on a budget, I want to sort listings by price from low to high or high to low, so that I can quickly find the cheapest option (or the best-quality, higher-priced one) without scrolling through every listing.

**Background:** The browse screen shows listings in the order they were posted (newest first). Students comparing several copies of the same textbook, or looking for anything under a budget, have to read every price to find the cheapest. PRODUCT.md §5.3 (Browse & Search) covers finding listings; sorting by price builds on the search from US-001.

**Acceptance Criteria**
1. **Sort controls:** Given I am on the browse screen, when the screen loads, then I see three sort options — "Default", "Price: Low to High", and "Price: High to Low" — and "Default" is selected.
2. **Low to high:** Given the browse screen shows listings priced $45, $60, and $15, when I select "Price: Low to High", then the listings are shown in the order $15, $45, $60.
3. **High to low:** Given the browse screen shows listings priced $45, $60, and $15, when I select "Price: High to Low", then the listings are shown in the order $60, $45, $15.
4. **Back to default:** Given I have sorted the listings by price, when I select "Default", then the listings return to their original order (newest first).
5. **Works with search:** Given I have searched `cs3704` and two listings match, when I select "Price: Low to High", then only those two matching listings are shown, cheapest first, and the result count still says "2 listings found".
6. **Sort is kept while searching:** Given I have selected "Price: High to Low", when I change or clear my search, then the new results are also shown from highest to lowest price.
7. **Equal prices:** Given two listings have the same price, when I sort by price in either direction, then those two listings keep their original order relative to each other.
8. **No results:** Given my search matches no listings, when I select any sort option, then "No listings found" is still shown.
9. **Selected option is clear:** Given I select a sort option, when the browse screen updates, then the selected option is visually highlighted and is announced as selected to screen readers.

**Priority:** Should-have (MoSCoW) — useful for price-conscious students, but search (US-001) is the main way to find listings and the app works without sorting.

**Related requirements:** [PRODUCT.md](../product/PRODUCT.md) §5.3 (Browse & Search); [US-001](improved-search-user-stories.md) (search). Design: [docs/design/price-sorting-implementation-sketch.md](../design/price-sorting-implementation-sketch.md).

**Assumptions / dependencies:**
- Listings are still the in-memory mock data in `frontend/src/App.tsx`; sorting is done on the device, not by a backend.
- Every listing has a numeric price (enforced by `validateListing` in `frontend/src/utils/listingForm.ts`).
- The chosen sort option is not saved; it resets to "Default" when the app restarts.
- Category filters are being built separately. Sorting should apply to whatever list is shown after search (and, later, filtering).
- Out of scope: sorting by date, distance, or seller rating.

---

*AI disclosure: drafted with Claude Code (Opus 5.5) using the course user-story template (`course-tooling/docs/templates/user-story.md`), based on the PM2.4 feature requirements and the implemented `frontend/src/utils/sortUtils.ts`. Reviewed by Anvit Koppella.*
