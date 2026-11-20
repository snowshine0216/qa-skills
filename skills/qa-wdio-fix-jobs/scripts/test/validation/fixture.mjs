import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { canonicalLeanJson } from "../../../../../lib/canonical-json.mjs";
import { reuseEvidenceDigest } from "../../../../../lib/wdio/reuse/readReuseEvidence.mjs";

export const SPEC = "tests/wdio/specs/feature/example.spec.js";
export const OWNER = "tests/wdio/pageObjects/feature/Owner.js";
export const HELPER = "tests/wdio/specs/feature/helper.js";
export const RETIRED_SPEC = "tests/wdio/specs/feature/retired.spec.js";
const RUN_SCRIPT = resolve("skills/qa-wdio-fix-jobs/scripts/run.sh");
const CHECKER = "tests/wdio/scripts/spec-architecture/check.mjs";
const INSTALLER = "tests/wdio/scripts/spec-architecture/installHook.mjs";
const OWNER_SOURCE = "export default class Owner { existingMethod() {} }\n";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const write = (root, path, value) => {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, value);
};
const git = (cwd, args) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const checkerSource = `#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const args = process.argv.slice(2)
const specs = args.flatMap((arg, index) => arg === '--spec' ? [args[index + 1]] : [])
const files = specs.sort().map((path) => ({ path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }))
const bad = specs.find((path) => readFileSync(path, 'utf8').includes('BAD_SELECTOR'))
const issues = bad ? [{ ruleId: 'raw-selector', path: bad, line: 1, column: 1, message: 'fixture violation' }] : []
const emptyFailure = specs.some((path) => readFileSync(path, 'utf8').includes('EMPTY_FAILURE'))
console.log(JSON.stringify({ schemaVersion: 'wdio-spec-architecture/v1', ok: issues.length === 0 && !emptyFailure, issues, files, sourceMode: 'worktree' }))
process.exitCode = issues.length === 0 && !emptyFailure ? 0 : 3
`;

const installerSource = `#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const marker = join(root, '.git', 'fix-hook-installed')
if (process.argv[2] === '--install') writeFileSync(marker, 'installed')
const ok = existsSync(marker)
console.log(JSON.stringify({ ok, status: ok ? 'installed' : 'missing', hook: join(root, '.git', 'hooks', 'pre-commit'), backup: join(root, '.git', 'hooks', 'pre-commit.wdio-spec-architecture-backup') }))
process.exitCode = ok ? 0 : 3
`;

const authorization = (revision) => ({
  source_revision: revision,
  spec_paths: [SPEC],
  config_path: "",
  declared_changes: [{ path: SPEC, action: "modify" }],
  selected_cases: [
    {
      id: "TC_FIX_01",
      procedure: {
        steps: [
          {
            action: "Open the existing surface",
            expected: "The surface opens",
          },
        ],
      },
    },
  ],
});

const evidence = (revision) => ({
  version: "wdio-page-object-reuse/v1",
  sourceRevision: revision,
  newPageObjectFiles: [],
  operations: [
    {
      id: "open-surface",
      caseStepRefs: ["TC_FIX_01#1"],
      behavior: "Open the existing surface",
      searches: [
        "rg -n existingMethod tests/wdio/specs tests/wdio/pageObjects",
      ],
      similarSpecs: [{ path: SPEC, line: 1 }],
      candidates: [
        {
          path: OWNER,
          method: "existingMethod",
          sourceSha256: sha256(OWNER_SOURCE),
          compatibility: "Existing owner and behavior match",
        },
      ],
      decision: "reuse_existing",
      ownerPath: OWNER,
      method: "existingMethod",
      minimalChange: "",
      newSurfaceReason: "",
    },
  ],
});

export function createValidationFixture() {
  const worktree = mkdtempSync(join(tmpdir(), "fix-validation-web-"));
  const runDir = mkdtempSync(join(tmpdir(), "fix-validation-run-"));
  git(worktree, ["init", "-q"]);
  git(worktree, ["config", "user.email", "qa@example.test"]);
  git(worktree, ["config", "user.name", "QA"]);
  write(worktree, SPEC, "editor.existingMethod()\n");
  write(worktree, RETIRED_SPEC, "editor.retiredMethod()\n");
  write(worktree, OWNER, OWNER_SOURCE);
  write(worktree, CHECKER, checkerSource);
  write(worktree, INSTALLER, installerSource);
  git(worktree, ["add", "."]);
  git(worktree, ["commit", "-qm", "source"]);
  const revision = git(worktree, ["rev-parse", "HEAD"]);
  const reuse = evidence(revision);
  const auth = authorization(revision);
  write(
    runDir,
    "context/source_inventory.json",
    JSON.stringify({
      checkout_root: worktree,
      wdio_paths: [OWNER, SPEC],
    }),
  );
  write(runDir, "context/page_object_reuse.json", JSON.stringify(reuse));
  write(runDir, "work/fix_plan.md", "# Approved fixture plan\n");
  const plan = {
    version: "qa-wdio-fix-plan/v1",
    authorization: auth,
    approval: {
      approved: true,
      approved_at: "2026-09-21T00:00:00.000Z",
      authorization_digest: `sha256:${sha256(canonicalLeanJson(auth))}`,
      human_plan_sha256: `sha256:${sha256(readFileSync(join(runDir, "work/fix_plan.md")))}`,
      reuse_digest: reuseEvidenceDigest(reuse),
    },
  };
  write(runDir, "work/fix_plan.json", JSON.stringify(plan));
  writeFileSync(join(worktree, ".git", "fix-hook-installed"), "installed");
  write(worktree, SPEC, "editor.existingMethod(); editor.verifyResult()\n");
  return {
    worktree,
    runDir,
    planPath: join(runDir, "work/fix_plan.json"),
    evidencePath: join(runDir, "context/page_object_reuse.json"),
    humanPlanPath: join(runDir, "work/fix_plan.md"),
  };
}

export const runFix = (fixture, args, options = {}) =>
  spawnSync("bash", [RUN_SCRIPT, ...args], {
    cwd: resolve("."),
    encoding: "utf8",
    ...options,
  });

export const validateArgs = (fixture) => [
  "validate",
  "--worktree",
  fixture.worktree,
  "--spec",
  SPEC,
  "--reuse-evidence",
  fixture.evidencePath,
  "--plan",
  fixture.planPath,
];

export const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
export const writeJson = (path, value) =>
  writeFileSync(path, JSON.stringify(value));
export const refreshAuthorizationDigest = (path, plan) => {
  plan.approval.authorization_digest = `sha256:${sha256(canonicalLeanJson(plan.authorization))}`;
  writeJson(path, plan);
};
export { write };

// ADR 0055: the same fixture with an approved-draft plan: the automation-review approval reference instead of
// the human digests, and a proposals list.
export const APPROVED_CASE = "afternoon:2026-11-19:wdio-jenkins:Menubar:TC_FIX_01";
export function approvedDraftFixture() {
  const fixture = createValidationFixture();
  const plan = readJson(fixture.planPath);
  writeJson(fixture.planPath, {
    version: plan.version,
    authorization: plan.authorization,
    proposals: [{ kind: "assertion", summary: "expect the new title text" }],
    approval: {
      mode: "approved-draft",
      areview_run: join(fixture.runDir, "areview-run"),
      case_id: APPROVED_CASE,
      approved_at: "2026-11-20T09:00:00Z",
    },
  });
  return fixture;
}
