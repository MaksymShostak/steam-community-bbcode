// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import test from "node:test";
import { primaryTagAttribute } from "../src/steam/primary-tag-attribute.js";

test("primary tag attributes require an equals prefix", () => {
  assert.equal(primaryTagAttribute(" \t"), undefined);
  assert.equal(primaryTagAttribute(" name=Steam Guide "), undefined);
});

test("unquoted primary tag attributes trim surrounding whitespace", () => {
  assert.equal(primaryTagAttribute(" \t=  Steam Guide  \n"), "Steam Guide");
  assert.equal(primaryTagAttribute(" =  "), "");
});

test("quoted primary tag attributes preserve their body", () => {
  assert.equal(
    primaryTagAttribute(` = "  Alex's Guide  " `),
    "  Alex's Guide  ",
  );
  assert.equal(primaryTagAttribute(` = '  The "Guide"  ' `), '  The "Guide"  ');
  assert.equal(primaryTagAttribute(`=""`), "");
  assert.equal(primaryTagAttribute(`=''`), "");
});

test("primary tag attributes reject malformed quoting", () => {
  for (const rawAttributes of [
    `="`,
    `='`,
    `="Steam Guide`,
    `='Steam Guide"`,
    `="Steam" "Guide"`,
    `='Steam' 'Guide'`,
    `=Steam Guide"`,
    `=Steam's Guide`,
  ]) {
    assert.equal(primaryTagAttribute(rawAttributes), undefined, rawAttributes);
  }
});
