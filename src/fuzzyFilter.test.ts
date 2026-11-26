import { describe, expect, test } from "vitest";
import { fuzzyFilter } from "./fuzzyFilter.ts";
import type { MentionItem } from "./segments.ts";

const item = (label: string, searchValue = label): MentionItem => ({ id: label, label, searchValue });
const labels = (items: ReadonlyArray<MentionItem>) => items.map((each) => each.label);

const items = [
  item("Home"),
  item("Pricing", "Pricing page"),
  item("Pricing table", "Pricing table section"),
  item("Hero 05", "Hero 05 hero-05 section"),
  item("Product", "Product page"),
];

describe("fuzzyFilter", () => {
  test("an empty or blank query keeps every item in order, as a copy", () => {
    expect(labels(fuzzyFilter("", items))).toEqual(labels(items));
    expect(labels(fuzzyFilter("  ", items))).toEqual(labels(items));
    expect(fuzzyFilter("", items)).not.toBe(items);
  });

  test("case doesn't matter", () => {
    expect(labels(fuzzyFilter("PRIC", items))).toEqual(["Pricing", "Pricing table"]);
  });

  test("the query found whole beats its letters spread out", () => {
    // "Pricing table section" has p, r, o only spread out.
    expect(labels(fuzzyFilter("pro", items))).toEqual(["Product", "Pricing table"]);
  });

  test("earlier beats later, and shorter beats longer", () => {
    expect(labels(fuzzyFilter("section", items))).toEqual(["Pricing table", "Hero 05"]);
    expect(labels(fuzzyFilter("pricing", items))).toEqual(["Pricing", "Pricing table"]);
  });

  test("letters in order match even when spread out", () => {
    expect(labels(fuzzyFilter("prctbl", items))).toEqual(["Pricing table"]);
  });

  test("letters out of order don't match", () => {
    expect(fuzzyFilter("gnicirp", items)).toEqual([]);
  });

  test("matches the search value, not only the label", () => {
    expect(labels(fuzzyFilter("hero-05", items))).toEqual(["Hero 05"]);
  });

  test("ties keep the order given", () => {
    const same = [item("A", "same"), item("B", "same"), item("C", "same")];
    expect(labels(fuzzyFilter("same", same))).toEqual(["A", "B", "C"]);
  });
});
