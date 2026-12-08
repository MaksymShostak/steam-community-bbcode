// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Reviewed target presentation, never regenerated from a live response.
 * @typedef {object} GithubRenderingScenario
 * @property {'presentation' | 'literal-autolinks' | 'flow-whitespace'} name
 * @property {(convert: typeof import('../src/index.js').steamCommunityBbcodeToGfm) => string} markdown
 * @property {string} expectedHtml
 * @property {string} [source]
 * @property {string} [expectedMarkdown]
 */
const flowSource =
  "[h1]Title[/h1]\n\nBody\n\n[hr][/hr]\n[list]\n[*] One\n[*] Two\n[/list]\n[noparse]  [sd]  [Fixed]  [/noparse]";

/** @type {GithubRenderingScenario[]} */
const githubRenderingScenarios = [
  {
    name: "presentation",
    markdown: (convert) =>
      [
        "Candidate U: <u>Underlined</u>",
        "Candidate INS: <ins>Inserted</ins>",
        convert(
          "[spoiler][b]Hidden[/b] *literal* <script>alert(1)</script>[/spoiler]",
        ).value,
        convert(
          "[table][tr][th]H[/th][/tr][tr][td][strike]Old[/strike][/td][/tr][/table]",
        ).value,
      ].join("\n\n"),
    expectedHtml: [
      "<p>Candidate U: Underlined</p>",
      "<p>Candidate INS: <ins>Inserted</ins></p>",
      "<details>",
      "<summary>Spoiler</summary>",
      "<p><strong>Hidden</strong> *literal* &lt;script&gt;alert(1)&lt;/script&gt;</p>",
      "</details>",
      '<markdown-accessiblity-table><table role="table">',
      "<thead>",
      "<tr>",
      "<th>H</th>",
      "</tr>",
      "</thead>",
      "<tbody>",
      "<tr>",
      "<td><del>Old</del></td>",
      "</tr>",
      "</tbody>",
      "</table></markdown-accessiblity-table>",
    ].join("\n"),
  },
  {
    name: "literal-autolinks",
    markdown: (convert) =>
      [
        "Escaped: https\\://example.org/path",
        "Entity: https&#x3A;//example.org/path",
        convert("[noparse]https://example.org/path[/noparse]").value,
        convert("[img]https://example.org/image.png").value,
      ].join("\n\n"),
    expectedHtml: [
      "<p>Escaped: https://example.org/path</p>",
      "<p>Entity: https://example.org/path</p>",
      "<p>https://example.org/path</p>",
      "<p>[img]https://example.org/image.png</p>",
    ].join("\n"),
  },
  {
    name: "flow-whitespace",
    source: flowSource,
    markdown: (convert) => convert(flowSource).value,
    expectedMarkdown:
      "# Title\n\nBody\n\n***\n\n* One\n* Two\n\n&#32;&#32;[sd]  [Fixed]&#32;&#32;\n",
    expectedHtml:
      "<h1>Title</h1>\n<p>Body</p>\n<hr>\n<ul>\n<li>One</li>\n<li>Two</li>\n</ul>\n<p>  [sd]  [Fixed]  </p>",
  },
];

/**
 * The producer and the reporter share this selection. Markdown construction
 * runs only in the producer, so the reporter can run after a setup failure.
 * @param {string} selection
 */
export function selectGithubRenderingScenarios(selection = "all") {
  if (selection === "all") return githubRenderingScenarios;
  const scenario = githubRenderingScenarios.find(
    ({ name }) => name === selection,
  );
  if (!scenario) throw new Error("Unknown rendering scenario.");
  return [scenario];
}

/** @typedef {'primary' | 'reference'} GithubRenderRole */

/** @param {GithubRenderRole} role */
export function githubRenderEvidenceFiles(role) {
  const prefix = role === "reference" ? "reference-" : "";
  return {
    request: prefix + "request.md",
    response: prefix + "response.html",
    provenance: prefix + "provenance.json",
  };
}

/** Normalize transport whitespace without erasing text padding. @param {string} html @returns {string} */
export function normalizeGithubRenderedHtml(html) {
  return html.replaceAll("\r\n", "\n").replace(/\n+$/u, "");
}
