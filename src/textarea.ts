import type { MentionItem, Segment } from "./segments.ts";

// Mentions in a plain <textarea> (new here; fude edits a contentEditable instead). The textarea holds only text, so the
// app keeps the mentions beside it as ranges and runs every change through these functions. Positions are UTF-16
// indexes, the same as `selectionStart`, so an emoji counts as two.

/** A mention placed in the text: `text.slice(start, end)` reads `"@" + item.label`. */
export type MentionRange<Item extends MentionItem = MentionItem> = {
  readonly start: number;
  readonly end: number;
  readonly item: Item;
};

/** The `@query` being typed: `start` is the `@`, `end` the caret, `query` what's between. */
export type MentionQuery = { readonly start: number; readonly end: number; readonly query: string };

/** The text and its mentions after a change, and where the caret goes. */
export type MentionChange<Item extends MentionItem = MentionItem> = {
  readonly text: string;
  readonly mentions: ReadonlyArray<MentionRange<Item>>;
  readonly caret: number;
};

/** One replacement of the old text: `[start, end)` becomes `insert`. */
export type TextEdit = { readonly start: number; readonly end: number; readonly insert: string };

/**
 * A change, and the edit that makes it from the old text: what to write into the field through the browser's own
 * editing (`document.execCommand("insertText")` over `[start, end)`, or `"delete"` when `insert` is empty), so the
 * change goes on the undo stack. Writing `text` as the field's whole value would work too, but clears the undo stack.
 */
export type MentionEdit<Item extends MentionItem = MentionItem> = MentionChange<Item> & { readonly edit: TextEdit };

/** How long the query after an `@` may get before the menu stops following it (long enough for "Pricing table"). */
export const MAX_QUERY_LENGTH = 40;

const reads = <Item extends MentionItem>(text: string, mention: MentionRange<Item>): boolean =>
  text.slice(mention.start, mention.end) === `@${mention.item.label}`;

const byStart = <Item extends MentionItem>(
  mentions: ReadonlyArray<MentionRange<Item>>,
): ReadonlyArray<MentionRange<Item>> =>
  mentions.toSorted((a, b) => a.start - b.start);

const shifted = <Item extends MentionItem>(mention: MentionRange<Item>, by: number): MentionRange<Item> =>
  by === 0 ? mention : { ...mention, start: mention.start + by, end: mention.end + by };

/**
 * The `@query` being typed at the caret, or undefined. The `@` starts the text or follows whitespace (so an email
 * address doesn't open the menu), isn't part of a mention, and the query after it is on one line, doesn't start with
 * a space and is at most `MAX_QUERY_LENGTH` long. Pass the caret only when nothing is selected.
 */
export const mentionQueryAt = <Item extends MentionItem>(
  text: string,
  caret: number,
  mentions: ReadonlyArray<MentionRange<Item>>,
): MentionQuery | undefined => {
  const inMention = (at: number): boolean => mentions.some((mention) => mention.start <= at && at < mention.end);
  for (let at = caret - 1; at >= 0 && caret - at - 1 <= MAX_QUERY_LENGTH; at--) {
    const char = text[at];
    // Walking back into a mention or onto another line means the caret isn't in a query.
    if (char === "\n" || inMention(at)) return undefined;
    if (char !== "@") continue;
    const before = text[at - 1];
    if (before !== undefined && !/\s/.test(before)) return undefined;
    const query = text.slice(at + 1, caret);
    if (/^\s/.test(query)) return undefined;
    return { start: at, end: caret, query };
  }
  return undefined;
};

/**
 * Picks `item` for the query: `@query` becomes `@Label` and a space (unless one already follows), the mentions after
 * it move along, and the caret lands after the space.
 */
export const insertMention = <Item extends MentionItem>(
  text: string,
  mentions: ReadonlyArray<MentionRange<Item>>,
  query: MentionQuery,
  item: Item,
): MentionEdit<Item> => {
  const written = `@${item.label}`;
  const space = text[query.end] === " " ? "" : " ";
  const by = written.length + space.length - (query.end - query.start);
  const next: Array<MentionRange<Item>> = [];
  for (const mention of mentions) {
    if (mention.end <= query.start) next.push(mention);
    else if (mention.start >= query.end) next.push(shifted(mention, by));
  }
  next.push({ start: query.start, end: query.start + written.length, item });
  const edit = { start: query.start, end: query.end, insert: written + space };
  return {
    text: text.slice(0, edit.start) + edit.insert + text.slice(edit.end),
    mentions: byStart(next),
    caret: query.start + written.length + 1,
    edit,
  };
};

