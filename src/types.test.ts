import { describe, expectTypeOf, test } from "vitest";
import type { MentionItem, MentionItemWith, Segment } from "./segments.ts";
import { mentionedItems } from "./segments.ts";
import type { MentionMemory, MentionState } from "./state.ts";
import { EMPTY_MENTIONS, mentionsFor, recall, remember } from "./state.ts";
import type { MentionChange, MentionEdit, MentionRange } from "./textarea.ts";
import { findMentions, insertMention, mentionQueryAt, removeMention, segmentsOf } from "./textarea.ts";

// What the types promise (checked by `pnpm typecheck`, which includes this file; the tests only run its bodies).

type Reference = { readonly kind: "page" | "section"; readonly slug: string };
type ReferenceItem = MentionItemWith<Reference>;

const hero: ReferenceItem = {
  id: "section:hero",
  label: "Hero",
  searchValue: "Hero",
  data: { kind: "section", slug: "hero" },
};

describe("an item type with its data", () => {
  test("MentionItemWith requires the data, and reading it needs no check", () => {
    expectTypeOf<ReferenceItem["data"]>().toEqualTypeOf<Reference>();
    // @ts-expect-error: an item of MentionItemWith<Reference> must carry its data.
    const missing: ReferenceItem = { id: "a", label: "A", searchValue: "A" };
    void missing;
  });

  test("MentionItem's data stays optional", () => {
    const bare: MentionItem = { id: "a", label: "A", searchValue: "A" };
    expectTypeOf(bare.data).toEqualTypeOf<unknown>();
  });

  test("comes back out of every function as it went in", () => {
    const change = insertMention("@he", [], mentionQueryAt("@he", 3, [])!, hero);
    expectTypeOf(change).toEqualTypeOf<MentionEdit<ReferenceItem>>();
    expectTypeOf(change.mentions[0]!.item.data).toEqualTypeOf<Reference>();
    expectTypeOf(removeMention(change.text, change.mentions, change.mentions[0]!).mentions).toEqualTypeOf<
      ReadonlyArray<MentionRange<ReferenceItem>>
    >();
    expectTypeOf(findMentions("@Hero", [hero])).toEqualTypeOf<Array<MentionRange<ReferenceItem>>>();
    const items = mentionedItems(segmentsOf(change.text, change.mentions));
    expectTypeOf(items.map((item) => item.data.slug)).toEqualTypeOf<Array<string>>();
    expectTypeOf(mentionsFor(change, "x")).toEqualTypeOf<ReadonlyArray<MentionRange<ReferenceItem>>>();
    expectTypeOf(recall(remember(new Map(), change.text, change.mentions), change.text)).toEqualTypeOf<
      ReadonlyArray<MentionRange<ReferenceItem>> | undefined
    >();
  });
});

describe("a holder of a narrower item passes where a wider one is asked for", () => {
  test("ranges, pieces, changes, state and memory of ReferenceItem are ones of MentionItem too", () => {
    expectTypeOf<MentionRange<ReferenceItem>>().toExtend<MentionRange>();
    expectTypeOf<Segment<ReferenceItem>>().toExtend<Segment>();
    expectTypeOf<MentionChange<ReferenceItem>>().toExtend<MentionChange>();
    expectTypeOf<MentionEdit<ReferenceItem>>().toExtend<MentionState<ReferenceItem>>();
    expectTypeOf<MentionMemory<ReferenceItem>>().toExtend<MentionMemory>();
  });

  test("the empty state is a state of any item, and the other way round doesn't pass", () => {
    const empty: MentionState<ReferenceItem> = EMPTY_MENTIONS;
    void empty;
    expectTypeOf<MentionRange>().not.toExtend<MentionRange<ReferenceItem>>();
  });
});
