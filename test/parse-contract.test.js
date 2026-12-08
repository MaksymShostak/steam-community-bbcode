// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import test from "node:test";
import { parseSteamCommunityBbcode } from "../src/index.js";

test("public parser returns source syntax with precise spans and the default profile", () => {
  const source = "[b]°C[/b]";
  const result = parseSteamCommunityBbcode(source);
  assert.equal(result.profile, "workshop-item");
  assert.equal(result.source, source);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.children, [
    {
      type: "steamTag",
      tagName: "b",
      rawAttributes: "",
      headerClosed: true,
      closingTagName: "b",
      rawSource: source,
      sourceSpan: {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 10, offset: 9 },
      },
      children: [
        {
          type: "steamText",
          value: "°C",
          rawSource: "°C",
          sourceSpan: {
            start: { line: 1, column: 4, offset: 3 },
            end: { line: 1, column: 6, offset: 5 },
          },
        },
      ],
    },
  ]);
});

test("opaque source and unknown attributes survive the public syntax boundary", () => {
  const source =
    '[futuretag key="a]b"][noparse][b]literal[/b][/noparse][/futuretag]';
  const result = parseSteamCommunityBbcode(source, {
    profile: "guide-section",
  });
  assert.equal(result.profile, "guide-section");
  const tag = result.children[0];
  assert.equal(tag?.type, "steamTag");
  assert.ok(tag?.type === "steamTag");
  assert.equal(tag.rawAttributes, ' key="a]b"');
  assert.equal(tag.rawSource, source);
  const opaque = tag.children[0];
  assert.ok(opaque?.type === "steamOpaqueTag");
  assert.equal(opaque.tagName, "noparse");
  assert.equal(opaque.value, "[b]literal[/b]");
  assert.ok(!("children" in opaque));
});

test("public parsing rejects invalid profiles and options instead of changing their meaning", () => {
  for (const options of [
    { profile: null },
    { profile: "workshop" },
    { profil: "workshop-item" },
    null,
    [],
  ]) {
    assert.throws(
      () => Reflect.apply(parseSteamCommunityBbcode, undefined, ["", options]),
      { name: /^(TypeError|RangeError)$/ },
    );
  }
});

test("public source, syntax, spans and diagnostics cannot be mutated", () => {
  const parsed = parseSteamCommunityBbcode("[b]Text");
  const node = parsed.children[0];
  assert.ok(node);
  assert.equal(Reflect.set(parsed, "source", "changed"), false);
  assert.equal(Reflect.set(parsed.children, "0", {}), false);
  assert.equal(Reflect.set(node, "rawSource", "changed"), false);
  assert.equal(Reflect.set(node.sourceSpan.start, "offset", 99), false);
  assert.equal(Reflect.set(parsed.diagnostics, "0", {}), false);
  assert.equal(
    Reflect.set(parsed.diagnostics[0] ?? {}, "code", "changed"),
    false,
  );
});

test("unpaired unknown bracket labels do not absorb known formatting or its closer", () => {
  const source = "[i]Delivery [Fixed][/i] [sd] [b]Next[/b]";
  const parsed = parseSteamCommunityBbcode(source);
  const emphasis = parsed.children[0];
  assert.ok(emphasis?.type === "steamTag");
  assert.equal(emphasis.closingTagName, "i");
  assert.equal(emphasis.children[1]?.rawSource, "[Fixed]");
  assert.equal(parsed.children.at(-1)?.rawSource, "[b]Next[/b]");
  assert.equal(
    parsed.children.map((child) => child.rawSource).join(""),
    source,
  );
});

test("unknown labels pair only with a real closing token from the same input", () => {
  const source = "[Future][i]x[/i][/FUTURE ]";
  const paired = parseSteamCommunityBbcode(source);
  assert.deepEqual(paired.diagnostics, []);
  assert.equal(paired.children.length, 1);
  const [tag] = paired.children;
  assert.ok(tag?.type === "steamTag");
  assert.equal(tag.tagName, "future");
  assert.equal(tag.closingTagName, "future");
  assert.equal(tag.rawSource, source);
  assert.deepEqual(tag.sourceSpan, {
    start: { line: 1, column: 1, offset: 0 },
    end: { line: 1, column: 27, offset: 26 },
  });
  assert.deepEqual(
    tag.children.map((node) => node.rawSource),
    ["[i]x[/i]"],
  );

  const unpaired = parseSteamCommunityBbcode("[Future]a future.[i]x[/i]");
  assert.deepEqual(unpaired.diagnostics, []);
  assert.deepEqual(
    unpaired.children.map((node) => node.rawSource),
    ["[Future]", "a future.", "[i]x[/i]"],
  );
});

