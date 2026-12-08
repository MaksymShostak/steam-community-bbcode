// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import test from "node:test";
import {
  steamCommunityBbcodeToMdast,
  steamCommunityBbcodeToGfm,
} from "../src/index.js";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

/** @type {[string, string][]} */
const widgetCases = [
  ["youtube-widget", "https://www.youtube.com/watch?v=tax4e4hBBZc"],
  ["youtube-widget", "http://youtube.com/watch?v=tax4e4hBBZc"],
  ["youtube-widget", "https://youtu.be/A_b-19"],
  ["store-widget", "https://store.steampowered.com/app/457140/"],
  ["store-widget", "http://store.steampowered.com/app/12"],
  ["ugc-widget", "https://steamcommunity.com/sharedfiles/filedetails/?id=123"],
  ["ugc-widget", "https://steamcommunity.com/sharedfiles/filedetails?id=123"],
  [
    "inventory-widget",
    "https://steamcommunity.com/id/example/inventory/#440_2_123",
  ],
  [
    "inventory-widget",
    "https://steamcommunity.com/profiles/123/inventory#440_22_123",
  ],
  ["vimeo-widget", "https://vimeo.com/123"],
  ["vimeo-widget", "https://vimeo.com/123/"],
  ["sketchfab-widget", "https://sketchfab.com/3d-models/example"],
  ["sketchfab-widget", "https://sketchfab.com/3d-models/example/"],
];

for (const [kind, url] of widgetCases) {
  test(`a plain ${kind} URL retains its link destination and accounts for widget loss`, () => {
    const source = `😀 *literal*\r\n(${url}).`;
    const semantic = steamCommunityBbcodeToMdast(source);
    const paragraph = semantic.value.children[0];
    assert.ok(paragraph?.type === "paragraph");
    assert.equal(paragraph.children.length, 3);
    const [leading, link, trailing] = paragraph.children;
    assert.ok(
      leading?.type === "text" &&
        link?.type === "link" &&
        trailing?.type === "text",
    );
    assert.equal(link.url, url);
    assert.equal(link.data?.steamUrlWidget?.kind, kind);
    const linkStart = { line: 2, column: 2, offset: 15 };
    const linkEnd = {
      line: 2,
      column: url.length + 2,
      offset: url.length + 15,
    };
    assert.deepEqual(link.position, { start: linkStart, end: linkEnd });
    assert.equal(leading.value, "😀 *literal*\r\n(");
    assert.deepEqual(leading.position, {
      start: { line: 1, column: 1, offset: 0 },
      end: linkStart,
    });
    assert.equal(trailing.value, ").");
    assert.deepEqual(trailing.position, {
      start: linkEnd,
      end: { line: 2, column: url.length + 4, offset: url.length + 17 },
    });
    const outcome = semantic.coverage.constructs.find(
      (c) => c.constructId === `steam.renderer.${kind}`,
    );
    assert.ok(outcome);
    assert.equal(
      source.slice(
        outcome.sourceSpan.start.offset,
        outcome.sourceSpan.end.offset,
      ),
      url,
    );
    const result = steamCommunityBbcodeToGfm(source);
    const target = fromMarkdown(result.value).children[0];
    assert.ok(target?.type === "paragraph");
    assert.ok(target.children.some((n) => n.type === "link" && n.url === url));
    assert.ok(!target.children.some((n) => n.type === "emphasis"));
    assert.ok(
      result.diagnostics.some(
        (d) =>
          d.code === "STEAM_URL_WIDGET_LOWERED_TO_LINK" &&
          d.fidelity === "approximate",
      ),
    );
  });
}

test("opaque and linked text do not acquire nested URL widgets; deceptive hosts remain ordinary text", () => {
  const url = "https://store.steampowered.com/app/457140/";
  for (const source of [
    `[noparse]${url}[/noparse]`,
    `[code]${url}[/code]`,
    `[url=https://example.org]${url}[/url]`,
    "https://store.steampowered.com.evil.invalid/app/457140/",
    "https://www.youtube.com/ordinary-page",
  ]) {
    const result = steamCommunityBbcodeToMdast(source);
    assert.ok(
      !result.coverage.constructs.some((c) =>
        c.constructId.startsWith("steam.renderer."),
      ),
    );
  }
});

