import { describe, expect, test } from "vitest";
import type { MentionItem } from "./segments.ts";
import { EMPTY_MENTIONS, mentionsFor } from "./state.ts";
import type { MentionState } from "./state.ts";
import { insertMention, mentionQueryAt } from "./textarea.ts";

const hero: MentionItem = { id: "section:hero", label: "Hero 05", searchValue: "Hero 05" };

const picked = (): MentionState => insertMention("make @her", [], mentionQueryAt("make @her", 9, [])!, hero);

describe("mentionsFor", () => {
  test("while the text is the state's own, gives back the same array", () => {
    const state = picked();
    expect(mentionsFor(state, state.text)).toBe(state.mentions);
  });

  test("follows a text changed outside the field", () => {
    const state = picked();
    expect(state.text).toBe("make @Hero 05 ");
    // A prefill put in front of it.
    expect(mentionsFor(state, `please ${state.text}`)).toEqual([{ start: 12, end: 20, item: hero }]);
    // A rewrite that cuts into the mention leaves its letters as text.
    expect(mentionsFor(state, "make @Hero")).toEqual([]);
  });

  test("empty text (cleared after a send) has no mentions, and so does the empty state", () => {
    expect(mentionsFor(picked(), "")).toEqual([]);
    expect(mentionsFor(EMPTY_MENTIONS, "anything @Hero 05")).toEqual([]);
  });
});
