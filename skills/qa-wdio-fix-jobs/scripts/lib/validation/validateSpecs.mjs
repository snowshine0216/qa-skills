#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRepositoryHook } from "../../../../../lib/wdio/repositoryHook.mjs";
import { checkRepositorySpecs } from "../../../../../lib/wdio/repositoryCheck.mjs";
import { verifyReusePlan } from "../../../../../lib/wdio/reuse/reuseAuthorization.mjs";
import { changedOperationErrors, readChangedPaths } from "./changedPaths.mjs";
import { readPlanAuthorization } from "./planAuthorization.mjs";
import { APPROVED_DRAFT, MODES, inScope } from "../approved/planMode.mjs";

const scopeErrors = (changes, authorization) =>
  changes
    .filter(({ path }) => !inScope(authorization)(path))
    .map(({ path }) => `changed path ${path} is not a selected spec or a page object`);

const VERSION = "qa-wdio-fix-validation/v1";
const architectureErrors = (result) => {
  const adapter = Array.isArray(result?.errors) ? result.errors : [];
  const policy =
    result?.ok === false && Array.isArray(result.issues)
      ? result.issues.map(
          (issue) =>
            `repository architecture ${issue.ruleId} at ${issue.path}:${issue.line}:${issue.column}: ${issue.message}`,
        )
      : [];
  const unknownFailure =
    result?.ok === false && adapter.length === 0 && policy.length === 0
      ? ["repository architecture reported failure without diagnostics"]
      : [];
  return [...adapter, ...policy, ...unknownFailure];
};

function baseReport() {
  return {
    version: VERSION,
    ok: false,
    errors: [],
    changedPaths: [],
    reuse: { ok: false, digest: null },
    hook: { ok: false },
    architecture: { ok: false, sourceMode: "worktree", issues: [], files: [] },
  };
}

async function reuseResult({ plan, changed, worktreePath, mode, gitIsolation }) {
  const reuse = await verifyReusePlan({
    runDir: plan.runDir,
    contract: plan.authorization,
    checkoutRoot: worktreePath,
    changedPaths: changed.map(({ path }) => path),
    gitIsolation,
  });
  const errors = [...(reuse.errors ?? [])];
  // approved-draft (ADR 0055): no person approved the reuse table, so there is no digest to match.
  if (
    mode !== APPROVED_DRAFT &&
    reuse.digest &&
    reuse.digest !== plan.approval.reuse_digest
  ) {
    errors.push(
      "approval reuse digest does not match current page_object_reuse.json",
    );
  }
  if (
    reuse.evidence?.sourceRevision &&
    reuse.evidence.sourceRevision !== plan.authorization.source_revision
  ) {
    errors.push(
      "reuse evidence sourceRevision does not match fix plan source_revision",
    );
  }
  return { value: { ok: reuse.ok, digest: reuse.digest ?? null }, errors };
}

function checkerPaths(specPaths, changes) {
  const changedSources = changes
    .filter(
      ({ path, action }) =>
        action !== "delete" &&
        path.startsWith("tests/wdio/specs/") &&
        /\.(?:js|ts)$/.test(path),
    )
    .map(({ path }) => path);
  return [...new Set([...specPaths, ...changedSources])].sort();
}

// env: approved-draft passes the scrubbed environment with the pinned gitdir (Checkpoint F H2(d)); the human path
// passes none and the scripts inherit the caller's environment as before.
function repositoryResults({ worktreePath, specPaths, changes, env }) {
  const hook = checkRepositoryHook({ worktreePath, env });
  const architecture = checkRepositorySpecs({
    worktreePath,
    specPaths: checkerPaths(specPaths, changes),
    sourceMode: "worktree",
    env,
  });
  const hookErrors =
    hook.ok === true || (hook.errors ?? []).length > 0
      ? []
      : ["repository hook reported failure without diagnostics"];
  return {
    hook,
    architecture,
    errors: [
      ...(hook.errors ?? []),
      ...hookErrors,
      ...architectureErrors(architecture),
    ],
  };
}

export async function validateSpecs({
  worktreePath,
  specPaths,
  reuseEvidencePath,
  planPath,
  mode = null,
  gitIsolation,
  repositoryEnv,
} = {}) {
  const report = { ...baseReport(), ...(mode ? { mode } : {}) };
  const plan = await readPlanAuthorization({
    planPath,
    reuseEvidencePath,
    specPaths,
    mode,
  });
  if (!plan.ok) return { ...report, errors: plan.errors };
  const changed = await readChangedPaths({
    worktreePath,
    sourceRevision: plan.authorization.source_revision,
    gitIsolation,
  });
  if (!changed.ok) return { ...report, errors: changed.errors };
  const operations = changedOperationErrors(
    changed.changes,
    plan.authorization.declared_changes,
  );
  // approved-draft (ADR 0055, security audit): an undeclared or out-of-scope change stops here, before the
  // reuse check and the repository hook / checker, which run scripts of the (agent-edited) worktree.
  const unscoped = mode === APPROVED_DRAFT ? scopeErrors(changed.changes, plan.authorization) : [];
  if (mode === APPROVED_DRAFT && operations.length + unscoped.length > 0) {
    return { ...report, errors: [...operations, ...unscoped], changedPaths: changed.changes, proposals: plan.proposals };
  }
  const reuse = await reuseResult({
    plan,
    changed: changed.changes,
    worktreePath,
    mode,
    gitIsolation,
  });
  const repository = repositoryResults({
    worktreePath,
    specPaths,
    changes: changed.changes,
    env: repositoryEnv,
  });
  const errors = [...operations, ...reuse.errors, ...repository.errors];
  return {
    ...report,
    ok: errors.length === 0,
    errors,
    changedPaths: changed.changes,
    reuse: reuse.value,
    hook: repository.hook,
    architecture: repository.architecture,
    ...(mode ? { proposals: plan.proposals } : {}),
  };
}

function parseArgs(argv) {
  const options = { specPaths: [] };
  const values = new Map([
    ["--worktree", "worktreePath"],
    ["--reuse-evidence", "reuseEvidencePath"],
    ["--plan", "planPath"],
    ["--mode", "mode"],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--spec") options.specPaths.push(argv[++index]);
    else if (values.has(argument))
      options[values.get(argument)] = argv[++index];
    else throw new Error(`Unknown validate argument: ${argument}`);
  }
  const missing = ["worktreePath", "reuseEvidencePath", "planPath"].filter(
    (name) => !options[name],
  );
  if (
    missing.length ||
    options.specPaths.length === 0 ||
    options.specPaths.includes(undefined)
  ) {
    throw new Error(
      "Usage: validate --worktree <path> --spec <path> [--spec <path>...] --reuse-evidence <path> --plan <path> [--mode approved-draft]",
    );
  }
  if (options.mode !== undefined && !MODES.includes(options.mode)) {
    throw new Error(`--mode must be ${MODES.join(" or ")}`);
  }
  return options;
}

const invokedPath = () => {
  try {
    return realpathSync(resolve(process.argv[1]));
  } catch {
    return resolve(process.argv[1]);
  }
};

if (process.argv[1] && fileURLToPath(import.meta.url) === invokedPath()) {
  try {
    const report = await validateSpecs(parseArgs(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify(report)}\n`);
    process.exitCode = report.ok ? 0 : 3;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
