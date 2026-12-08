// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import test from "node:test";
import { steamCommunityBbcodeToMdast } from "../src/index.js";

test("a rectangular Steam table uses native rows and cells with nested inline semantics", () => {
  const result = steamCommunityBbcodeToMdast(
    "[table]\n[tr][th]Name[/th][th]Value[/th][/tr]\n[tr][td][b]A[/b][/td][td][u]B[/u][/td][/tr]\n[/table]",
    { profile: "review" },
  );
  assert.deepEqual(result.diagnostics, []);
  const table = result.value.children[0];
  assert.ok(table?.type === "table");
  assert.equal(table.children.length, 2);
  assert.equal(table.children[0]?.children.length, 2);
  assert.equal(table.children[1]?.children[0]?.children[0]?.type, "strong");
  assert.equal(
    table.children[1]?.children[1]?.children[0]?.type,
    "steamUnderline",
  );
  assert.equal(
    result.coverage.constructs.filter(
      (outcome) => outcome.constructId === "steam.bbcode.tr",
    ).length,
    2,
  );
  assert.equal(
    result.coverage.constructs.filter(
      (outcome) => outcome.constructId === "steam.bbcode.td",
    ).length,
    2,
  );
});

test("a Steam table projects a cell image and accepts layout whitespace", () => {
  const url = "https://example.com/image.png";
  const source = `[table] \n[tr ]\t[th ][img]${url}[/img][/th]\r\n[/tr] [/table]`;
  const result = steamCommunityBbcodeToMdast(source, { profile: "review" });
  assert.deepEqual(result.diagnostics, []);
  const [table] = result.value.children;
  assert.equal(result.value.children.length, 1);
  assert.ok(table?.type === "table");
  assert.equal(table.children.length, 1);
  const [row] = table.children;
  assert.equal(row?.children.length, 1);
  const [cell] = row.children;
  assert.equal(cell?.children.length, 1);
  const [image] = cell.children;
  assert.ok(image?.type === "image");
  assert.equal(image.url, url);
  assert.equal(image.alt, "");
  assert.deepEqual(
    result.coverage.constructs.map(({ constructId, fidelity }) => [
      constructId,
      fidelity,
    ]),
    [
      ["steam.bbcode.table", "exact"],
      ["steam.bbcode.tr", "exact"],
      ["steam.bbcode.th", "exact"],
      ["steam.bbcode.img", "equivalent"],
    ],
  );
});

for (const body of [
  "",
  "[td]Cell without a row[/td]",
  "[td][th]A header inside a cell instead of a row[/th][/td]",
  "[tr][/tr]",
  "[tr][b]Inline tag instead of a cell[/b][/tr]",
  "[tr extra=1][th]A[/th][/tr]",
  "[tr][th extra=1]A[/th][/tr]",
  "[tr][td]No header[/td][/tr]",
  "[tr][th]A[/th][/tr][tr][th]Not a body cell[/th][/tr]",
  "[tr]Unowned row prose[th]A[/th][/tr]",
  "[tr][th]A[/th][/tr][tr][td]B[/td][td]C[/td][/tr]",
  "[tr][th]A[/th][/tr][tr][td][list][*]B[/list][/td][/tr]",
  "Unowned prose[tr][th]A[/th][/tr]",
  "[tr][th][code]Block code[/code][/th][/tr]",
  "[tr][th][h3]Heading[/h3][/th][/tr]",
  "[tr][th][hr][/hr][/th][/tr]",
  "[tr][th][b][quote]Nested quote[/quote][/b][/th][/tr]",
  "[tr][th][p]Paragraph[/p][/th][/tr]",
  "[tr][th][table][tr][th]Nested table[/th][/tr][/table][/th][/tr]",
  "[tr][th][tr][td]Nested row[/td][/tr][/th][/tr]",
]) {
  test(`unrepresentable table structure is preserved without inventing a GFM table: ${body}`, () => {
    const source = `[table]${body}[/table]`;
    const result = steamCommunityBbcodeToMdast(source);
    const [paragraph] = result.value.children;
    assert.equal(result.value.children.length, 1);
    assert.ok(paragraph?.type === "paragraph");
    assert.equal(paragraph.children.length, 1);
    assert.equal(
      paragraph.children[0]?.type === "text" ? paragraph.children[0].value : "",
      source,
    );
    assert.deepEqual(
      result.diagnostics.map(({ code }) => code),
      ["STEAM_TABLE_STRUCTURE_PRESERVED"],
    );
    assert.ok(
      result.coverage.constructs.every(
        (outcome) => outcome.fidelity === "unsupported",
      ),
    );
  });
}

test("a recovered cell with the wrong closer keeps the entire table literal", () => {
  const source = "[table][tr][th]H[/td][/tr][/table]";
  const result = steamCommunityBbcodeToMdast(source);
  assert.equal(result.value.children.length, 1);
  const [paragraph] = result.value.children;
  assert.ok(paragraph?.type === "paragraph");
  assert.deepEqual(
    paragraph.children.map((node) =>
      node.type === "text" ? node.value : node.type,
    ),
    [source],
  );
  assert.deepEqual(
    result.diagnostics.map(({ code, sourceSpan }) => [
      code,
      sourceSpan?.start.offset,
      sourceSpan?.end.offset,
    ]),
    [
      ["STEAM_MISMATCHED_CLOSING_TAG", 11, 21],
      ["STEAM_TABLE_STRUCTURE_PRESERVED", 0, 34],
    ],
  );
});

test("longer unknown names resembling headings remain literal within a valid table", () => {
  for (const tag of ["prefixh1", "h1suffix"]) {
    const literal = "[" + tag + "]H[/" + tag + "]";
    const source = "[table][tr][th]" + literal + "[/th][/tr][/table]";
    const result = steamCommunityBbcodeToMdast(source);
    assert.equal(result.value.children.length, 1);
    const [table] = result.value.children;
    assert.ok(table?.type === "table");
    const text = table.children[0]?.children[0]?.children[0];
    assert.ok(text?.type === "text");
    assert.equal(text.value, literal);
    assert.deepEqual(
      result.diagnostics.map(({ code }) => code),
      ["STEAM_UNKNOWN_CONSTRUCT"],
    );
  }
});