test("horizontal-rule recovery leaves an unmatched closer and the following tag", () => {
  const parsed = parseSteamCommunityBbcode("[hr][/i][b]x[/b]");
  assert.deepEqual(
    parsed.children.map((node) => [node.type, node.rawSource]),
    [
      ["steamTag", "[hr]"],
      ["steamUnmatchedClosingTag", "[/i]"],
      ["steamTag", "[b]x[/b]"],
    ],
  );
  assert.deepEqual(
    parsed.diagnostics.map(({ code, sourceSpan }) => [code, sourceSpan]),
    [
      [
        "STEAM_UNMATCHED_CLOSING_TAG",
        {
          start: { line: 1, column: 5, offset: 4 },
          end: { line: 1, column: 9, offset: 8 },
        },
      ],
    ],
  );
  assert.match(parsed.diagnostics[0]?.message ?? "", /\[\/i\]/);
});

test("a longer unknown tag name is not recognized as a horizontal rule", () => {
  const source = "[hrish][b]x[/b][/hrish]";
  const parsed = parseSteamCommunityBbcode(source);
  assert.deepEqual(parsed.diagnostics, []);
  assert.equal(parsed.children.length, 1);
  const [tag] = parsed.children;
  assert.ok(tag?.type === "steamTag");
  assert.equal(tag.tagName, "hrish");
  assert.equal(tag.closingTagName, "hrish");
  assert.equal(tag.rawSource, source);
  assert.equal(tag.children.length, 1);
  const [bold] = tag.children;
  assert.ok(bold?.type === "steamTag");
  assert.equal(bold.tagName, "b");
  assert.equal(bold.closingTagName, "b");
  assert.equal(bold.rawSource, "[b]x[/b]");
  assert.equal(bold.children.length, 1);
  const [text] = bold.children;
  assert.ok(text?.type === "steamText");
  assert.equal(text.value, "x");
});

test("empty opaque bodies retain empty values independently", () => {
  const parsed = parseSteamCommunityBbcode("[code][/code][noparse][/noparse]");
  assert.deepEqual(parsed.diagnostics, []);
  assert.equal(parsed.children.length, 2);
  const [code, noparse] = parsed.children;
  assert.ok(
    code?.type === "steamOpaqueTag" && noparse?.type === "steamOpaqueTag",
  );
  assert.deepEqual(
    [code.tagName, code.value, noparse.tagName, noparse.value],
    ["code", "", "noparse", ""],
  );
});

test("opaque and horizontal-rule whitespace retains normalized tag names and complete source positions", () => {
  const parts = [
    "[CODE \r\n]A\rB\nC[/CoDe \t]",
    "[hr \t][/HR ]",
    "[noparse \t]X[/NoParse \t]",
    "[/B \t]",
  ];
  const result = parseSteamCommunityBbcode(parts.join(""));
  assert.deepEqual(
    result.children.map((node) => node.rawSource),
    parts,
  );
  assert.deepEqual(
    result.children.map((node) => node.type),
    [
      "steamOpaqueTag",
      "steamTag",
      "steamOpaqueTag",
      "steamUnmatchedClosingTag",
    ],
  );
  assert.deepEqual(
    result.children.map((node) => ("tagName" in node ? node.tagName : "")),
    ["code", "hr", "noparse", "b"],
  );
  const first = result.children[0];
  assert.ok(first?.type === "steamOpaqueTag");
  assert.equal(first.value, "A\rB\nC");
  assert.equal(first.rawAttributes, " \r\n");
  assert.deepEqual(
    result.children.map((node) => node.sourceSpan),
    [
      {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 4, column: 11, offset: 23 },
      },
      {
        start: { line: 4, column: 11, offset: 23 },
        end: { line: 4, column: 23, offset: 35 },
      },
      {
        start: { line: 4, column: 23, offset: 35 },
        end: { line: 4, column: 47, offset: 59 },
      },
      {
        start: { line: 4, column: 47, offset: 59 },
        end: { line: 4, column: 53, offset: 65 },
      },
    ],
  );
  assert.deepEqual(
    result.diagnostics.map((d) => d.code),
    ["STEAM_UNMATCHED_CLOSING_TAG"],
  );
  assert.deepEqual(
    result.diagnostics[0]?.sourceSpan,
    result.children[3]?.sourceSpan,
  );
});

