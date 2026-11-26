import { describe, expect, test } from "vitest";
import type { MentionItem, Segment } from "./segments.ts";
import { getPlainText, mentionedItems, segmentsEqual } from "./segments.ts";

const pricing: MentionItem = { id: "page:pricing", label: "Pricing", searchValue: "Pricing" };
const hero: MentionItem = { id: "section:hero", label: "Hero 05", searchValue: "Hero 05" };
const message: ReadonlyArray<Segment> = [
  { type: "text", value: "fix " },
  { type: "mention", item: pricing },
  { type: "text", value: " and " },
  { type: "mention", item: hero },
  { type: "text", value: ", then @Pricing again: " },
  { type: "mention", item: pricing },
];

describe("getPlainText", () => {
  test("writes each mention as @label", () => {
    expect(getPlainText(message)).toBe("fix @Pricing and @Hero 05, then @Pricing again: @Pricing");
  });

  test("no pieces is empty text", () => {
    expect(getPlainText([])).toBe("");
  });
});

describe("segmentsEqual", () => {
  test("the same pieces in order are equal", () => {
    expect(segmentsEqual(message, message.slice())).toBe(true);
    expect(segmentsEqual([], [])).toBe(true);
  });

  test("a mention compares by its item's id, not its label", () => {
    const renamed = { ...pricing, label: "Prices" };
    expect(segmentsEqual([{ type: "mention", item: pricing }], [{ type: "mention", item: renamed }])).toBe(true);
    expect(segmentsEqual([{ type: "mention", item: pricing }], [{ type: "mention", item: hero }])).toBe(false);
  });

  test("text that reads like a mention isn't one", () => {
    expect(segmentsEqual([{ type: "text", value: "@Pricing" }], [{ type: "mention", item: pricing }])).toBe(false);
  });

  test("different text or a different length isn't equal", () => {
    expect(segmentsEqual([{ type: "text", value: "a" }], [{ type: "text", value: "b" }])).toBe(false);
    expect(segmentsEqual(message, message.slice(1))).toBe(false);
  });
});

describe("mentionedItems", () => {
  test("each item once, in the order it first appears", () => {
    expect(mentionedItems(message)).toEqual([pricing, hero]);
  });

  test("no mentions is no items", () => {
    expect(mentionedItems([{ type: "text", value: "@Pricing" }])).toEqual([]);
  });
});
