import { describe, expect, test } from "vitest";
import type { MentionItem } from "./segments.ts";
import { EMPTY_MENTIONS, MEMORY_LIMIT, mentionsFor, recall, remember } from "./state.ts";
import type { MentionMemory, MentionState } from "./state.ts";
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

describe("remember and recall", () => {
  test("recalls the mentions a text had, for undo after a removal", () => {
    const state = picked();
    const memory = remember(remember(new Map(), state.text, state.mentions), "make ", []);
    expect(recall(memory, state.text)).toEqual(state.mentions);
    expect(recall(memory, "make ")).toEqual([]);
    expect(recall(memory, "never seen")).toBeUndefined();
  });

  test("past the limit the oldest go, and a text remembered again becomes the newest", () => {
    let memory: MentionMemory = new Map();
    for (const text of ["a", "b", "c", "a", "d"]) memory = remember(memory, text, [], 3);
    expect([...memory.keys()]).toEqual(["c", "a", "d"]);
  });

  test("the default limit is MEMORY_LIMIT", () => {
    let memory: MentionMemory = new Map();
    for (let at = 0; at <= MEMORY_LIMIT; at++) memory = remember(memory, String(at), []);
    expect(memory.size).toBe(MEMORY_LIMIT);
    expect(memory.has("0")).toBe(false);
  });

  test("recall drops a remembered mention that doesn't read as its label in the text", () => {
    const memory = remember(new Map(), "@Hero 05", [{ start: 0, end: 8, item: { ...hero, label: "Hero 06" } }]);
    expect(recall(memory, "@Hero 05")).toEqual([]);
  });

  test("leaves the memory it was given as it was", () => {
    const before: MentionMemory = new Map([["x", []]]);
    remember(before, "y", []);
    expect([...before.keys()]).toEqual(["x"]);
  });
});