test("an otherwise recognized bare widget rejected by URL policy stays literal with its own span", () => {
  const refused = "https://www.youtube.com/watch?v=fixture\\part";
  const accepted = "https://vimeo.com/123";
  const source = "😀 notes\r\n" + refused + "\r\n" + accepted;
  const semantic = steamCommunityBbcodeToMdast(source);
  const paragraph = semantic.value.children[0];
  assert.ok(paragraph?.type === "paragraph");
  assert.equal(paragraph.children.length, 2);
  const [text, link] = paragraph.children;
  assert.ok(text?.type === "text" && link?.type === "link");
  assert.equal(text.value, "😀 notes\r\n" + refused + "\r\n");
  assert.equal(link.url, accepted);
  assert.deepEqual(link.position?.start, {
    line: 3,
    column: 1,
    offset: 12 + refused.length,
  });
  assert.deepEqual(
    semantic.coverage.constructs.map(({ constructId }) => constructId),
    ["steam.renderer.vimeo-widget"],
  );
  const warnings = semantic.diagnostics.filter(
    ({ code }) => code === "STEAM_UNSAFE_URL_PRESERVED",
  );
  assert.equal(warnings.length, 1);
  const warning = warnings[0];
  assert.ok(warning);
  assert.equal(warning.scope, "input");
  assert.equal(warning.fidelity, "unsupported");
  assert.equal(warning.severity, "warning");
  assert.equal("constructId" in warning, false);
  assert.deepEqual(warning.sourceSpan, {
    start: { line: 2, column: 1, offset: 10 },
    end: { line: 2, column: refused.length + 1, offset: 10 + refused.length },
  });
  const converted = steamCommunityBbcodeToGfm(source);
  assert.ok(converted.diagnostics.some(({ code }) => code === warning.code));
  const target = fromMarkdown(converted.value, {
    extensions: [gfm()],
    mdastExtensions: gfmFromMarkdown().map(
      ({ transforms: _transforms, ...syntax }) => syntax,
    ),
  }).children[0];
  assert.ok(target?.type === "paragraph");
  assert.deepEqual(
    target.children
      .filter((child) => child.type === "link")
      .map(({ url }) => url),
    [accepted],
  );
  assert.ok(
    target.children.some(
      (child) => child.type === "text" && child.value.includes(refused),
    ),
  );
});

test("the widget guard only diagnoses otherwise recognized matches", () => {
  const source = "Notes https://example.org/ordinary\\path";
  const results = [
    source,
    "Plain prose",
    "[noparse]https://www.youtube.com/watch?v=fixture\\part[/noparse]",
  ].map((text) => steamCommunityBbcodeToMdast(text));
  for (const result of results) {
    assert.equal(
      result.diagnostics.some(
        ({ code }) => code === "STEAM_UNSAFE_URL_PRESERVED",
      ),
      false,
    );
    assert.deepEqual(
      result.coverage.constructs.filter(({ constructId }) =>
        constructId.endsWith("-widget"),
      ),
      [],
    );
  }
});

