// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  writeFile,
  lstat,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { checkDocumentationLinks } from "./check-documentation-links.js";
import { registry } from "./release-artifacts.js";
import {
  nodeDeclarationEnvironment,
  verifyNodeDeclarationResolution,
} from "./node-declaration-environment.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const npmCli = process.env["npm_execpath"];
assert.ok(npmCli, "Use npm run test:package.");
const { values } = parseArgs({
  options: {
    output: { type: "string" },
    "require-existing-output": { type: "boolean", default: false },
    coordinate: { type: "string" },
    integrity: { type: "string" },
    audit: { type: "boolean", default: false },
    archive: { type: "string" },
    "node-types": { type: "string" },
    runtime: { type: "string" },
  },
});
const artifacts = values.output
  ? resolve(values.output)
  : join(root, "artifacts");
// The registry verifier owns the staging directory. Its child must not
// recreate an abandoned pathname after that invocation's output is moved.
if (values["require-existing-output"])
  assert.ok(
    (await lstat(artifacts)).isDirectory(),
    "Consumer output must be an existing directory.",
  );
else await mkdir(artifacts, { recursive: true });

/** @param {string[]} args @param {string} cwd @param {string} [input] @param {string} [executable] */
function runBytes(args, cwd, input = "", executable = process.execPath) {
  const result = spawnSync(executable, args, {
    cwd,
    input,
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  assert.equal(
    result.status,
    0,
    result.error?.message ??
      result.stdout.toString("utf8") + result.stderr.toString("utf8"),
  );
  return result;
}

/** @param {string[]} args @param {string} cwd @param {string} [input] @param {string} [executable] */
function run(args, cwd, input, executable) {
  return runBytes(args, cwd, input, executable).stdout.toString("utf8");
}

const runtime = values.runtime ? resolve(values.runtime) : process.execPath;
const runtimeVersion = run(["--version"], root, "", runtime).trim();

/** @type {unknown} */
let entry;
let subject = values.coordinate;
const environment = values["node-types"]
  ? nodeDeclarationEnvironment(values["node-types"])
  : undefined;
if (values.archive) {
  assert.equal(
    subject,
    undefined,
    "Archive and registry coordinate are exclusive.",
  );
  assert.equal(values.integrity, undefined);
  subject = resolve(values.archive);
} else if (subject === undefined) {
  assert.equal(
    values.integrity,
    undefined,
    "--integrity belongs to exact public-coordinate verification.",
  );
  run([npmCli, "run", "check:format"], root);
  run([npmCli, "run", "build"], root);
  /** @type {unknown} */
  const packed = JSON.parse(
    run(
      [
        npmCli,
        "pack",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        artifacts,
      ],
      root,
    ),
  );
  assert.ok(packed && typeof packed === "object" && !Array.isArray(packed));
  assert.deepEqual(Object.keys(packed), ["steam-community-bbcode"]);
  assert.ok("steam-community-bbcode" in packed);
  entry = packed["steam-community-bbcode"];
  assert.ok(
    entry &&
      typeof entry === "object" &&
      "filename" in entry &&
      typeof entry.filename === "string",
  );
  assert.equal(basename(entry.filename), entry.filename);
  subject = join(artifacts, entry.filename);
} else {
  assert.ok(subject.startsWith("steam-community-bbcode@"));
  assert.ok(
    values.integrity,
    "Public consumers must be bound to the retained archive integrity.",
  );
  for (const credential of ["NPM_TOKEN", "NODE_AUTH_TOKEN"]) {
    assert.ok(
      !process.env[credential],
      "Public registry qualification must run without npm publication credentials.",
    );
  }
}
const archiveSha256 = values.coordinate
  ? undefined
  : createHash("sha256")
      .update(await readFile(subject))
      .digest("hex");
const consumer = await mkdtemp(join(tmpdir(), "steam-bbcode-consumer-"));
try {
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify({
      name: "steam-community-bbcode-release-consumer",
      version: "0.0.0",
      private: true,
      type: "module",
    }),
  );
  const registryArgs = values.coordinate
    ? [`--registry=${registry}`, "--cache", join(consumer, "cache")]
    : [];
  run(
    [
      npmCli,
      "install",
      "--ignore-scripts",
      "--omit=dev",
      "--no-audit",
      "--no-fund",
      ...registryArgs,
      subject,
    ],
    consumer,
  );
  const installed = join(consumer, "node_modules", "steam-community-bbcode");
  await writeFile(
    join(artifacts, "consumer-package-lock.json"),
    await readFile(join(consumer, "package-lock.json")),
  );
  /** @type {{name: string, version: string, private?: boolean, license: string, scripts?: Record<string, string>, bin?: Record<string, string>}} */
  const manifest = JSON.parse(
    await readFile(join(installed, "package.json"), "utf8"),
  );
  assert.equal(manifest.name, "steam-community-bbcode");
  assert.equal(manifest.license, "AGPL-3.0-only");
  if (values.coordinate) {
    assert.equal(
      `${manifest.name}@${manifest.version}`,
      values.coordinate,
      "Install the exact public version, not a tag or range.",
    );
    /** @type {{packages: Record<string, {integrity?: string}>}} */
    const lock = JSON.parse(
      await readFile(join(consumer, "package-lock.json"), "utf8"),
    );
    assert.equal(
      lock.packages["node_modules/steam-community-bbcode"]?.integrity,
      values.integrity,
      "The installed public consumer must use the exact qualified archive.",
    );
  }
  assert.ok(
    (await readFile(join(installed, "LICENSE"), "utf8")).includes(
      "GNU AFFERO GENERAL PUBLIC LICENSE",
    ),
  );
  for (const hook of ["preinstall", "install", "postinstall", "prepare"]) {
    assert.equal(
      manifest.scripts?.[hook],
      undefined,
      "Consumers must not compile during installation.",
    );
  }
  for (const excluded of [
    "test",
    "tests",
    "scripts",
    "comparison",
    "node_modules",
    "tooling",
    ".github",
    ".sdlc",
    "spec",
    "docs/plans",
    "docs/migration",
  ]) {
    assert.equal(
      await lstat(join(installed, excluded)).catch(() => undefined),
      undefined,
      `Unexpected installed development path: ${excluded}`,
    );
  }
  assert.deepEqual(
    await readdir(join(installed, "docs")),
    ["third-party-notices.md"],
    "The installed package retains notices, not repository documentation.",
  );
  await checkDocumentationLinks(pathToFileURL(installed + sep));
  const mapNames = (
    await readdir(join(installed, "types"), { recursive: true })
  ).filter((name) => name.endsWith(".map"));
  assert.ok(mapNames.length > 0);
  for (const name of mapNames) {
    const mapPath = join(installed, "types", name);
    /** @type {{sources: string[], sourceRoot?: string}} */
    const map = JSON.parse(await readFile(mapPath, "utf8"));
    for (const source of map.sources) {
      const target = resolve(dirname(mapPath), map.sourceRoot ?? "", source);
      assert.ok(target.startsWith(join(installed, "src") + sep));
      assert.ok(
        (await lstat(target)).isFile(),
        "Declaration maps must resolve inside the shipped source.",
      );
    }
  }
  // Execute the authored consumer against the archive's actual runtime exports.
  await writeFile(
    join(consumer, "consumer.js"),
    await readFile(
      new URL(
        "../test/package-consumers/javascript/public-api.js",
        import.meta.url,
      ),
    ),
  );
  run(["consumer.js"], consumer, "", runtime);
  assert.equal(manifest.bin?.["steam-community-bbcode"], "src/cli.js");
  assert.ok(
    (await readFile(join(installed, "src", "cli.js"), "utf8")).startsWith(
      "#!/usr/bin/env node\n",
    ),
  );
  const installedHelp = run(
    [npmCli, "exec", "--offline", "--", "steam-community-bbcode", "--help"],
    consumer,
  );
  assert.match(installedHelp, /to-steam.*partial/iu);
  // npm checks the installed command registration above. Execute the shipped CLI
  // with the selected consumer runtime, independently of the publisher's tools.
  const cli = join(installed, "src", "cli.js");
  assert.match(
    run([cli, "--help"], consumer, "", runtime),
    /to-steam.*partial/iu,
  );
  const installedConversion = run(
    [cli, "to-gfm"],
    consumer,
    "[b]B[/b]",
    runtime,
  );
  assert.equal(installedConversion, "**B**\n");
  const installedFormatting = run(
    [cli, "to-gfm", "--fail-on=approximate"],
    consumer,
    "[b]a[b]b[/b][/b]\n\n[strike] D [/strike]",
    runtime,
  );
  assert.equal(installedFormatting, "**ab**\n\n~~&#x20;D&#x20;~~\n");
  const installedAdjacent = run(
    [cli, "to-gfm", "--fail-on=approximate"],
    consumer,
    "a[i][b]b[/b][/i][i]c[/i]",
    runtime,
  );
  assert.equal(installedAdjacent, "&#x61;**_b_**_c_\n");
  const installedCoverage = runBytes(
    [cli, "coverage", "--format=json"],
    consumer,
    "",
    runtime,
  );
  const windowsRoot = process.env["SystemRoot"] || process.env["windir"];
  const windowsShell = windowsRoot
    ? join(windowsRoot, "System32", "cmd.exe")
    : "cmd.exe";
  const registeredCoverage =
    process.platform === "win32"
      ? runBytes(
          [
            "/d",
            "/c",
            ".\\node_modules\\.bin\\steam-community-bbcode.cmd",
            "coverage",
            "--format=json",
          ],
          consumer,
          "",
          windowsShell,
        )
      : runBytes(
          ["coverage", "--format=json"],
          consumer,
          "",
          resolve(consumer, "node_modules", ".bin", "steam-community-bbcode"),
        );
  const packagedCoverage = await readFile(join(installed, "coverage.json"));
  for (const coverage of [installedCoverage, registeredCoverage]) {
    assert.ok(
      coverage.stdout.equals(packagedCoverage),
      "Installed CLI stdout must match its packaged conformance report bytes.",
    );
    assert.equal(coverage.stderr.length, 0);
  }
  /** @type {{registryConstructCount: number}} */
  const coverageReport = JSON.parse(installedCoverage.stdout.toString("utf8"));
  assert.equal(coverageReport.registryConstructCount, 39);
  const contractRoot = new URL("../test/type-contracts/", import.meta.url);
  const contracts = (await readdir(contractRoot)).filter((name) =>
    name.endsWith(".mts"),
  );
  assert.ok(contracts.length > 0);
  for (const name of contracts) {
    await writeFile(
      join(consumer, name),
      await readFile(new URL(name, contractRoot)),
    );
  }
  await writeFile(
    join(consumer, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        exactOptionalPropertyTypes: true,
        noEmit: true,
        module: "NodeNext",
        moduleResolution: "NodeNext",
        types: environment ? ["node"] : [],
        ...(environment ? { typeRoots: environment.typeRoots } : {}),
      },
      include: ["*.mts"],
    }),
  );
  // The publisher provides the compiler; type resolution occurs in the isolated
  // consumer, where only tarball dependencies exist. There is no workspace hoist.
  if (environment) {
    const files = run(
      [
        join(root, "node_modules", "typescript", "bin", "tsc"),
        "--project",
        join(consumer, "tsconfig.json"),
        "--listFilesOnly",
      ],
      consumer,
    );
    verifyNodeDeclarationResolution(files.split(/\r?\n/), environment.nodeRoot);
    await writeFile(join(artifacts, "consumer-declaration-files.log"), files);
  }
  run(
    [
      join(root, "node_modules", "typescript", "bin", "tsc"),
      "--project",
      join(consumer, "tsconfig.json"),
    ],
    consumer,
  );
  if (values.audit) {
    const audit = spawnSync(
      process.execPath,
      [
        npmCli,
        "audit",
        "--omit=dev",
        "--audit-level=low",
        "--json",
        ...registryArgs,
      ],
      {
        cwd: consumer,
        encoding: "utf8",
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
      },
    );
    await writeFile(join(artifacts, "production-audit.json"), audit.stdout);
    assert.equal(
      audit.status,
      0,
      audit.error?.message ?? audit.stdout + audit.stderr,
    );
    await writeFile(
      join(artifacts, "production.cdx.json"),
      run(
        [
          npmCli,
          "sbom",
          "--omit=dev",
          "--ignore-scripts",
          "--sbom-format=cyclonedx",
        ],
        consumer,
      ),
    );
  }
  if (values.coordinate) {
    await writeFile(
      join(artifacts, "signature-audit.json"),
      run(
        [
          npmCli,
          "audit",
          "signatures",
          "--json",
          "--include-attestations",
          ...registryArgs,
        ],
        consumer,
      ),
    );
  }
  if (archiveSha256)
    assert.equal(
      createHash("sha256")
        .update(await readFile(subject))
        .digest("hex"),
      archiveSha256,
      "Consumer qualification must preserve the retained archive.",
    );
  /** @type {{version: string}} */
  const compiler = JSON.parse(
    await readFile(join(root, "node_modules/typescript/package.json"), "utf8"),
  );
  await writeFile(
    join(artifacts, "consumer-report.json"),
    JSON.stringify(
      {
        result: "PASS",
        runtime: runtimeVersion,
        toolingRuntime: process.version,
        npm: run([npmCli, "--version"], root).trim(),
        platform: process.platform,
        architecture: process.arch,
        runnerImage: process.env["ImageOS"],
        runnerImageVersion: process.env["ImageVersion"],
        archiveSha256,
        nodeDeclarations: environment?.version,
        package: {
          name: manifest.name,
          version: manifest.version,
          private: manifest.private === true,
          license: manifest.license,
        },
        javascript: "PASS",
        cli: "PASS",
        declarations: "PASS",
        compiler: `TypeScript ${compiler.version}`,
        productionAudit: values.audit ? "PASS" : "NOT_RUN",
        signatureAudit: values.coordinate ? "PASS" : "NOT_RUN",
      },
      null,
      2,
    ) + "\n",
  );
  if (entry)
    await writeFile(
      join(artifacts, "pack-actual.json"),
      JSON.stringify(entry, null, 2) + "\n",
    );
  console.log(`Installed JavaScript/type consumer smoke passed: ${subject}`);
} finally {
  const target = resolve(consumer);
  assert.equal(dirname(target), resolve(tmpdir()));
  assert.ok(basename(target).startsWith("steam-bbcode-consumer-"));
  await rm(target, { recursive: true });
}
