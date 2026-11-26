import { describe, expectTypeOf, test } from "vitest";
import type { MentionItem } from "./segments.ts";
import { mentionedItems } from "./segments.ts";
import { insertMention, mentionQueryAt, segmentsOf } from "./textarea.ts";

// What the types promise (checked by `pnpm typecheck`, which includes this file; the tests only run its bodies).

type Reference = { readonly kind: "page" | "section"; readonly slug: string };

describe("MentionItem's data", () => {
  test("is required, and never undefined, when the data type can't be undefined", () => {
    expectTypeOf<MentionItem<Reference>["data"]>().toEqualTypeOf<Reference>();
    // @ts-expect-error: an item of MentionItem<Reference> must carry its data.
    const missing: MentionItem<Reference> = { id: "a", label: "A", searchValue: "A" };
    void missing;
  });

  test("stays optional by default, and when the data type allows undefined", () => {
    const bare: MentionItem = { id: "a", label: "A", searchValue: "A" };
    const maybe: MentionItem<string | undefined> = { id: "b", label: "B", searchValue: "B" };
    expectTypeOf(bare.data).toEqualTypeOf<unknown>();
    expectTypeOf(maybe.data).toEqualTypeOf<string | undefined>();
  });

  test("comes through the functions with its type, so reading it needs no check", () => {
    const hero: MentionItem<Reference> = {
      id: "section:hero",
      label: "Hero",
      searchValue: "Hero",
      data: { kind: "section", slug: "hero" },
    };
    const change = insertMention("@he", [], mentionQueryAt("@he", 3, [])!, hero);
    expectTypeOf(change.mentions[0]!.item.data).toEqualTypeOf<Reference>();
    const items = mentionedItems(segmentsOf(change.text, change.mentions));
    expectTypeOf(items.map((item) => item.data.slug)).toEqualTypeOf<Array<string>>();
  });
});
