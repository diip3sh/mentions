import { describe, expect, test } from "vitest";
import type { MentionItem, Segment } from "./segments.ts";
import { getPlainText } from "./segments.ts";
import type { MentionRange } from "./textarea.ts";
import {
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

const pricing: MentionItem = { id: "page:pricing", label: "Pricing", searchValue: "Pricing page" };
const table: MentionItem = { id: "section:table", label: "Pricing table", searchValue: "Pricing table section" };
const hero: MentionItem = { id: "section:hero", label: "Hero 05", searchValue: "Hero 05 hero-05" };

/** The mention of `item` at the `occurrence`-th `@label` in `text`. */
const at = (text: string, item: MentionItem, occurrence = 0): MentionRange => {
  let start = -1;
  for (let seen = 0; seen <= occurrence; seen++) start = text.indexOf(`@${item.label}`, start + 1);
  if (start === -1) throw new Error(`no @${item.label} in ${JSON.stringify(text)}`);
  return { start, end: start + item.label.length + 1, item };
};

/** The text after replacing `[start, end)` with `insert`, as a textarea would. */
const splice = (text: string, start: number, end: number, insert: string): string =>
  text.slice(0, start) + insert + text.slice(end);

describe("mentionQueryAt", () => {
  test("an @ at the start or after whitespace starts a query", () => {
    expect(mentionQueryAt("@", 1, [])).toEqual({ start: 0, end: 1, query: "" });
    expect(mentionQueryAt("fix @pri", 8, [])).toEqual({ start: 4, end: 8, query: "pri" });
    expect(mentionQueryAt("fix\n@pri", 8, [])).toEqual({ start: 4, end: 8, query: "pri" });
    expect(mentionQueryAt("fix\t@pri", 8, [])).toEqual({ start: 4, end: 8, query: "pri" });
  });

  test("the query ends at the caret, not at the end of the text", () => {
    expect(mentionQueryAt("fix @pricing now", 8, [])).toEqual({ start: 4, end: 8, query: "pri" });
  });

  test("a query can have spaces, since labels do", () => {
    expect(mentionQueryAt("see @Pricing ta", 15, [])).toEqual({ start: 4, end: 15, query: "Pricing ta" });
  });

  test("an @ inside a word, like an email address, isn't a trigger", () => {
    expect(mentionQueryAt("mail me@example.com", 19, [])).toBeUndefined();
    expect(mentionQueryAt("me@", 3, [])).toBeUndefined();
  });

  test("the query stays on one line", () => {
    expect(mentionQueryAt("@pri\ncing", 9, [])).toBeUndefined();
  });

  test("a query doesn't start with whitespace", () => {
    expect(mentionQueryAt("@ ", 2, [])).toBeUndefined();
    expect(mentionQueryAt("a @ b", 5, [])).toBeUndefined();
  });

  test("the query is at most MAX_QUERY_LENGTH long", () => {
    const longest = `@${"a".repeat(MAX_QUERY_LENGTH)}`;
    expect(mentionQueryAt(longest, longest.length, [])?.query).toHaveLength(MAX_QUERY_LENGTH);
    expect(mentionQueryAt(`${longest}a`, longest.length + 1, [])).toBeUndefined();
  });

  test("no @ before the caret, or empty text, is no query", () => {
    expect(mentionQueryAt("", 0, [])).toBeUndefined();
    expect(mentionQueryAt("hello", 5, [])).toBeUndefined();
    expect(mentionQueryAt("@pri", 0, [])).toBeUndefined();
  });

  test("an existing mention isn't a query, with the caret after it or inside it", () => {
    const text = "see @Pricing";
    const mentions = [at(text, pricing)];
    expect(mentionQueryAt(text, text.length, mentions)).toBeUndefined();
    expect(mentionQueryAt(text, 7, mentions)).toBeUndefined();
    expect(mentionQueryAt(`${text} more`, text.length + 5, mentions)).toBeUndefined();
  });

  test("a new @ right after a mention and a space is a query", () => {
    const text = "@Pricing @he";
    expect(mentionQueryAt(text, text.length, [at(text, pricing)])).toEqual({ start: 9, end: 12, query: "he" });
  });

  test("an @ glued to the end of a mention isn't a trigger", () => {
    const text = "@Pricing@he";
    expect(mentionQueryAt(text, text.length, [at(text, pricing)])).toBeUndefined();
  });

  test("an emoji glued to the @ is like a letter (no trigger); with a space between, positions count it as two", () => {
    expect(mentionQueryAt("🎉@pri", 6, [])).toBeUndefined();
    expect(mentionQueryAt("🎉 @pri", 7, [])).toEqual({ start: 3, end: 7, query: "pri" });
  });
});

describe("insertMention", () => {
  test("replaces @query with @Label and a space, and puts the caret after the space", () => {
    const text = "fix @pri";
    const query = mentionQueryAt(text, text.length, []);
    expect(query).toBeDefined();
    const change = insertMention(text, [], query!, pricing);
    expect(change.text).toBe("fix @Pricing ");
    expect(change.mentions).toEqual([{ start: 4, end: 12, item: pricing }]);
    expect(change.caret).toBe(13);
  });

  test("doesn't add a second space when one already follows", () => {
    const text = "fix @pri on mobile";
    const change = insertMention(text, [], mentionQueryAt(text, 8, [])!, pricing);
    expect(change.text).toBe("fix @Pricing on mobile");
    expect(change.caret).toBe(13);
  });

  test("adds the space before text glued to the query", () => {
    const text = "@pri,";
    const change = insertMention(text, [], mentionQueryAt(text, 4, [])!, pricing);
    expect(change.text).toBe("@Pricing ,");
  });

  test("an empty query works (picking right after typing @)", () => {
    const change = insertMention("@", [], mentionQueryAt("@", 1, [])!, hero);
    expect(change).toEqual({
      text: "@Hero 05 ",
      mentions: [{ start: 0, end: 8, item: hero }],
      caret: 9,
      edit: { start: 0, end: 1, insert: "@Hero 05 " },
    });
  });

  test("moves the mentions after it and keeps the ones before, in order", () => {
    const text = "@Pricing and @t then @Hero 05";
    const mentions = [at(text, hero), at(text, pricing)];
    const change = insertMention(text, mentions, mentionQueryAt(text, 15, mentions)!, table);
    expect(change.text).toBe("@Pricing and @Pricing table then @Hero 05");
    expect(change.mentions.map((mention) => change.text.slice(mention.start, mention.end))).toEqual([
      "@Pricing",
      "@Pricing table",
      "@Hero 05",
    ]);
  });

  test("the same item twice is two mentions", () => {
    const first = insertMention("@", [], { start: 0, end: 1, query: "" }, pricing);
    const text = `${first.text}@`;
    const second = insertMention(text, first.mentions, mentionQueryAt(text, text.length, first.mentions)!, pricing);
    expect(second.text).toBe("@Pricing @Pricing ");
    expect(second.mentions).toEqual([
      { start: 0, end: 8, item: pricing },
      { start: 9, end: 17, item: pricing },
    ]);
  });
});

describe("followEdit", () => {
  const text = "fix @Pricing on mobile";
  const mentions = [at(text, pricing)];

  test("no change keeps every mention", () => {
    expect(followEdit(text, text, mentions)).toEqual(mentions);
  });

  test("typing before a mention moves it; typing after it doesn't", () => {
    expect(followEdit(text, `please ${text}`, mentions)).toEqual([{ start: 11, end: 19, item: pricing }]);
    expect(followEdit(text, `${text} now`, mentions)).toEqual(mentions);
  });

  test("typing right at a mention's start or end keeps it whole", () => {
    expect(followEdit(text, splice(text, 4, 4, "x"), mentions)).toEqual([{ start: 5, end: 13, item: pricing }]);
    expect(followEdit(text, splice(text, 12, 12, "s"), mentions)).toEqual(mentions);
  });

  test("deleting the characters right next to a mention keeps it", () => {
    expect(followEdit(text, splice(text, 3, 4, ""), mentions)).toEqual([{ start: 3, end: 11, item: pricing }]);
    expect(followEdit(text, splice(text, 12, 13, ""), mentions)).toEqual(mentions);
  });

  test("replacing a selection that ends at a mention's start, or starts at its end, keeps it", () => {
    expect(followEdit(text, splice(text, 0, 4, "see "), mentions)).toEqual(mentions);
    expect(followEdit(text, splice(text, 0, 4, ""), mentions)).toEqual([{ start: 0, end: 8, item: pricing }]);
    expect(followEdit(text, splice(text, 12, 22, "!"), mentions)).toEqual(mentions);
  });

  test("typing an @ right before a mention, or deleting one, keeps it", () => {
    const typed = splice(text, 4, 4, "@");
    expect(followEdit(text, typed, mentions)).toEqual([{ start: 5, end: 13, item: pricing }]);
    expect(followEdit(typed, text, [{ start: 5, end: 13, item: pricing }])).toEqual(mentions);
  });

  test("typing the label's last letter right after it keeps it", () => {
    const typed = splice(text, 12, 12, "g");
    expect(typed).toBe("fix @Pricingg on mobile");
    expect(followEdit(text, typed, mentions)).toEqual(mentions);
  });

  test("an edit inside a mention drops it and leaves its text as plain text", () => {
    expect(followEdit(text, splice(text, 8, 8, "x"), mentions)).toEqual([]);
    expect(followEdit(text, splice(text, 11, 12, ""), mentions)).toEqual([]);
    expect(followEdit(text, splice(text, 4, 5, ""), mentions)).toEqual([]);
  });

  test("a selection that cuts across a mention's edge drops it", () => {
    expect(followEdit(text, splice(text, 2, 6, ""), mentions)).toEqual([]);
    expect(followEdit(text, splice(text, 10, 15, ""), mentions)).toEqual([]);
  });

  test("pasting over a mention drops it, even when the paste is longer", () => {
    expect(followEdit(text, splice(text, 4, 12, "the pricing page"), mentions)).toEqual([]);
    expect(followEdit(text, splice(text, 0, 22, "something else"), mentions)).toEqual([]);
  });

  test("pasting the same @label over a mention keeps it", () => {
    expect(followEdit(text, splice(text, 4, 12, "@Pricing"), mentions)).toEqual(mentions);
  });

  test("pasting before one mention moves it and the ones after it", () => {
    const two = "@Pricing and @Hero 05";
    const both = [at(two, pricing), at(two, hero)];
    const pasted = splice(two, 0, 0, "a long pasted line, ");
    expect(followEdit(two, pasted, both).map((mention) => pasted.slice(mention.start, mention.end))).toEqual([
      "@Pricing",
      "@Hero 05",
    ]);
  });

  test("cutting everything drops every mention", () => {
    expect(followEdit(text, "", mentions)).toEqual([]);
  });

  test("two mentions of the same item: deleting one keeps the other", () => {
    const twice = "@Pricing @Pricing";
    const both = [at(twice, pricing, 0), at(twice, pricing, 1)];
    expect(followEdit(twice, "@Pricing ", both)).toEqual([both[0]]);
    expect(followEdit(twice, "@Pricing", both)).toHaveLength(1);
    expect(followEdit(twice, "@Pricing", both)[0]).toMatchObject({ start: 0, end: 8, item: pricing });
  });

  test("two mentions of the same item glued together: deleting one keeps the other", () => {
    const twice = "@Pricing@Pricing";
    const both = [at(twice, pricing, 0), at(twice, pricing, 1)];
    expect(followEdit(twice, "@Pricing", both)).toEqual([both[0]]);
  });

  test("typing between two mentions of the same item keeps both", () => {
    const twice = "@Pricing @Pricing";
    const both = [at(twice, pricing, 0), at(twice, pricing, 1)];
    const typed = splice(twice, 9, 9, "and ");
    expect(followEdit(twice, typed, both)).toEqual([both[0], { start: 13, end: 21, item: pricing }]);
  });

  test("undo that brings back a removed mention's text brings it back as plain text, and moves the rest", () => {
    const two = "@Pricing and @Hero 05";
    const both = [at(two, pricing), at(two, hero)];
    const removed = removeMention(two, both, both[0]!);
    expect(removed.text).toBe(" and @Hero 05");
    const undone = followEdit(removed.text, two, removed.mentions);
    expect(undone).toEqual([both[1]]);
    expect(segmentsOf(two, undone)).toEqual([
      { type: "text", value: "@Pricing and " },
      { type: "mention", item: hero },
    ]);
  });

  test("undo that puts back typed text moves the mentions back", () => {
    const typed = `please ${text}`;
    const moved = followEdit(text, typed, mentions);
    expect(followEdit(typed, text, moved)).toEqual(mentions);
  });

  test("emoji before a mention count as two positions each", () => {
    const emoji = "👍🏽 @Pricing";
    const placed = [at(emoji, pricing)];
    expect(placed[0]!.start).toBe(5);
    const typed = splice(emoji, 0, 0, "🎉");
    expect(followEdit(emoji, typed, placed)).toEqual([{ start: 7, end: 15, item: pricing }]);
    expect(followEdit(emoji, splice(emoji, 0, 4, ""), placed)).toEqual([{ start: 1, end: 9, item: pricing }]);
  });

  test("swapping one emoji for another that shares its first half keeps the mention", () => {
    const emoji = "😀@Pricing";
    expect(followEdit(emoji, "😁@Pricing", [at(emoji, pricing)])).toEqual([at(emoji, pricing)]);
  });

  test("a mention that already doesn't read as its label is dropped", () => {
    expect(followEdit("@Pricinx", "@Pricinx!", [{ start: 0, end: 8, item: pricing }])).toEqual([]);
  });

  test("empty text before and after keeps nothing", () => {
    expect(followEdit("", "", [])).toEqual([]);
    expect(followEdit("", "@", [])).toEqual([]);
  });

  test("the result is in order even when the input isn't", () => {
    const two = "@Pricing and @Hero 05";
    expect(followEdit(two, `${two}!`, [at(two, hero), at(two, pricing)])).toEqual([at(two, pricing), at(two, hero)]);
  });
});

describe("mentionAt", () => {
  const text = "a @Pricing b";
  const mentions = [at(text, pricing)];

  test("before: the mention ending at the caret, for Backspace", () => {
    expect(mentionAt(mentions, 10, "before")).toBe(mentions[0]);
    expect(mentionAt(mentions, 11, "before")).toBeUndefined();
    expect(mentionAt(mentions, 2, "before")).toBeUndefined();
  });

  test("after: the mention starting at the caret, for Delete", () => {
    expect(mentionAt(mentions, 2, "after")).toBe(mentions[0]);
    expect(mentionAt(mentions, 1, "after")).toBeUndefined();
    expect(mentionAt(mentions, 10, "after")).toBeUndefined();
  });

  test("inside: the mention the caret is strictly within, not at its edges", () => {
    expect(mentionAt(mentions, 3, "inside")).toBe(mentions[0]);
    expect(mentionAt(mentions, 9, "inside")).toBe(mentions[0]);
    expect(mentionAt(mentions, 2, "inside")).toBeUndefined();
    expect(mentionAt(mentions, 10, "inside")).toBeUndefined();
  });

  test("between two glued mentions, before and after pick different ones", () => {
    const glued = "@Pricing@Hero 05";
    const both = [at(glued, pricing), at(glued, hero)];
    expect(mentionAt(both, 8, "before")).toBe(both[0]);
    expect(mentionAt(both, 8, "after")).toBe(both[1]);
    expect(mentionAt(both, 8, "inside")).toBeUndefined();
  });

  test("no mentions finds nothing", () => {
    expect(mentionAt([], 0, "before")).toBeUndefined();
  });
});

describe("removeMention", () => {
  test("removes the mention's text in one piece and puts the caret where it started", () => {
    const text = "fix @Pricing on mobile";
    const mentions = [at(text, pricing)];
    expect(removeMention(text, mentions, mentions[0]!)).toEqual({
      text: "fix  on mobile",
      mentions: [],
      caret: 4,
      edit: { start: 4, end: 12, insert: "" },
    });
  });

  test("moves the mentions after it back and keeps the ones before", () => {
    const text = "@Hero 05 @Pricing @Pricing table";
    const mentions = [at(text, hero), at(text, pricing), at(text, table)];
    const change = removeMention(text, mentions, mentions[1]!);
    expect(change.text).toBe("@Hero 05  @Pricing table");
    expect(change.mentions).toEqual([mentions[0], { start: 10, end: 24, item: table }]);
    expect(change.caret).toBe(9);
  });

  test("of two mentions of the same item, removes only the one asked for", () => {
    const text = "@Pricing @Pricing";
    const mentions = [at(text, pricing, 0), at(text, pricing, 1)];
    const change = removeMention(text, mentions, mentions[1]!);
    expect(change).toEqual({
      text: "@Pricing ",
      mentions: [mentions[0]],
      caret: 9,
      edit: { start: 9, end: 17, insert: "" },
    });
  });

  test("works after an emoji", () => {
    const text = "🎉@Pricing!";
    const mentions = [at(text, pricing)];
    expect(removeMention(text, mentions, mentions[0]!)).toEqual({
      text: "🎉!",
      mentions: [],
      caret: 2,
      edit: { start: 2, end: 10, insert: "" },
    });
  });

  test("Backspace flow: mentionAt then removeMention", () => {
    const text = "see @Pricing";
    const mentions = [at(text, pricing)];
    const target = mentionAt(mentions, text.length, "before");
    expect(target).toBeDefined();
    expect(removeMention(text, mentions, target!)).toEqual({
      text: "see ",
      mentions: [],
      caret: 4,
      edit: { start: 4, end: 12, insert: "" },
    });
  });
});

describe("segmentsOf", () => {
  test("empty text is no pieces", () => {
    expect(segmentsOf("", [])).toEqual([]);
  });

  test("text without mentions is one text piece", () => {
    expect(segmentsOf("hello", [])).toEqual([{ type: "text", value: "hello" }]);
  });

  test("text and mentions in order, with no empty text pieces", () => {
    const text = "@Pricing vs @Hero 05";
    expect(segmentsOf(text, [at(text, hero), at(text, pricing)])).toEqual([
      { type: "mention", item: pricing },
      { type: "text", value: " vs " },
      { type: "mention", item: hero },
    ]);
  });

  test("two mentions of the same item are two pieces", () => {
    const text = "@Pricing@Pricing";
    expect(segmentsOf(text, [at(text, pricing, 0), at(text, pricing, 1)])).toEqual([
      { type: "mention", item: pricing },
      { type: "mention", item: pricing },
    ]);
  });

  test("a mention that doesn't read as its label, or overlaps another, stays text", () => {
    const misspelt = [{ start: 0, end: 8, item: pricing }];
    expect(segmentsOf("@Pricinx", misspelt)).toEqual([{ type: "text", value: "@Pricinx" }]);
    const text = "@Pricing table";
    expect(segmentsOf(text, [at(text, table), at(text, pricing)])).toEqual([{ type: "mention", item: table }]);
  });

  test("keeps emoji and newlines in the text pieces whole", () => {
    const text = "👍🏽\n@Pricing\n🎉";
    expect(segmentsOf(text, [at(text, pricing)])).toEqual([
      { type: "text", value: "👍🏽\n" },
      { type: "mention", item: pricing },
      { type: "text", value: "\n🎉" },
    ]);
  });
});

describe("expandSelection", () => {
  const text = "fix @Pricing and @Hero 05 now";
  const mentions = [at(text, pricing), at(text, hero)];

  test("an edge inside a mention moves out to that mention's edge", () => {
    expect(expandSelection(mentions, 8, 14)).toEqual({ start: 4, end: 14 });
    expect(expandSelection(mentions, 0, 8)).toEqual({ start: 0, end: 12 });
    expect(expandSelection(mentions, 8, 20)).toEqual({ start: 4, end: 25 });
  });

  test("a selection inside one mention takes the whole mention", () => {
    expect(expandSelection(mentions, 6, 9)).toEqual({ start: 4, end: 12 });
  });

  test("a selection already at mentions' edges, or clear of them, stays as it is", () => {
    expect(expandSelection(mentions, 4, 12)).toEqual({ start: 4, end: 12 });
    expect(expandSelection(mentions, 12, 17)).toEqual({ start: 12, end: 17 });
    expect(expandSelection(mentions, 0, 3)).toEqual({ start: 0, end: 3 });
  });

  test("a caret isn't widened, even inside a mention", () => {
    expect(expandSelection(mentions, 8, 8)).toEqual({ start: 8, end: 8 });
  });

  test("deleting a widened selection leaves no half mention behind", () => {
    const { start, end } = expandSelection(mentions, 8, 14);
    const after = splice(text, start, end, "");
    expect(after).toBe("fix nd @Hero 05 now");
    expect(followEdit(text, after, mentions)).toEqual([{ start: 7, end: 15, item: hero }]);
    expect(mentionQueryAt(after, start, followEdit(text, after, mentions))).toBeUndefined();
  });
});

describe("snapCaret", () => {
  const text = "a @Pricing b";
  const mentions = [at(text, pricing)];

  test("a caret inside a mention moves to the edge asked for", () => {
    expect(snapCaret(mentions, 5, "start")).toBe(2);
    expect(snapCaret(mentions, 5, "end")).toBe(10);
  });

  test("nearest picks the closer edge, the end on a tie", () => {
    expect(snapCaret(mentions, 3, "nearest")).toBe(2);
    expect(snapCaret(mentions, 9, "nearest")).toBe(10);
    expect(snapCaret(mentions, 6, "nearest")).toBe(10);
  });

  test("a caret at an edge or outside every mention stays", () => {
    for (const caret of [0, 2, 10, 12]) expect(snapCaret(mentions, caret, "nearest")).toBe(caret);
    expect(snapCaret([], 5, "start")).toBe(5);
  });
});

describe("fromSegments", () => {
  test("writes each mention as @label and places it, caret at the end", () => {
    expect(
      fromSegments([
        { type: "text", value: "fix " },
        { type: "mention", item: pricing },
        { type: "text", value: " and " },
        { type: "mention", item: hero },
      ]),
    ).toEqual({
      text: "fix @Pricing and @Hero 05",
      mentions: [
        { start: 4, end: 12, item: pricing },
        { start: 17, end: 25, item: hero },
      ],
      caret: 25,
    });
  });

  test("no pieces is empty text", () => {
    expect(fromSegments([])).toEqual({ text: "", mentions: [], caret: 0 });
  });

  test("glued mentions of the same item, and emoji, round-trip through segmentsOf", () => {
    const pieces = [
      { type: "text", value: "🎉" },
      { type: "mention", item: pricing },
      { type: "mention", item: pricing },
      { type: "text", value: "\nok" },
    ] as const;
    const loaded = fromSegments(pieces);
    expect(loaded.text).toBe("🎉@Pricing@Pricing\nok");
    expect(segmentsOf(loaded.text, loaded.mentions)).toEqual(pieces);
  });

  test("a loaded message keeps working: typing moves its mentions, Backspace removes one whole", () => {
    const loaded = fromSegments([{ type: "text", value: "see " }, { type: "mention", item: pricing }]);
    const typed = `please ${loaded.text}`;
    const moved = followEdit(loaded.text, typed, loaded.mentions);
    const target = mentionAt(moved, typed.length, "before");
    expect(target).toBeDefined();
    expect(removeMention(typed, moved, target!).text).toBe("please see ");
  });
});

describe("the edit insertMention and removeMention return", () => {
  /** The old text with the edit applied, as `execCommand` over `[start, end)` would leave it. */
  const applied = (text: string, edit: { start: number; end: number; insert: string }) =>
    text.slice(0, edit.start) + edit.insert + text.slice(edit.end);

  test("applied to the old text, every pick gives the new text", () => {
    const cases: ReadonlyArray<readonly [string, number, MentionItem]> = [
      ["@", 1, hero],
      ["fix @pri", 8, pricing],
      // A space already follows: none is added, so none is inserted.
      ["fix @pri on mobile", 8, pricing],
      ["@pri,", 4, pricing],
      ["🎉 @ta and more", 6, table],
      ["line one\n@her", 13, hero],
    ];
    for (const [text, caret, item] of cases) {
      const query = mentionQueryAt(text, caret, []);
      expect(query, text).toBeDefined();
      const change = insertMention(text, [], query!, item);
      expect(applied(text, change.edit), text).toBe(change.text);
      expect(change.edit).toMatchObject({ start: query!.start, end: query!.end });
    }
  });

  test("a pick with a space already after it inserts just the label", () => {
    const text = "fix @pri on mobile";
    expect(insertMention(text, [], mentionQueryAt(text, 8, [])!, pricing).edit).toEqual({
      start: 4,
      end: 8,
      insert: "@Pricing",
    });
  });

  test("applied to the old text, every removal gives the new text", () => {
    const text = "🎉 @Pricing and @Hero 05\n@Pricing table";
    const mentions = [at(text, pricing), at(text, hero), at(text, table)];
    for (const mention of mentions) {
      const change = removeMention(text, mentions, mention);
      expect(applied(text, change.edit)).toBe(change.text);
      expect(change.edit).toEqual({ start: mention.start, end: mention.end, insert: "" });
    }
  });
});

describe("findMentions", () => {
  const items = [pricing, table, hero];
  const read = (text: string) => findMentions(text, items).map((mention) => text.slice(mention.start, mention.end));

  test("finds each @label of the items, in order", () => {
    const text = "make @Hero 05 match @Pricing";
    expect(findMentions(text, items)).toEqual([at(text, hero), at(text, pricing)]);
  });

  test("where one label starts another, the longest wins, whatever order the items come in", () => {
    expect(read("see @Pricing table and @Pricing")).toEqual(["@Pricing table", "@Pricing"]);
    expect(findMentions("@Pricing table", [pricing, table])[0]?.item).toBe(table);
  });

  test("the same item twice is two mentions, glued or not", () => {
    expect(read("@Pricing @Pricing")).toEqual(["@Pricing", "@Pricing"]);
    expect(read("@Pricing@Pricing")).toEqual(["@Pricing"]);
  });

  test("an @ inside a word, like an email address, isn't one", () => {
    expect(findMentions("mail sales@Pricing.com", items)).toEqual([]);
    expect(findMentions("x@Hero 05", items)).toEqual([]);
  });

  test("a label must end where a word ends; punctuation after it is fine", () => {
    expect(read("@Pricingx and @Hero 050")).toEqual([]);
    expect(read("@Pricing, @Hero 05. (@Pricing table)")).toEqual(["@Pricing", "@Hero 05"]);
    expect(read("@Pricing's look\n@Hero 05")).toEqual(["@Pricing", "@Hero 05"]);
  });

  test("labels match exactly, case included", () => {
    expect(findMentions("@pricing", items)).toEqual([]);
  });

  test("emoji before or right after a mention keep its positions right", () => {
    const text = "👍🏽 @Hero 05🎉";
    expect(findMentions(text, items)).toEqual([at(text, hero)]);
  });

  test("empty text, no items, or an item with an empty label find nothing", () => {
    expect(findMentions("", items)).toEqual([]);
    expect(findMentions("@Pricing", [])).toEqual([]);
    expect(findMentions("@ alone", [{ id: "empty", label: "", searchValue: "" }])).toEqual([]);
  });

  test("brings back the pieces getPlainText wrote", () => {
    const pieces: ReadonlyArray<Segment> = [
      { type: "text", value: "Make " },
      { type: "mention", item: hero },
      { type: "text", value: " match " },
      { type: "mention", item: table },
      { type: "text", value: ", not " },
      { type: "mention", item: pricing },
      { type: "text", value: "." },
    ];
    const text = getPlainText(pieces);
    expect(segmentsOf(text, findMentions(text, items))).toEqual(pieces);
  });
});
