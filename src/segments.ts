// The value model (adapted from fude's types.ts, get-plain-text.ts and segments-equal.ts; see NOTICE): a message as
// pieces, plain text or a mention. Data only, no React: how a mention is drawn (its chip, its glyph) is the app's.

/**
 * Something a message can mention: a page, a section, a canvas design, a catalog entry…
 *
 * The other types and functions are generic over the item (`MentionRange<Item>`, `Segment<Item>`), so an app's own
 * item type comes back out of them as it went in: with `MentionItemWith<Reference>`, `item.data` is a `Reference`.
 */
export type MentionItem<Data = unknown> = {
  /** Unique among the items offered: a second mention of the same thing has the same id. */
  readonly id: string;
  /** What the message says for it, after the @ ("Pricing", "Hero 05"). */
  readonly label: string;
  /** What the menu's filter matches against (the label, often with more words: "Hero 05 hero-05 section"). */
  readonly searchValue: string;
  /** What kind of thing it is ("page", "section", "design"…), for the app to group and draw it. */
  readonly kind?: string;
  /** Whatever the app needs to act on it when the message is sent (an id, a slug, a frame). */
  readonly data?: Data;
};

/** An item whose `data` is always there: use it as the item type, and code reading `item.data` needs no check. */
export type MentionItemWith<Data> = MentionItem<Data> & { readonly data: Data };

export type TextSegment = { readonly type: "text"; readonly value: string };
export type MentionSegment<Item extends MentionItem = MentionItem> = { readonly type: "mention"; readonly item: Item };
export type Segment<Item extends MentionItem = MentionItem> = TextSegment | MentionSegment<Item>;

/** A message as plain text, each mention as `@` and its label ("fix @Pricing on mobile"). */
export const getPlainText = <Item extends MentionItem>(segments: ReadonlyArray<Segment<Item>>): string =>
  segments.map((segment) => (segment.type === "text" ? segment.value : `@${segment.item.label}`)).join("");

/** Whether two messages are the same: the same pieces in order, text by its words and a mention by its item's id. */
export const segmentsEqual = <Item extends MentionItem>(
  a: ReadonlyArray<Segment<Item>>,
  b: ReadonlyArray<Segment<Item>>,
): boolean =>
  a.length === b.length &&
  a.every((segment, at) => {
    const other = b[at];
    if (other === undefined || other.type !== segment.type) return false;
    return segment.type === "text"
      ? segment.value === (other as TextSegment).value
      : segment.item.id === (other as MentionSegment<Item>).item.id;
  });

/** The mentioned items, each once, in the order they first appear. */
export const mentionedItems = <Item extends MentionItem>(
  segments: ReadonlyArray<Segment<Item>>,
): ReadonlyArray<Item> => {
  const seen = new Set<string>();
  const items: Array<Item> = [];
  for (const segment of segments) {
    if (segment.type !== "mention" || seen.has(segment.item.id)) continue;
    seen.add(segment.item.id);
    items.push(segment.item);
  }
  return items;
};
