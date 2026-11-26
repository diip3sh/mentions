# @diip3sh/mentions

@ mentions for a chat box that stays a plain `<textarea>`. Typing `@` opens your menu; picking an item writes `@Label`
into the text; that mention stays whole while the text around it is edited, Backspace removes it in one piece, and on
send you get the message as pieces (text and mentions).

Logic only: pure functions, no React, no DOM, no dependencies. You draw the menu and the chips (for example in a copy
of the text laid behind the textarea); this package tells you where they are. Positions are UTF-16 indexes, the same as
`selectionStart`.

`pnpm demo` opens a working page (`demo/`): a textarea, its chips and a menu wired up the way an app would. Its
`main.ts` is the full example, type-checked with the package.

## API

A mention in the text is `{ start, end, item }`, where `text.slice(start, end) === "@" + item.label`; an item is
`{ id, label, searchValue, kind?, data? }`. The types are generic over the item (`MentionRange<Item>`, `Segment<Item>`,
`MentionState<Item>`…), so an app's item type comes back out as it went in. For items that always carry their data,
use `MentionItemWith<Data>`: `data` is required, and code reading `item.data` needs no check.

Typing and picking:

- `mentionQueryAt(text, caret, mentions)`: the `@query` being typed at the caret (`{ start, end, query }`), or
  `undefined`. The `@` must start the text or follow whitespace (so `me@example.com` isn't one), the query stays on one
  line, doesn't start with a space, and is at most `MAX_QUERY_LENGTH` (40) long; it can contain spaces.
- `fuzzyFilter(query, items)`: the menu's items, best match first.
- `insertMention(text, mentions, query, item)`: replaces `@query` with `@Label ` and returns
  `{ text, mentions, caret, edit }`. `edit` is `{ start, end, insert }`: the range of the old text to replace and what
  goes there, to write into the field with `document.execCommand` so the browser's undo keeps working.

Editing:

- `followEdit(before, after, mentions)`: after any other change to the text (typing, paste, cut, undo), the mentions
  that survived it, moved along. A mention the edit touched is dropped and its text stays as plain text.
- `mentionAt(mentions, caret, "before" | "after" | "inside")`: the mention Backspace or Delete should remove, or the
  one the caret is inside.
- `removeMention(text, mentions, mention)`: removes it as one piece and returns `{ text, mentions, caret, edit }`.
- `expandSelection(mentions, start, end)`: the selection widened so it doesn't cut a mention, so deleting, cutting or
  typing over it never leaves half a mention (`@Pri`) behind.
- `snapCaret(mentions, caret, "start" | "end" | "nearest")`: where the caret goes when it lands inside a mention
  (ArrowLeft, ArrowRight, a click).

Keeping state:

- `MentionState` is `{ text, mentions }`: mentions kept with the text they were placed in (a `MentionChange` is one).
  `EMPTY_MENTIONS` is the state for no text.
- `mentionsFor(state, text)`: the mentions for whatever the text is now. The same array while it's the state's own
  text, else moved onto it with `followEdit`, so a draft set outside the field (a prefill, a queued message brought
  back, clearing after a send) keeps its mentions where they still read.
- `remember(memory, text, mentions, limit?)` and `recall(memory, text)`: a `MentionMemory` of the mentions each recent
  text had (the newest `MEMORY_LIMIT`, 100, by default), so undo and redo bring chips back with their text.

Sending and loading:

- `segmentsOf(text, mentions)`: the text as `Segment[]`, to draw chips and to send.
- `fromSegments(segments)`: the other way, `{ text, mentions, caret }` from pieces, to load a saved draft or a sent
  message back into the textarea.
- `findMentions(text, items)`: the mentions of known items in plain text, for when only the words were kept (a queued
  message, a stored chat, "try again"). Each `@label` at the start or after whitespace, ending where a word ends; the
  longest label wins where one starts another (`@Pricing table` over `@Pricing`).
- `getPlainText`, `segmentsEqual` and `mentionedItems` work on pieces.

## Example

The core of `demo/main.ts`; `items`, `write`, `showMenu` and `post` are the app's (`write` replaces a range of the
textarea through `document.execCommand`, so the change goes on the browser's undo stack and fires `input`).

```ts
import {
  EMPTY_MENTIONS,
  fuzzyFilter,
  insertMention,
  mentionAt,
  mentionQueryAt,
  mentionsFor,
  segmentsOf,
} from "@diip3sh/mentions";
import type { MentionChange, MentionItem, MentionState } from "@diip3sh/mentions";

let state: MentionState = EMPTY_MENTIONS;
let expected: MentionChange | undefined;

// Every change to the textarea: keep the mentions in step, then see whether a query is open.
textarea.addEventListener("input", () => {
  const value = textarea.value;
  state = expected?.text === value ? expected : { text: value, mentions: mentionsFor(state, value) };
  expected = undefined;
  const query = mentionQueryAt(state.text, textarea.selectionStart, state.mentions);
  showMenu(query && fuzzyFilter(query.query, items));
});

// An item picked from the menu: write it, and tell the input handler which mentions the new text has.
const pick = (item: MentionItem) => {
  const query = mentionQueryAt(state.text, textarea.selectionStart, state.mentions);
  if (query === undefined) return;
  expected = insertMention(state.text, state.mentions, query, item);
  write(expected.edit.start, expected.edit.end, expected.edit.insert);
  textarea.setSelectionRange(expected.caret, expected.caret);
};

// Backspace right after a mention deletes all of it; the input handler then drops it.
textarea.addEventListener("keydown", (event) => {
  const mention = event.key === "Backspace" ? mentionAt(state.mentions, textarea.selectionStart, "before") : undefined;
  if (mention === undefined || textarea.selectionStart !== textarea.selectionEnd) return;
  event.preventDefault();
  write(mention.start, mention.end, "");
});

// The draft set from outside the field (a template button): its mentions follow it the next time they're read.
const prefill = (words: string) => {
  textarea.value = `${words} ${textarea.value}`;
  state = { text: textarea.value, mentions: mentionsFor(state, textarea.value) };
};

const send = () => post(segmentsOf(state.text, state.mentions));
```

## Things the app decides

- **Selection and caret.** Run `expandSelection` and `snapCaret` on `selectionchange`, and once more at the start of
  `keydown`: Chrome can deliver `selectionchange` after the next key, so a quick Shift+Arrow then Backspace would
  otherwise still cut a chip. While the pointer is dragging, wait for `pointerup`.
- **Undo.** `followEdit` brings back text, not chips: Cmd+Z after removing `@Pricing` restores the letters as plain
  text. To bring the chip back too, `remember` each text's mentions after every change and, on an `input` event whose
  `inputType` starts with `"history"`, use `recall(memory, value)` when it finds any:

  ```ts
  const undoing = event.inputType.startsWith("history");
  const mentions = (undoing ? recall(memory, value) : undefined) ?? mentionsFor(state, value);
  memory = remember(memory, value, mentions);
  ```
- **Copy and paste.** A copied chip pastes as plain `@Label` text, not a mention.
- **Input methods.** While an input method is composing (Japanese, Chinese, Korean), the letters typed after an `@`
  aren't final: keep following edits, but don't update the menu until `compositionend`.

## Using it

```sh
pnpm add @diip3sh/mentions
```

The package ships its TypeScript sources (`"exports": { ".": "./src/index.ts" }`), not built JavaScript, so the app's
bundler compiles them. That works as is in a Vite app whose `tsconfig` allows `.ts` imports
(`allowImportingTsExtensions`); in Next.js, add it to `transpilePackages`. Plain Node can't import it from
`node_modules`.

## Credit

The segment model (`MentionItem`, `Segment`, `getPlainText`, `segmentsEqual`, `mentionedItems`) and `fuzzyFilter` are
adapted from [fude](https://github.com/tigerabrodi/fude) by Tiger Abrodi, under the MIT License; see `NOTICE`. The
textarea functions are new here, since fude edits a `contentEditable` instead. This package is MIT too; see `LICENSE`.