/**
 * The mentions after any edit to the text (typing, paste, cut, undo, autocorrect): the ones the edit didn't touch,
 * moved by its length; one it changed or cut into is dropped, and its text stays as plain text.
 *
 * The edit is found as what's left between the common start and the common end of the two texts. When that's ambiguous
 * (typing `@` right before "@Pricing" could be the first or the second `@`), the reading that keeps the most mentions
 * whole wins, then the later one.
 */
export const followEdit = <Item extends MentionItem>(
  before: string,
  after: string,
  mentions: ReadonlyArray<MentionRange<Item>>,
): ReadonlyArray<MentionRange<Item>> => {
  if (before === after) return byStart(mentions.filter((mention) => reads(after, mention)));
  const shorter = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < shorter && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < shorter && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;

  // Each split keeps `before[0, at)` and the last `min(suffix, shorter - at)` characters; between them is the edit.
  const split = (at: number) => ({ at, end: before.length - Math.min(suffix, shorter - at) });
  const untouched = (mention: MentionRange<Item>, edit: { at: number; end: number }) =>
    mention.end <= edit.at || mention.start >= edit.end;
  let best = split(prefix);
  let bestKept = mentions.filter((mention) => untouched(mention, best)).length;
  for (let at = prefix - 1; at >= Math.min(prefix, shorter - suffix) && bestKept < mentions.length; at--) {
    const candidate = split(at);
    const kept = mentions.filter((mention) => untouched(mention, candidate)).length;
    if (kept > bestKept) [best, bestKept] = [candidate, kept];
  }

  const by = after.length - before.length;
  const next: Array<MentionRange<Item>> = [];
  for (const mention of mentions) {
    const moved = mention.end <= best.at ? mention : mention.start >= best.end ? shifted(mention, by) : undefined;
    if (moved !== undefined && reads(after, moved)) next.push(moved);
  }
  return byStart(next);
};

/**
 * The mention at the caret: `"before"` ends right at it (what Backspace removes), `"after"` starts right at it (what
 * Delete removes), `"inside"` has the caret strictly within it (move the caret to an edge).
 */
export const mentionAt = <Item extends MentionItem>(
  mentions: ReadonlyArray<MentionRange<Item>>,
  caret: number,
  direction: "before" | "after" | "inside",
): MentionRange<Item> | undefined =>
  mentions.find((mention) =>
    direction === "before" ? mention.end === caret
    : direction === "after" ? mention.start === caret
    : mention.start < caret && caret < mention.end,
  );

/** Removes a mention as one piece: its text goes, the mentions after it move back, the caret lands where it was. */
export const removeMention = <Item extends MentionItem>(
  text: string,
  mentions: ReadonlyArray<MentionRange<Item>>,
  mention: MentionRange<Item>,
): MentionEdit<Item> => {
  const by = mention.start - mention.end;
  const next: Array<MentionRange<Item>> = [];
  for (const other of mentions) {
    if (other.end <= mention.start) next.push(other);
    else if (other.start >= mention.end) next.push(shifted(other, by));
  }
  const rest = text.slice(0, mention.start) + text.slice(mention.end);
  const edit = { start: mention.start, end: mention.end, insert: "" };
  return { text: rest, mentions: byStart(next), caret: mention.start, edit };
};

/**
 * A selection widened so it doesn't cut a mention: an edge inside one moves out to that mention's edge, so deleting,
 * cutting or typing over it takes whole mentions. A collapsed selection (a caret) is left as it is; see `snapCaret`.
 */
export const expandSelection = <Item extends MentionItem>(
  mentions: ReadonlyArray<MentionRange<Item>>,
  start: number,
  end: number,
): { readonly start: number; readonly end: number } => {
  if (start === end) return { start, end };
  let from = start;
  let to = end;
  for (const mention of mentions) {
    if (mention.start < start && start < mention.end) from = mention.start;
    if (mention.start < end && end < mention.end) to = mention.end;
  }
  return { start: from, end: to };
};

