export type { MentionItem, MentionSegment, Segment, TextSegment } from "./segments.ts";
export { getPlainText, mentionedItems, segmentsEqual } from "./segments.ts";
export { fuzzyFilter } from "./fuzzyFilter.ts";
export type { MentionChange, MentionQuery, MentionRange } from "./textarea.ts";
export {
  followEdit,
  insertMention,
  MAX_QUERY_LENGTH,
  mentionAt,
  mentionQueryAt,
  removeMention,
  segmentsOf,
} from "./textarea.ts";
