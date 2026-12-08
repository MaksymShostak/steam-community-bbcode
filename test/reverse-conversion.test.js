// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import {
  gfmToSteamCommunityBbcode,
  parseSteamCommunityBbcode,
  steamCommunityBbcodeToGfm,
} from "../src/index.js";
import { semanticProjection } from "./conformance/execute-cases.js";

/** @param {string} steam */
function targetTree(steam) {
  const syntaxExtensions = gfmFromMarkdown().map(
    ({ transforms: _rendererTransforms, ...syntax }) => syntax,
  );
  return semanticProjection(
    fromMarkdown(steamCommunityBbcodeToGfm(steam).value, {
      extensions: [gfm()],
      mdastExtensions: syntaxExtensions,
    }),
  );
}

test("reverse preserves heading and inline semantics while protecting literal BBCode", () => {
  const result = gfmToSteamCommunityBbcode(
    "# A **bold** and *italic* ~~gone~~\n\nPlain [b]literal[/b].",
  );
  assert.ok(result.value.startsWith("[h1]"));
  const syntax = parseSteamCommunityBbcode(result.value);
  assert.deepEqual(syntax.diagnostics, []);
  const target = fromMarkdown(steamCommunityBbcodeToGfm(result.value).value, {
    extensions: [gfm()],
    mdastExtensions: gfmFromMarkdown(),
  });
  assert.deepEqual(semanticProjection(target), {
    type: "root",
    children: [
      {
        type: "heading",
        depth: 1,
        children: [
          { type: "text", value: "A " },
          { type: "strong", children: [{ type: "text", value: "bold" }] },
          { type: "text", value: " and " },
          { type: "emphasis", children: [{ type: "text", value: "italic" }] },
          { type: "text", value: " " },
          { type: "delete", children: [{ type: "text", value: "gone" }] },
        ],
      },
      {
        type: "paragraph",
        children: [{ type: "text", value: "Plain [b]literal[/b]." }],
      },
    ],
  });
  assert.deepEqual(result.unsupportedSourceNodes, []);
  assert.equal(result.coverage.direction, "gfm-to-steam");
  assert.ok(
    result.coverage.sourceNodes.some(
      (node) => node.nodeType === "strong" && node.fidelity === "equivalent",
    ),
  );
});

for (const [nodeType, source] of [
  ["heading", "#### Deeper"],
  ["html", '<script>alert("[b]not a tag[/b]")</script>'],
  ["inlineCode", "`x [b] y`"],
  ["list", "- [x] Complete"],
  ["list", "7. Starts at seven"],
  ["code", "```js\nconst x = 1;\n```"],
  ["code", "```\n[/CoDe ] [b]literal[/b]\n```"],
  ["image", "![Visible alt](https://example.org/image.png)"],
  ["link", '[Label](https://example.org "Title")'],
  ["link", "[bad](javascript:alert%281%29)"],
  ["link", "[bad](https://example.org/%22[img])"],
  ["link", "[Relative](./guide.md)"],
  ["image", "![](../image.png)"],
  ["link", "[Relative host](//example.org/guide)"],
  ["table", "| A | B |\n| :- | -: |\n| C | D |"],
  ["table", "| A | B |\n| - | - |\n| C |"],
]) {
  test(`reverse preserves unsupported ${nodeType}: ${source}`, () => {
    assert.ok(source && nodeType);
    const result = gfmToSteamCommunityBbcode(source);
    assert.ok(
      result.unsupportedSourceNodes.some(
        (d) =>
          d.nodeType === nodeType &&
          d.fidelity === "unsupported" &&
          d.sourceSpan,
      ),
    );
    assert.deepEqual(parseSteamCommunityBbcode(result.value).diagnostics, []);
    assert.deepEqual(targetTree(result.value), {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: source }] },
      ],
    });
  });
}

test("reverse literal encoding cannot be terminated by any case of noparse or injected active tags", () => {
  const text = "[/NoPaRsE ] [img]javascript:evil[/img] [*] [b]bold[/b] 😀";
  const result = gfmToSteamCommunityBbcode(text);
  const syntax = parseSteamCommunityBbcode(result.value);
  assert.deepEqual(syntax.diagnostics, []);
  assert.ok(
    syntax.children.every(
      (n) => n.type === "steamOpaqueTag" && n.tagName === "noparse",
    ),
  );
  assert.deepEqual(targetTree(result.value), {
    type: "root",
    children: [
      { type: "paragraph", children: [{ type: "text", value: text }] },
    ],
  });
});

