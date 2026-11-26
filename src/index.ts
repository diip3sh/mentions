export type { MentionItem, MentionSegment, Segment, TextSegment } from "./segments.ts";
export { getPlainText, mentionedItems, segmentsEqual } from "./segments.ts";
export { fuzzyFilter } from "./fuzzyFilter.ts";
export type { MentionState } from "./state.ts";
export { EMPTY_MENTIONS, mentionsFor } from "./state.ts";
export type { MentionChange, MentionQuery, MentionRange } from "./textarea.ts";
export {
  expandSelection,
  followEdit,
  fromSegments,
  insertMention,
  MAX_QUERY_LENGTH,
  mentionAt,
  mentionQueryAt,
  removeMention,
  segmentsOf,
  snapCaret,
} from "./textarea.ts";