test("widget recognition requires the recorded host, complete path and identifier family", () => {
  for (const url of [
    "https://example.org/watch?v=abc",
    "https://youtube.com/watch",
    "https://youtube.com/watch?v=",
    "https://youtube.com/other?v=abc",
    "https://youtu.be/",
    "https://youtu.be/a/b",
    "https://youtu.be/a.b",
    "https://youtube.com.evil.invalid/watch?v=abc",
    "https://user@youtube.com/watch?v=abc",
    "https://:secret@youtube.com/watch?v=abc",
    "https://store.steampowered.com/not/app/123/",
    "https://store.steampowered.com/app/abc/",
    "https://store.steampowered.com/app/123abc",
    "https://store.steampowered.com/app/",
    "https://steamcommunity.com/sharedfiles/filedetails/?id=abc",
    "https://steamcommunity.com/sharedfiles/filedetails/",
    "https://steamcommunity.com/sharedfiles/filedetails/extra?id=123",
    "https://steamcommunity.com/not/sharedfiles/filedetails?id=123",
    "https://example.org/sharedfiles/filedetails?id=123",
    "https://steamcommunity.com/sharedfiles/filedetails?id=abc123",
    "https://steamcommunity.com/sharedfiles/filedetails?id=123abc",
    "https://steamcommunity.com/id/example/inventory/#440_2_123abc",
    "https://steamcommunity.com/id/example/inventory/#440_2",
    "https://steamcommunity.com/id/example/inventory/#440_x_123",
    "https://steamcommunity.com/id/example/inventory/#note#440_2_123",
    "https://steamcommunity.com/id/example/inventory/",
    "https://steamcommunity.com/id/example/other/#440_2_123",
    "https://steamcommunity.com/id//inventory/#440_2_123",
    "https://steamcommunity.com/id/example/inventory/extra#440_2_123",
    "https://steamcommunity.com/not/id/example/inventory/#440_2_123",
    "https://vimeo.com/123abc",
    "https://vimeo.com/extra/123",
    "https://vimeo.com/123/extra",
    "https://example.org/123",
    "https://sketchfab.com/3d-models/",
    "https://sketchfab.com/3d-models/a/b",
    "https://sketchfab.com/not/3d-models/a",
    "https://example.org/3d-models/house",
    "ftp://vimeo.com/123",
    "//vimeo.com/123",
    "vimeo.com/123",
    "mailto:vimeo.com/123",
  ]) {
    const result = steamCommunityBbcodeToMdast(url);
    assert.deepEqual(result.coverage.constructs, [], url);
    const paragraph = result.value.children[0];
    assert.ok(paragraph?.type === "paragraph");
    assert.deepEqual(
      paragraph.children.map((child) =>
        child.type === "text" ? child.value : child.type,
      ),
      [url],
    );
  }
});

test("multiple widgets retain all intervening prose, labels and source endpoints", () => {
  const first = "https://vimeo.com/12";
  const second = "https://youtu.be/Ab-12";
  for (const [prefix, suffix] of [
    ["", ""],
    ["before ", " after"],
  ]) {
    const source = `${prefix}${first} and ${second}${suffix}`;
    const result = steamCommunityBbcodeToMdast(source);
    const paragraph = result.value.children[0];
    assert.ok(paragraph?.type === "paragraph");
    assert.deepEqual(
      paragraph.children.map((child) => child.type),
      [
        ...(prefix ? ["text"] : []),
        "link",
        "text",
        "link",
        ...(suffix ? ["text"] : []),
      ],
    );
    assert.equal(
      paragraph.children
        .map((child) =>
          child.type === "text"
            ? child.value
            : child.type === "link"
              ? child.url
              : child.type,
        )
        .join(""),
      source,
    );
    const links = paragraph.children.filter((child) => child.type === "link");
    assert.deepEqual(
      links.map((link) => link.url),
      [first, second],
    );
    for (const link of links) {
      const offset = source.indexOf(link.url);
      const position = {
        start: { line: 1, column: offset + 1, offset },
        end: {
          line: 1,
          column: offset + link.url.length + 1,
          offset: offset + link.url.length,
        },
      };
      assert.deepEqual(link.position, position);
      assert.deepEqual(link.children, [
        { type: "text", value: link.url, position },
      ]);
    }
  }
});

test("a bare widget inside formatting has no empty neighboring text nodes", () => {
  const url = "https://vimeo.com/12";
  const result = steamCommunityBbcodeToMdast("[b]" + url + "[/b]");
  const [paragraph] = result.value.children;
  assert.ok(paragraph?.type === "paragraph");
  const [strong] = paragraph.children;
  assert.ok(strong?.type === "strong");
  assert.deepEqual(
    strong.children.map((node) => node.type),
    ["link"],
  );
  const [link] = strong.children;
  assert.ok(link?.type === "link");
  assert.equal(link.url, url);
});