test("reverse accounts for descendants of an unsupported list without splitting the source", () => {
  const source = "3. **Third**";
  const result = gfmToSteamCommunityBbcode(source);
  assert.equal(result.value, "[noparse]" + source + "[/noparse]");
  assert.deepEqual(
    result.diagnostics.map(({ code, sourceSpan }) => [
      code,
      sourceSpan?.start.offset,
      sourceSpan?.end.offset,
    ]),
    [["GFM_NODE_UNSUPPORTED_PRESERVED", 0, 12]],
  );
  assert.deepEqual(
    result.coverage.sourceNodes.map(({ nodeType, fidelity, sourceSpan }) => [
      nodeType,
      fidelity,
      sourceSpan?.start.offset,
      sourceSpan?.end.offset,
    ]),
    [
      ["root", "equivalent", 0, 12],
      ["list", "unsupported", 0, 12],
      ["listItem", "unsupported", 0, 12],
      ["paragraph", "unsupported", 3, 12],
      ["strong", "unsupported", 3, 12],
      ["text", "unsupported", 5, 10],
    ],
  );
});

for (const [source, limits, code] of [
  ["😀", { maxInputBytes: 3 }, "GFM_MAX_INPUT_BYTES_EXCEEDED"],
  ["*a*", { maxNodeCount: 2 }, "GFM_MAX_NODE_COUNT_EXCEEDED"],
  ["> > Deep", { maxNestingDepth: 2 }, "GFM_MAX_NESTING_DEPTH_EXCEEDED"],
  ["[", { maxOutputBytes: 3 }, "GFM_MAX_OUTPUT_BYTES_EXCEEDED"],
]) {
  test(`reverse enforces ${code} with an input-scoped failure`, () => {
    assert.ok(
      typeof source === "string" && limits && typeof limits === "object",
    );
    const result = gfmToSteamCommunityBbcode(source, {
      resourceLimits: limits,
    });
    assert.equal(result.value, "");
    assert.ok(
      result.diagnostics.some(
        (d) => d.scope === "input" && d.severity === "error" && d.code === code,
      ),
    );
    assert.deepEqual(result.coverage.sourceNodes, []);
    assert.deepEqual(result.coverage.constructs, []);
    assert.deepEqual(result.coverage.contextOnlyPolicies, []);
    assert.deepEqual(result.unsupportedSourceNodes, []);
    assert.equal(result.coverage.direction, "gfm-to-steam");
    assert.equal(result.coverage.profile, "workshop-item");
    assert.equal(result.diagnostics[0]?.fidelity, "unsupported");
    assert.ok(result.diagnostics.every((d) => d.message.length > 0));
  });
}

test("reverse accepts exact UTF-8 and tree limits and rejects invalid JavaScript options", () => {
  const exact = gfmToSteamCommunityBbcode("😀", {
    resourceLimits: {
      maxInputBytes: 4,
      maxNodeCount: 3,
      maxNestingDepth: 2,
      maxOutputBytes: 23,
    },
  });
  assert.equal(exact.value, "[noparse]😀[/noparse]");
  assert.deepEqual(exact.diagnostics, []);
  for (const options of [
    null,
    [],
    { unknown: true },
    { resourceLimits: null },
    { resourceLimits: { maxInputBytes: 0 } },
    { resourceLimits: { maxOutputBytes: Infinity } },
    { resourceLimits: { maxNestingDepth: 257 } },
    { resourceLimits: { unknown: 1 } },
  ]) {
    assert.throws(() =>
      Reflect.apply(gfmToSteamCommunityBbcode, undefined, ["x", options]),
    );
  }
});

test("reverse stops assembling later siblings as soon as the aggregate budget is spent", (context) => {
  const source = "#### Info\n\nB\n\nLater text";
  const expected =
    "[noparse]#### Info[/noparse]\n\n[noparse]B[/noparse]\n\n[noparse]Later text[/noparse]";
  const exactBytes = Buffer.byteLength(expected, "utf8");
  const accepted = gfmToSteamCommunityBbcode(source, {
    resourceLimits: { maxOutputBytes: exactBytes },
  });
  assert.equal(accepted.value, expected);
  assert.equal(accepted.unsupportedSourceNodes[0]?.nodeType, "heading");
  assert.deepEqual(
    accepted.coverage.sourceNodes.map(({ nodeType, fidelity }) => [
      nodeType,
      fidelity,
    ]),
    [
      ["root", "equivalent"],
      ["heading", "unsupported"],
      ["text", "unsupported"],
      ["paragraph", "equivalent"],
      ["text", "equivalent"],
      ["paragraph", "equivalent"],
      ["text", "equivalent"],
    ],
  );
  // The first two blocks and separator take 50 bytes. This observation of
  // native sizing through the public caller distinguishes late assembly.
  const measurement = context.mock.method(Buffer, "byteLength");
  const rejected = gfmToSteamCommunityBbcode(source, {
    resourceLimits: { maxOutputBytes: 49 },
  });
  assert.equal(rejected.value, "");
  assert.deepEqual(
    rejected.diagnostics.map(({ code }) => code),
    ["GFM_MAX_OUTPUT_BYTES_EXCEEDED"],
  );
  assert.deepEqual(rejected.unsupportedSourceNodes, []);
  assert.deepEqual(rejected.coverage.sourceNodes, []);
  const measured = measurement.mock.calls.map(
    ({ arguments: [input] }) => input,
  );
  assert.equal(measured[0], source);
  assert.ok(measured.length > 1);
  assert.ok(
    measured
      .slice(1)
      .every(
        (input) => typeof input === "string" && !input.includes("Later text"),
      ),
  );
});