/**
 * Where the caret goes when it lands inside a mention (an arrow key, a click): to its `"start"`, its `"end"`, or the
 * `"nearest"` edge (the end on a tie). A caret outside every mention stays where it is.
 */
export const snapCaret = <Item extends MentionItem>(
  mentions: ReadonlyArray<MentionRange<Item>>,
  caret: number,
  toward: "start" | "end" | "nearest",
): number => {
  const mention = mentionAt(mentions, caret, "inside");
  if (mention === undefined) return caret;
  if (toward === "nearest") return caret - mention.start < mention.end - caret ? mention.start : mention.end;
  return toward === "start" ? mention.start : mention.end;
};

/**
 * The text and its mentions back from pieces, to load a saved draft or a sent message into the textarea: each mention
 * is written as `@label`, and the caret goes at the end. `segmentsOf` of the result gives the same pieces back.
 */
export const fromSegments = <Item extends MentionItem>(segments: ReadonlyArray<Segment<Item>>): MentionChange<Item> => {
  let text = "";
  const mentions: Array<MentionRange<Item>> = [];
  for (const segment of segments) {
    if (segment.type === "text") {
      text += segment.value;
      continue;
    }
    const written = `@${segment.item.label}`;
    mentions.push({ start: text.length, end: text.length + written.length, item: segment.item });
    text += written;
  }
  return { text, mentions, caret: text.length };
};

const WORD = /[\p{L}\p{N}_]/u;

/** Whether the character at `at` (a whole code point, so an emoji's halves aren't read alone) is part of a word. */
const wordAt = (text: string, at: number): boolean => {
  const point = text.codePointAt(at);
  return point !== undefined && WORD.test(String.fromCodePoint(point));
};

/**
 * The mentions of `items` in plain text, to bring them back where only the words were kept (a queued message, a stored
 * chat, "try again"): each `@label` that starts the text or follows whitespace, as a typed one does, and isn't followed
 * by more of a word ("@Pricingx" isn't "@Pricing"). Where labels overlap the longest wins ("@Pricing table" over
 * "@Pricing"), then the item given first. In order, never overlapping. Labels match exactly, case included.
 */
export const findMentions = <Item extends MentionItem>(
  text: string,
  items: ReadonlyArray<Item>,
): Array<MentionRange<Item>> => {
  const longestFirst = items.filter((item) => item.label !== "").toSorted((a, b) => b.label.length - a.label.length);
  const found: Array<MentionRange<Item>> = [];
  for (let at = text.indexOf("@"); at !== -1; ) {
    const before = text[at - 1];
    const item =
      before === undefined || /\s/.test(before)
        ? longestFirst.find((candidate) => {
            const end = at + 1 + candidate.label.length;
            return text.startsWith(candidate.label, at + 1) && !wordAt(text, end);
          })
        : undefined;
    if (item === undefined) {
      at = text.indexOf("@", at + 1);
      continue;
    }
    const end = at + 1 + item.label.length;
    found.push({ start: at, end, item });
    at = text.indexOf("@", end);
  }
  return found;
};

/**
 * The text as pieces in order, to draw the chips over the textarea and to send. A mention that no longer reads as its
 * label, or overlaps an earlier one, stays plain text. Empty text pieces are left out, so empty text gives `[]`.
 */
export const segmentsOf = <Item extends MentionItem>(
  text: string,
  mentions: ReadonlyArray<MentionRange<Item>>,
): Array<Segment<Item>> => {
  const segments: Array<Segment<Item>> = [];
  let cursor = 0;
  for (const mention of byStart(mentions)) {
    if (mention.start < cursor || !reads(text, mention)) continue;
    if (mention.start > cursor) segments.push({ type: "text", value: text.slice(cursor, mention.start) });
    segments.push({ type: "mention", item: mention.item });
    cursor = mention.end;
  }
  if (cursor < text.length) segments.push({ type: "text", value: text.slice(cursor) });
  return segments;
};
