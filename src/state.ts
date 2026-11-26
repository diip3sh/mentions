import type { MentionItem } from "./segments.ts";
import type { MentionRange } from "./textarea.ts";
import { followEdit } from "./textarea.ts";

// Keeping an app's mentions in step with its text (new here; fude keeps them inside its editor). Pure functions over
// plain values, so the state can live in React, a store, or anywhere else.

/**
 * Mentions together with the text they were placed in. An app's draft is often set from places other than the field
 * (a prefill, a queued message brought back to edit, clearing after a send), and mentions are positions in one
 * particular text, so they're kept with it. A `MentionChange` (what `insertMention` returns) is one already.
 */
export type MentionState<Item extends MentionItem = MentionItem> = {
  readonly text: string;
  readonly mentions: ReadonlyArray<MentionRange<Item>>;
};

/** The state for no text. */
export const EMPTY_MENTIONS: MentionState<never> = { text: "", mentions: [] };

/**
 * The mentions for `text`: the state's own when it's their text (the same array), else moved onto it with
 * `followEdit`, whoever changed it.
 */
export const mentionsFor = <Item extends MentionItem>(
  state: MentionState<Item>,
  text: string,
): ReadonlyArray<MentionRange<Item>> =>
  state.text === text ? state.mentions : followEdit(state.text, text, state.mentions);

/**
 * The mentions each recent text had, newest last, so undo and redo can bring chips back: the textarea's own undo only
 * knows the letters. Look it up on an `input` event whose `inputType` starts with `"history"`.
 */
export type MentionMemory<Item extends MentionItem = MentionItem> = ReadonlyMap<
  string,
  ReadonlyArray<MentionRange<Item>>
>;

/** How many texts `remember` keeps by default. */
export const MEMORY_LIMIT = 100;

/** The memory with `text`'s mentions as its newest entry; past `limit` texts, the oldest go. */
export const remember = <Item extends MentionItem>(
  memory: MentionMemory<Item>,
  text: string,
  mentions: ReadonlyArray<MentionRange<Item>>,
  limit = MEMORY_LIMIT,
): MentionMemory<Item> => {
  const next = new Map(memory);
  // Deleted first, so a text seen again moves to the newest end.
  next.delete(text);
  next.set(text, mentions);
  for (const oldest of next.keys()) {
    if (next.size <= limit) break;
    next.delete(oldest);
  }
  return next;
};

/** The mentions remembered for `text`, only those that still read as their label in it, or undefined. */
export const recall = <Item extends MentionItem>(
  memory: MentionMemory<Item>,
  text: string,
): ReadonlyArray<MentionRange<Item>> | undefined => {
  const mentions = memory.get(text);
  return mentions === undefined ? undefined : followEdit(text, text, mentions);
};
