// AI-assisted: written with Claude (Anthropic); reviewed and tested by me.
export const CATEGORIES = ['Textbook', 'Supplies', 'Dorm Gear', 'Service'] as const;
export type Category = (typeof CATEGORIES)[number];

export function filterByCategory<T extends { category?: string }>(
  items: T[],
  category: Category | null,
): T[] {
  if (category === null) return items;
  return items.filter(item => item.category === category);
}