test("reverse charges table markup, brackets and multibyte text at the exact aggregate boundary", () => {
  const source = "| H | J |\n| - | - |\n| é [ | **B** |";
  const expected =
    "[table][tr][th][noparse]H[/noparse][/th][th][noparse]J[/noparse][/th][/tr]" +
    "[tr][td][noparse]é [/noparse][noparse][[/noparse][/td][td][b][noparse]B[/noparse][/b][/td][/tr][/table]";
  const bytes = Buffer.byteLength(expected, "utf8");
  const accepted = gfmToSteamCommunityBbcode(source, {
    resourceLimits: { maxOutputBytes: bytes },
  });
  assert.equal(accepted.value, expected);
  assert.deepEqual(accepted.diagnostics, []);
  assert.deepEqual(
    targetTree(accepted.value),
    semanticProjection(
      fromMarkdown(source, {
        extensions: [gfm()],
        mdastExtensions: gfmFromMarkdown(),
      }),
    ),
  );
  const rejected = gfmToSteamCommunityBbcode(source, {
    resourceLimits: { maxOutputBytes: bytes - 1 },
  });
  assert.equal(rejected.value, "");
  assert.equal(rejected.diagnostics[0]?.code, "GFM_MAX_OUTPUT_BYTES_EXCEEDED");
  assert.deepEqual(rejected.coverage.sourceNodes, []);
});

test("reverse uses UTF-8 costs while retaining original JavaScript code units", () => {
  for (const [text, bytes] of /** @type {[string, number][]} */ ([
    ["😀", 23],
    ["\uD800", 22],
    ["\uDC00", 22],
  ])) {
    const accepted = gfmToSteamCommunityBbcode(text, {
      resourceLimits: { maxOutputBytes: bytes },
    });
    assert.equal(accepted.value, "[noparse]" + text + "[/noparse]");
    assert.deepEqual(accepted.diagnostics, []);
    const rejected = gfmToSteamCommunityBbcode(text, {
      resourceLimits: { maxOutputBytes: bytes - 1 },
    });
    assert.equal(rejected.value, "");
    assert.equal(
      rejected.diagnostics[0]?.code,
      "GFM_MAX_OUTPUT_BYTES_EXCEEDED",
    );
  }
});

test("reverse qualifies the supported renderer depth and reports the next level", () => {
  const source = "> ".repeat(254) + "X";
  const permitted = gfmToSteamCommunityBbcode(source, {
    resourceLimits: { maxNestingDepth: 256 },
  });
  assert.deepEqual(permitted.diagnostics, []);
  assert.deepEqual(
    parseSteamCommunityBbcode(permitted.value, {
      resourceLimits: { maxNestingDepth: 256 },
    }).diagnostics,
    [],
  );
  const exceeded = gfmToSteamCommunityBbcode("> " + source, {
    resourceLimits: { maxNestingDepth: 256 },
  });
  assert.equal(exceeded.value, "");
  assert.equal(exceeded.diagnostics[0]?.code, "GFM_MAX_NESTING_DEPTH_EXCEEDED");
});

