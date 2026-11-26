import type { MentionItem } from "./segments.ts";

// The mention menu's filter (adapted from fude's fuzzy-filter.ts; see NOTICE).

/** How well a query's letters appear in order in a candidate (lower is better), or null when they don't. */
const subsequenceScore = (query: string, candidate: string): number | null => {
  let cursor = 0;
  let first = -1;
  let previous = -1;
  let gaps = 0;
  for (const char of query) {
    const found = candidate.indexOf(char, cursor);
    if (found === -1) return null;
    if (first === -1) first = found;
    if (previous !== -1) gaps += found - previous - 1;
    previous = found;
    cursor = found + 1;
  }
  return first * 3 + gaps * 2 + (previous - first + 1) + (candidate.length - query.length) * 0.01;
};

/**
 * The items whose `searchValue` matches what's typed after the @, best first: an empty query keeps them all in order;
 * case doesn't matter; the query as a whole word piece ("pric" in "Pricing") beats its letters spread out ("prc"),
 * earlier beats later and shorter beats longer; ties keep the order given.
 */
export const fuzzyFilter = <Item extends MentionItem<unknown>>(
  query: string,
  items: ReadonlyArray<Item>,
): ReadonlyArray<Item> => {
  const wanted = query.trim().toLowerCase();
  if (wanted === "") return items.slice();
  const matches: Array<{ readonly item: Item; readonly score: number; readonly at: number }> = [];
  items.forEach((item, at) => {
    const candidate = item.searchValue.toLowerCase();
    const direct = candidate.indexOf(wanted);
    if (direct !== -1) {
      matches.push({ item, score: direct * 2 + (candidate.length - wanted.length) * 0.01, at });
      return;
    }
    const spread = subsequenceScore(wanted, candidate);
    // Letters spread out always rank after the query found whole.
    if (spread !== null) matches.push({ item, score: 100 + spread, at });
  });
  return matches.toSorted((a, b) => a.score - b.score || a.at - b.at).map((match) => match.item);
};