test("adjacent opaque and boundary constructs release depth and respect the exact node quota", () => {
  const source = "[code]A[/code][noparse]B[/noparse][hr][hr][/hr]";
  const result = parseSteamCommunityBbcode(source, {
    resourceLimits: { maxNestingDepth: 1, maxNodeCount: 4 },
  });
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.children.length, 4);
  assert.equal(result.children.map((node) => node.rawSource).join(""), source);
  assert.equal(
    parseSteamCommunityBbcode(source, { resourceLimits: { maxNodeCount: 3 } })
      .diagnostics[0]?.code,
    "STEAM_MAX_NODE_COUNT_EXCEEDED",
  );
});

test("an unmatched closer consumes a node in the exact public budget", () => {
  const source = "[/i][B]x[/b]";
  const atLimit = parseSteamCommunityBbcode(source, {
    resourceLimits: { maxNodeCount: 3 },
  });
  assert.deepEqual(
    atLimit.children.map((node) => node.rawSource),
    ["[/i]", "[B]x[/b]"],
  );
  assert.deepEqual(
    atLimit.diagnostics.map(({ code }) => code),
    ["STEAM_UNMATCHED_CLOSING_TAG"],
  );
  const exceeded = parseSteamCommunityBbcode(source, {
    resourceLimits: { maxNodeCount: 2 },
  });
  assert.deepEqual(exceeded.children, []);
  assert.deepEqual(
    exceeded.diagnostics.map(({ code }) => code),
    ["STEAM_MAX_NODE_COUNT_EXCEEDED"],
  );
  assert.match(exceeded.diagnostics[0]?.message ?? "", /\bmaxNodeCount\b/);

  const next = parseSteamCommunityBbcode("[b]x[/b]", {
    resourceLimits: { maxNodeCount: 2 },
  });
  assert.deepEqual(next.diagnostics, []);
  assert.deepEqual(
    next.children.map((node) => node.rawSource),
    ["[b]x[/b]"],
  );
});

test("nested opaque and boundary tags consume their own depth allowance", () => {
  for (const inner of ["[code]x[/code]", "[noparse]x[/noparse]", "[hr]"]) {
    const source = "[b]" + inner + "[/b]";
    const atLimit = parseSteamCommunityBbcode(source, {
      resourceLimits: { maxNestingDepth: 2 },
    });
    assert.deepEqual(atLimit.diagnostics, [], inner);
    const [outer] = atLimit.children;
    assert.ok(outer?.type === "steamTag");
    assert.deepEqual(
      outer.children.map((node) => node.rawSource),
      [inner],
    );

    const exceeded = parseSteamCommunityBbcode(source, {
      resourceLimits: { maxNestingDepth: 1 },
    });
    assert.deepEqual(exceeded.children, [], inner);
    assert.deepEqual(
      exceeded.diagnostics.map(({ code }) => code),
      ["STEAM_MAX_NESTING_DEPTH_EXCEEDED"],
    );
    assert.match(exceeded.diagnostics[0]?.message ?? "", /\bmaxNestingDepth\b/);
  }

  const siblings = parseSteamCommunityBbcode("[b]x[/b][i]y[/i]", {
    resourceLimits: { maxNestingDepth: 1 },
  });
  assert.deepEqual(siblings.diagnostics, []);
  assert.deepEqual(
    siblings.children.map((node) => node.rawSource),
    ["[b]x[/b]", "[i]y[/i]"],
  );
});

test("parser diagnostic positions and endpoints are immutable", () => {
  const diagnostic = parseSteamCommunityBbcode("[/B]").diagnostics[0];
  assert.ok(diagnostic?.sourceSpan);
  assert.equal(Reflect.set(diagnostic, "message", "changed"), false);
  assert.equal(Reflect.set(diagnostic.sourceSpan, "start", {}), false);
  assert.equal(Reflect.set(diagnostic.sourceSpan.start, "line", 99), false);
  assert.equal(Reflect.set(diagnostic.sourceSpan.end, "offset", 99), false);
});