test("reverse maps nested lists and blockquotes with real item boundaries", () => {
  const result = gfmToSteamCommunityBbcode(
    "> Quote\n>\n> 1. First\n>    - Nested\n> 2. Second\n\n---",
  );
  assert.ok(result.value.includes("[olist]"));
  assert.ok(result.value.includes("[*]"));
  assert.deepEqual(parseSteamCommunityBbcode(result.value).diagnostics, []);
  assert.deepEqual(targetTree(result.value), {
    type: "root",
    children: [
      {
        type: "blockquote",
        children: [
          { type: "paragraph", children: [{ type: "text", value: "Quote" }] },
          {
            type: "list",
            ordered: true,
            children: [
              {
                type: "listItem",
                children: [
                  {
                    type: "paragraph",
                    children: [{ type: "text", value: "First" }],
                  },
                  {
                    type: "list",
                    ordered: false,
                    children: [
                      {
                        type: "listItem",
                        children: [
                          {
                            type: "paragraph",
                            children: [{ type: "text", value: "Nested" }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                type: "listItem",
                children: [
                  {
                    type: "paragraph",
                    children: [{ type: "text", value: "Second" }],
                  },
                ],
              },
            ],
          },
        ],
      },
      { type: "thematicBreak" },
    ],
  });
  assert.deepEqual(result.unsupportedSourceNodes, []);
});

test("reverse maps code payload, links, empty-alt images and rectangular tables", () => {
  const source =
    "```\n[b]literal[/b]\n```\n\n[Label *inside*](https://example.org/a?q=1&b=2) ![](https://example.org/a.png)\n\n| H | J |\n| - | - |\n| **A** | B |";
  const result = gfmToSteamCommunityBbcode(source);
  assert.ok(result.value.includes("[code][b]literal[/b][/code]"));
  assert.ok(result.value.includes("[table]"));
  assert.deepEqual(targetTree(result.value), {
    type: "root",
    children: [
      { type: "code", value: "[b]literal[/b]" },
      {
        type: "paragraph",
        children: [
          {
            type: "link",
            url: "https://example.org/a?q=1&b=2",
            children: [
              { type: "text", value: "Label " },
              {
                type: "emphasis",
                children: [{ type: "text", value: "inside" }],
              },
            ],
          },
          { type: "text", value: " " },
          { type: "image", url: "https://example.org/a.png", alt: "" },
        ],
      },
      {
        type: "table",
        children: [
          {
            type: "tableRow",
            children: [
              { type: "tableCell", children: [{ type: "text", value: "H" }] },
              { type: "tableCell", children: [{ type: "text", value: "J" }] },
            ],
          },
          {
            type: "tableRow",
            children: [
              {
                type: "tableCell",
                children: [
                  { type: "strong", children: [{ type: "text", value: "A" }] },
                ],
              },
              { type: "tableCell", children: [{ type: "text", value: "B" }] },
            ],
          },
        ],
      },
    ],
  });
  assert.deepEqual(result.unsupportedSourceNodes, []);
});

test("reverse retains mixed inline siblings and distinct paragraphs inside quotes and list items", () => {
  const source =
    "> First **bold *inner* tail**.\n>\n> Second.\n\n- First paragraph.\n\n  Second paragraph.\n\n| H |\n| - |\n| **B** tail |";
  const result = gfmToSteamCommunityBbcode(source);
  assert.deepEqual(result.unsupportedSourceNodes, []);
  const expected = semanticProjection(
    fromMarkdown(source, {
      extensions: [gfm()],
      mdastExtensions: gfmFromMarkdown(),
    }),
  );
  assert.deepEqual(targetTree(result.value), expected);
  assert.equal(result.coverage.profile, "workshop-item");
  assert.deepEqual(result.coverage.constructs, []);
  assert.deepEqual(result.coverage.contextOnlyPolicies, []);
});

test("one unsupported child or column keeps its enclosing reverse structure literal", () => {
  for (const source of [
    "- Ordinary\n- [x] Task",
    "| A | B |\n| - | -: |\n| X | Y |",
  ]) {
    const result = gfmToSteamCommunityBbcode(source);
    assert.equal(result.unsupportedSourceNodes.length, 1);
    assert.ok(result.coverage.sourceNodes.length > 1);
    assert.ok(
      result.coverage.sourceNodes
        .filter((node) => node.nodeType !== "root")
        .every((node) => node.fidelity === "unsupported"),
    );
    assert.deepEqual(targetTree(result.value), {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: source }] },
      ],
    });
  }
});

test("a code closer with zero or multiple spaces cannot terminate a reverse literal fallback", () => {
  for (const closer of ["[/code]", "[/CODE  ]", "[/code\t\t]"]) {
    const source = `\x60\x60\x60\nBefore ${closer} after\n\x60\x60\x60`;
    const result = gfmToSteamCommunityBbcode(source);
    assert.equal(result.unsupportedSourceNodes[0]?.nodeType, "code");
    assert.deepEqual(parseSteamCommunityBbcode(result.value).diagnostics, []);
    assert.deepEqual(targetTree(result.value), {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: source }] },
      ],
    });
  }
});
