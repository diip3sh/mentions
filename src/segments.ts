// The value model (adapted from fude's types.ts, get-plain-text.ts and segments-equal.ts; see NOTICE): a message as
// pieces, plain text or a mention. Data only, no React: how a mention is drawn (its chip, its glyph) is the app's.

type MentionItemFields = {
  /** Unique among the items offered: a second mention of the same thing has the same id. */
  readonly id: string;
  /** What the message says for it, after the @ ("Pricing", "Hero 05"). */
  readonly label: string;
  /** What the menu's filter matches against (the label, often with more words: "Hero 05 hero-05 section"). */
  readonly searchValue: string;
  /** What kind of thing it is ("page", "section", "design"…), for the app to group and draw it. */
  readonly kind?: string;
};

/**
 * Something a message can mention: a page, a section, a canvas design, a catalog entry… `data` is whatever the app
 * needs to act on it when the message is sent (an id, a slug, a frame). It's required when `Data` can't be undefined
 * (`MentionItem<Reference>`), so code reading it needs no check, and optional otherwise (the default, `unknown`).
 */
export type MentionItem<Data = unknown> = MentionItemFields &
  (undefined extends Data ? { readonly data?: Data } : { readonly data: Data });

export type TextSegment = { readonly type: "text"; readonly value: string };
export type MentionSegment<Data = unknown> = { readonly type: "mention"; readonly item: MentionItem<Data> };
export type Segment<Data = unknown> = TextSegment | MentionSegment<Data>;

/** A message as plain text, each mention as `@` and its label ("fix @Pricing on mobile"). */
export const getPlainText = <Data>(segments: ReadonlyArray<Segment<Data>>): string =>
  segments.map((segment) => (segment.type === "text" ? segment.value : `@${segment.item.label}`)).join("");

/** Whether two messages are the same: the same pieces in order, text by its words and a mention by its item's id. */
export const segmentsEqual = <Data>(a: ReadonlyArray<Segment<Data>>, b: ReadonlyArray<Segment<Data>>): boolean =>
  a.length === b.length &&
  a.every((segment, at) => {
    const other = b[at];
    if (other === undefined || other.type !== segment.type) return false;
    return segment.type === "text"
      ? segment.value === (other as TextSegment).value
      : segment.item.id === (other as MentionSegment<Data>).item.id;
  });

/** The mentioned items, each once, in the order they first appear. */
export const mentionedItems = <Data>(segments: ReadonlyArray<Segment<Data>>): ReadonlyArray<MentionItem<Data>> => {
  const seen = new Set<string>();
  const items: Array<MentionItem<Data>> = [];
  for (const segment of segments) {
    if (segment.type !== "mention" || seen.has(segment.item.id)) continue;
    seen.add(segment.item.id);
    items.push(segment.item);
  }
  return items;
};
