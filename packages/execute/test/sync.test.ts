import { expect, test } from "bun:test";
import { getMissingGalleryIds } from "../src/commands/sync";

test("skips numeric Koakuma IDs stored as strings on the next sync", () => {
  const configured = [36325, 17013, 15168];
  const first = getMissingGalleryIds(configured, []);
  expect(first).toEqual(["36325", "17013", "15168"]);

  const stored = first.map((id) => ({ id }));
  expect(getMissingGalleryIds(configured, stored)).toEqual([]);
});

test("fetches each missing ID once and preserves distinct string IDs in input order", () => {
  const configured = [15168, "001", 1, "15168", "1", "123.token", "001"];
  expect(getMissingGalleryIds(configured, [{ id: "15168" }])).toEqual(["001", "1", "123.token"]);
});
