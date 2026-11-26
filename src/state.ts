import type { MentionRange } from "./textarea.ts";
import { followEdit } from "./textarea.ts";

// Keeping an app's mentions in step with its text (new here; fude keeps them inside its editor). Pure functions over
// plain values, so the state can live in React, a store, or anywhere else.

/**
 * Mentions together with the text they were placed in. An app's draft is often set from places other than the field
 * (a prefill, a queued message brought back to edit, clearing after a send), and mentions are positions in one
 * particular text, so they're kept with it. A `MentionChange` (what `insertMention` returns) is one already.
 */
export type MentionState<Data = unknown> = {
  readonly text: string;
  readonly mentions: ReadonlyArray<MentionRange<Data>>;
};

/** The state for no text. */
export const EMPTY_MENTIONS: MentionState<never> = { text: "", mentions: [] };

/**
 * The mentions for `text`: the state's own when it's their text (the same array), else moved onto it with
 * `followEdit`, whoever changed it.
 */
export const mentionsFor = <Data>(state: MentionState<Data>, text: string): ReadonlyArray<MentionRange<Data>> =>
  state.text === text ? state.mentions : followEdit(state.text, text, state.mentions);