test("unfinished quoted attributes retain source and explain each syntax problem", () => {
  for (const quote of ['"', "'"]) {
    const source = `[url=${quote}https://example.org/unfinished`;
    const parsed = parseSteamCommunityBbcode(source);
    assert.equal(parsed.source, source);
    assert.equal(
      parsed.children.map((node) => node.rawSource).join(""),
      source,
    );
    assert.deepEqual(parsed.diagnostics.map((d) => d.code).sort(), [
      "STEAM_UNCLOSED_ATTRIBUTE_QUOTE",
      "STEAM_UNCLOSED_TAG",
      "STEAM_UNCLOSED_TAG_HEADER",
    ]);
    for (const diagnostic of parsed.diagnostics) {
      assert.notEqual(
        diagnostic.message.trim(),
        "",
        `Missing explanation: ${diagnostic.code}`,
      );
      assert.ok(diagnostic.sourceSpan);
    }
  }
});

test("an unfinished tag without attributes has no fabricated header span", () => {
  const parsed = parseSteamCommunityBbcode("[b");
  const [tag] = parsed.children;
  assert.ok(tag?.type === "steamTag");
  assert.equal(tag.headerClosed, false);
  assert.equal(tag.rawAttributes, "");
  assert.equal(tag.rawSource, "[b");
  assert.deepEqual(
    parsed.diagnostics.map(({ code, sourceSpan }) => [code, sourceSpan]),
    [
      [
        "STEAM_UNCLOSED_TAG",
        {
          start: { line: 1, column: 1, offset: 0 },
          end: { line: 1, column: 3, offset: 2 },
        },
      ],
      ["STEAM_UNCLOSED_TAG_HEADER", undefined],
    ],
  );
});

test("completed opaque and boundary headers use the exact UTF-8 attribute budget", () => {
  for (const source of [
    "[code=é]x[/code]",
    "[noparse=é]x[/noparse]",
    "[hr=é]",
  ]) {
    // The '=' is one byte and 'é' is two bytes.
    const accepted = parseSteamCommunityBbcode(source, {
      resourceLimits: { maxAttributeBytes: 3 },
    });
    assert.deepEqual(accepted.diagnostics, [], source);
    const [tag] = accepted.children;
    assert.ok(tag?.type === "steamTag" || tag?.type === "steamOpaqueTag");
    assert.equal(tag.rawAttributes, "=é");
    assert.equal(tag.rawSource, source);

    const rejected = parseSteamCommunityBbcode(source, {
      resourceLimits: { maxAttributeBytes: 2 },
    });
    assert.deepEqual(rejected.children, [], source);
    assert.deepEqual(
      rejected.diagnostics.map(({ code }) => code),
      ["STEAM_MAX_ATTRIBUTE_BYTES_EXCEEDED"],
    );
    assert.match(
      rejected.diagnostics[0]?.message ?? "",
      /\bmaxAttributeBytes\b/,
    );
  }

  const next = parseSteamCommunityBbcode("[b]x[/b]", {
    resourceLimits: { maxAttributeBytes: 2 },
  });
  assert.deepEqual(next.diagnostics, []);
  assert.deepEqual(
    next.children.map((node) => node.rawSource),
    ["[b]x[/b]"],
  );
});

test("an unfinished header counts only its attribute bytes and rejects overflow without a partial tree", () => {
  // The attribute text is =" followed by a two-byte UTF-8 character: four bytes.
  const source = 'prefix [url="é';
  const accepted = parseSteamCommunityBbcode(source, {
    resourceLimits: { maxAttributeBytes: 4 },
  });
  assert.equal(
    accepted.children.map((node) => node.rawSource).join(""),
    source,
  );
  assert.ok(
    accepted.diagnostics.some(
      (d) => d.code === "STEAM_UNCLOSED_ATTRIBUTE_QUOTE",
    ),
  );
  assert.ok(
    accepted.diagnostics.every(
      (d) => d.code !== "STEAM_MAX_ATTRIBUTE_BYTES_EXCEEDED",
    ),
  );

  const rejected = parseSteamCommunityBbcode(source, {
    resourceLimits: { maxAttributeBytes: 3 },
  });
  assert.equal(rejected.source, source);
  assert.deepEqual(rejected.children, []);
  assert.deepEqual(
    rejected.diagnostics.map((d) => d.code),
    ["STEAM_MAX_ATTRIBUTE_BYTES_EXCEEDED"],
  );
  assert.notEqual(rejected.diagnostics[0]?.message.trim(), "");
});
