export type { MentionItem, MentionItemWith, MentionSegment, Segment, TextSegment } from "./segments.ts";
export { getPlainText, mentionedItems, segmentsEqual } from "./segments.ts";
export { fuzzyFilter } from "./fuzzyFilter.ts";
export type { MentionMemory, MentionState } from "./state.ts";
export { EMPTY_MENTIONS, MEMORY_LIMIT, mentionsFor, recall, remember } from "./state.ts";
export type { MentionChange, MentionEdit, MentionQuery, MentionRange, TextEdit } from "./textarea.ts";
export {
  expandSelection,
  findMentions,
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
