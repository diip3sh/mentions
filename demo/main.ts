import {
  expandSelection,
  followEdit,
  fromSegments,
  fuzzyFilter,
  getPlainText,
  insertMention,
  mentionAt,
  mentionQueryAt,
  segmentsOf,
  snapCaret,
} from "../src/index.ts";
import type { MentionChange, MentionItem, MentionRange } from "../src/index.ts";

// A plain textarea wired to the package the way an app would: every change goes through the browser's own editing
// commands (so Cmd+Z works), the mentions follow along in `onInput`, and a mirror behind the textarea draws the chips.

const items: ReadonlyArray<MentionItem> = [
  { id: "page:home", label: "Home", searchValue: "Home page index", kind: "page" },
  { id: "page:pricing", label: "Pricing", searchValue: "Pricing page", kind: "page" },
  { id: "section:table", label: "Pricing table", searchValue: "Pricing table section", kind: "section" },
  { id: "section:hero", label: "Hero 05", searchValue: "Hero 05 hero-05 section", kind: "section" },
  { id: "design:mobile", label: "Mobile nav", searchValue: "Mobile nav design", kind: "design" },
];

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const input = element<HTMLTextAreaElement>("input");
const mirror = element<HTMLDivElement>("mirror");
const menu = element<HTMLUListElement>("menu");
const output = element<HTMLPreElement>("output");

let text = "";
let mentions: ReadonlyArray<MentionRange> = [];
// A pick about to be written: when its text arrives in `onInput`, its mentions are taken as they are.
let expected: MentionChange | undefined;
// The mentions each recent text had, so undo and redo bring chips back with their text.
const history = new Map<string, ReadonlyArray<MentionRange>>();
let options: ReadonlyArray<MentionItem> = [];
let active = 0;
let lastArrow: "start" | "end" | "nearest" = "nearest";
let pointerDown = false;

const remember = () => {
  history.delete(text);
  history.set(text, mentions);
  if (history.size > 200) history.delete(history.keys().next().value!);
};

const render = () => {
  mirror.replaceChildren();
  for (const segment of segmentsOf(text, mentions)) {
    if (segment.type === "text") mirror.append(segment.value);
    else mirror.append(Object.assign(document.createElement("mark"), { textContent: `@${segment.item.label}` }));
  }
  // A trailing newline needs something after it, or the mirror is a line shorter than the textarea.
  mirror.append("​");
  mirror.scrollTop = input.scrollTop;
};

const renderMenu = () => {
  menu.hidden = options.length === 0;
  menu.replaceChildren(
    ...options.map((item, at) => {
      const row = document.createElement("li");
      row.role = "option";
      row.ariaSelected = String(at === active);
      row.append(item.label, Object.assign(document.createElement("small"), { textContent: item.kind ?? "" }));
      row.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        pick(item);
      });
      return row;
    }),
  );
};

const updateMenu = () => {
  const collapsed = input.selectionStart === input.selectionEnd;
  const query = collapsed ? mentionQueryAt(text, input.selectionStart, mentions) : undefined;
  options = query === undefined ? [] : fuzzyFilter(query.query, items);
  active = 0;
  renderMenu();
};

/** Replaces `[start, end)` through the browser's editing, so it goes on the undo stack and fires `input`. */
const write = (start: number, end: number, insert: string) => {
  input.focus();
  input.setSelectionRange(start, end);
  const done = insert === "" ? document.execCommand("delete") : document.execCommand("insertText", false, insert);
  if (!done) {
    input.setRangeText(insert, start, end, "end");
    onInput();
  }
};

const onInput = (event?: Event) => {
  const value = input.value;
  const undoing = event instanceof InputEvent && event.inputType.startsWith("history");
  const remembered = undoing ? history.get(value) : undefined;
  mentions =
    expected?.text === value ? expected.mentions
    : remembered !== undefined ? followEdit(value, value, remembered)
    : followEdit(text, value, mentions);
  expected = undefined;
  text = value;
  remember();
  render();
  // While an input method is composing (Japanese, Chinese…), the letters aren't final yet: no menu until it's done.
  if (event instanceof InputEvent && event.isComposing) return;
  updateMenu();
};

const pick = (item: MentionItem) => {
  const query = mentionQueryAt(text, input.selectionStart, mentions);
  if (query === undefined) return;
  const change = insertMention(text, mentions, query, item);
  expected = change;
  const tail = text.length - query.end;
  write(query.start, query.end, change.text.slice(query.start, change.text.length - tail));
  input.setSelectionRange(change.caret, change.caret);
  options = [];
  renderMenu();
};

input.addEventListener("input", onInput);
input.addEventListener("compositionend", updateMenu);
input.addEventListener("scroll", () => (mirror.scrollTop = input.scrollTop));
input.addEventListener("blur", () => {
  options = [];
  renderMenu();
});

input.addEventListener("keydown", (event) => {
  // `selectionchange` arrives a little later, so a quick Shift+Arrow then Backspace could still cut a chip.
  fixSelection();
  if (options.length > 0 && !event.isComposing) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      active = (active + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length;
      return renderMenu();
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      return pick(options[active]!);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      options = [];
      return renderMenu();
    }
  }
  lastArrow = event.key === "ArrowLeft" ? "start" : event.key === "ArrowRight" ? "end" : "nearest";
  const collapsed = input.selectionStart === input.selectionEnd;
  if (!collapsed || event.metaKey || event.altKey || event.ctrlKey) return;
  const direction = event.key === "Backspace" ? "before" : event.key === "Delete" ? "after" : undefined;
  const mention = direction && mentionAt(mentions, input.selectionStart, direction);
  if (mention === undefined) return;
  event.preventDefault();
  write(mention.start, mention.end, "");
});

// Keep the caret out of chips and selections from cutting them; while the pointer drags, wait for it to let go.
function fixSelection() {
  if (document.activeElement !== input || pointerDown) return;
  const { selectionStart: start, selectionEnd: end, selectionDirection: direction } = input;
  if (start === end) {
    const caret = snapCaret(mentions, start, lastArrow);
    if (caret !== start) input.setSelectionRange(caret, caret);
  } else {
    const wide = expandSelection(mentions, start, end);
    if (wide.start !== start || wide.end !== end) input.setSelectionRange(wide.start, wide.end, direction);
  }
}
document.addEventListener("selectionchange", fixSelection);
input.addEventListener("pointerdown", () => {
  pointerDown = true;
  lastArrow = "nearest";
});
document.addEventListener("pointerup", () => {
  pointerDown = false;
  fixSelection();
});

element<HTMLButtonElement>("send").addEventListener("click", () => {
  const segments = segmentsOf(text, mentions);
  output.textContent = `${getPlainText(segments)}\n\n${JSON.stringify(segments, null, 2)}`;
});

element<HTMLButtonElement>("load").addEventListener("click", () => {
  const pricing = items[1]!;
  const hero = items[3]!;
  const draft = fromSegments([
    { type: "text", value: "Make " },
    { type: "mention", item: hero },
    { type: "text", value: " match " },
    { type: "mention", item: pricing },
    { type: "text", value: " on mobile." },
  ]);
  expected = draft;
  write(0, input.value.length, draft.text);
  input.setSelectionRange(draft.caret, draft.caret);
});

// For checking the demo from a browser's console or an automated run.
Object.assign(window, { mentionsDemo: { state: () => ({ text, mentions }) } });
render();
