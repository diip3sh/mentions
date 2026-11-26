# @diip3sh/mentions

@ mentions for a chat box that stays a plain `<textarea>`. Typing `@` opens your menu; picking an item writes `@Label`
into the text; that mention stays whole while the text around it is edited, Backspace removes it in one piece, and on
send you get the message as pieces (text and mentions).

Logic only: pure functions, no React, no DOM, no dependencies. You draw the menu and the chips (for example in a copy
of the text laid over the textarea); this package tells you where they are. Positions are UTF-16 indexes, the same as
`selectionStart`.

## API

- `mentionQueryAt(text, caret, mentions)`: the `@query` being typed at the caret (`{ start, end, query }`), or
  `undefined`. The `@` must start the text or follow whitespace (so `me@example.com` isn't one), the query stays on one
  line, doesn't start with a space, and is at most `MAX_QUERY_LENGTH` (40) long; it can contain spaces.
- `fuzzyFilter(query, items)`: the menu's items, best match first.
- `insertMention(text, mentions, query, item)`: replaces `@query` with `@Label ` and returns
  `{ text, mentions, caret }`.
- `followEdit(before, after, mentions)`: after any other change to the text (typing, paste, cut, undo), the mentions
  that survived it, moved along. A mention the edit touched is dropped and its text stays as plain text.
- `mentionAt(mentions, caret, "before" | "after" | "inside")`: the mention Backspace or Delete should remove, or the
  one the caret is inside (to move the caret out).
- `removeMention(text, mentions, mention)`: removes it as one piece and returns `{ text, mentions, caret }`.
- `segmentsOf(text, mentions)`: the text as `Segment[]`, to draw chips and to send. `getPlainText`, `segmentsEqual`
  and `mentionedItems` work on those pieces.

A mention in the text is `{ start, end, item }`, where `text.slice(start, end) === "@" + item.label`; an item is
`{ id, label, searchValue, kind?, data? }`.

## Example

```ts
import { followEdit, fuzzyFilter, insertMention, mentionAt, mentionQueryAt, removeMention, segmentsOf }
  from "@diip3sh/mentions";
import type { MentionChange, MentionItem, MentionRange } from "@diip3sh/mentions";

// `items`, `showMenu` and `post` are the app's.
let text = "";
let mentions: ReadonlyArray<MentionRange> = [];

// On every input event: keep the mentions in step, then see whether a query is open.
const onInput = (textarea: HTMLTextAreaElement) => {
  mentions = followEdit(text, textarea.value, mentions);
  text = textarea.value;
  const query = mentionQueryAt(text, textarea.selectionStart, mentions);
  showMenu(query && fuzzyFilter(query.query, items));
};

// Writes a change into the textarea. (Writing it this way skips the browser's undo history; an app that wants
// Cmd+Z to step over picks and removals can write the changed range with `document.execCommand("insertText")`.)
const apply = (textarea: HTMLTextAreaElement, change: MentionChange) => {
  textarea.setRangeText(change.text, 0, textarea.value.length);
  textarea.setSelectionRange(change.caret, change.caret);
  return change;
};

// When an item is picked from the menu.
const pick = (textarea: HTMLTextAreaElement, item: MentionItem) => {
  const query = mentionQueryAt(text, textarea.selectionStart, mentions);
  if (query === undefined) return;
  ({ text, mentions } = apply(textarea, insertMention(text, mentions, query, item)));
};

// Backspace with nothing selected, right after a mention.
const onBackspace = (textarea: HTMLTextAreaElement, event: KeyboardEvent) => {
  const mention = mentionAt(mentions, textarea.selectionStart, "before");
  if (mention === undefined || textarea.selectionStart !== textarea.selectionEnd) return;
  event.preventDefault();
  ({ text, mentions } = apply(textarea, removeMention(text, mentions, mention)));
};

// On send: the message as pieces.
const send = () => post(segmentsOf(text, mentions));
```

Undo brings back text, not mentions: if Backspace removed `@Pricing`, Cmd+Z restores the letters `@Pricing` as plain
text (and `followEdit` keeps the other mentions in place). An app that wants chips back on undo can keep its own
snapshots of `{ text, mentions }` keyed by text.

## Credit

The segment model (`MentionItem`, `Segment`, `getPlainText`, `segmentsEqual`, `mentionedItems`) and `fuzzyFilter` are
adapted from [fude](https://github.com/tigerabrodi/fude) by Tiger Abrodi, under the MIT License; see `NOTICE`. The
textarea functions are new here, since fude edits a `contentEditable` instead.
