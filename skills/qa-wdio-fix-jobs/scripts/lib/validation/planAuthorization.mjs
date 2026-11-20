import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { validWdioPath } from "../../../../../lib/wdio/reuse/validateReuseOwnership.mjs";
import {
  ASSERTION_CHANGES_KEY,
  assertionChangeErrors,
} from "./assertionChanges.mjs";
import { approvalErrors } from "./planApproval.mjs";
import {
  APPROVED_DRAFT,
  PLAN_KEYS as APPROVED_DRAFT_PLAN_KEYS,
  approvedDraftApprovalErrors,
  planModeErrors,
} from "../approved/planMode.mjs";
export { authorizationDigest } from "./planApproval.mjs";

const VERSION = "qa-wdio-fix-plan/v1";
const PLAN_KEYS = ["approval", "authorization", "version"];
const AUTH_KEYS = [
  "config_path",
  "declared_changes",
  "selected_cases",
  "source_revision",
  "spec_paths",
];
const ACTIONS = new Set(["create", "delete", "modify"]);
const exactKeys = (value, keys) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join("|") === [...keys].sort().join("|");
const listed = (value) => (Array.isArray(value) ? value : []);

function specPathErrors(value, requested) {
  const errors = [];
  if (!Array.isArray(value.spec_paths) || value.spec_paths.length === 0) {
    errors.push("authorization.spec_paths must be non-empty");
  }
  if (
    new Set(listed(value.spec_paths)).size !== listed(value.spec_paths).length
  ) {
    errors.push("authorization.spec_paths must be unique");
  }
  for (const path of listed(value.spec_paths)) {
    if (!validWdioPath(path) || !/\.spec\.(?:js|ts)$/.test(path))
      errors.push(`invalid authorized spec path ${path}`);
  }
  if (
    JSON.stringify([...new Set(listed(value.spec_paths))].sort()) !==
    JSON.stringify([...new Set(requested)].sort())
  ) {
    errors.push("CLI --spec paths must exactly match authorization.spec_paths");
  }
  if (value.config_path && !validWdioPath(value.config_path))
    errors.push("authorization.config_path is invalid");
  return errors;
}

function declarationResult(value) {
  const errors = [];
  if (!Array.isArray(value.declared_changes))
    errors.push("authorization.declared_changes must be an array");
  const declared = new Map();
  for (const [index, change] of listed(value.declared_changes).entries()) {
    if (!exactKeys(change, ["action", "path"]))
      errors.push(`declared_changes[${index}] has invalid fields`);
    if (!validWdioPath(change?.path))
      errors.push(`declared_changes[${index}].path is invalid`);
    if (!ACTIONS.has(change?.action))
      errors.push(`declared_changes[${index}].action is invalid`);
    if (declared.has(change?.path))
      errors.push(`declared_changes contains duplicate path ${change?.path}`);
    declared.set(change?.path, change?.action);
  }
  for (const path of listed(value.spec_paths)) {
    if (!declared.has(path))
      errors.push(
        `authorized spec ${path} needs an exact declared_changes operation`,
      );
    else if (declared.get(path) === "delete")
      errors.push(
        `selected spec ${path} cannot be deleted; remove it from spec_paths and selected cases, then keep surviving executable coverage`,
      );
  }
  if (value.config_path && !declared.has(value.config_path)) {
    errors.push(
      "authorization.config_path needs an exact declared_changes operation",
    );
  }
  return { declared, errors };
}

function selectedCaseErrors(selectedCases) {
  const errors = [];
  if (!Array.isArray(selectedCases) || selectedCases.length === 0) {
    errors.push("authorization.selected_cases must be non-empty");
  }
  const caseIds = listed(selectedCases).map((testCase) => testCase?.id);
  if (new Set(caseIds).size !== caseIds.length)
    errors.push("selected case ids must be unique");
  for (const [index, testCase] of listed(selectedCases).entries()) {
    if (!exactKeys(testCase, ["id", "procedure"]))
      errors.push(`selected_cases[${index}] has invalid fields`);
    if (!String(testCase?.id ?? "").trim())
      errors.push(`selected_cases[${index}].id is required`);
    if (
      !Array.isArray(testCase?.procedure?.steps) ||
      testCase.procedure.steps.length === 0
    ) {
      errors.push(`selected_cases[${index}].procedure.steps must be non-empty`);
    }
    for (const [stepIndex, step] of listed(
      testCase?.procedure?.steps,
    ).entries()) {
      if (!exactKeys(step, ["action", "expected"])) {
        errors.push(
          `selected_cases[${index}].procedure.steps[${stepIndex}] has invalid fields`,
        );
      }
      if (
        !String(step?.action ?? "").trim() ||
        !String(step?.expected ?? "").trim()
      ) {
        errors.push(
          `selected_cases[${index}].procedure.steps[${stepIndex}] needs action and expected`,
        );
      }
    }
  }
  return errors;
}

// assertion_changes is the one optional authorization field.
const authKeysOf = (value) =>
  value && Object.hasOwn(value, ASSERTION_CHANGES_KEY)
    ? [...AUTH_KEYS, ASSERTION_CHANGES_KEY]
    : AUTH_KEYS;

function authorizationErrors(value, specPaths) {
  if (!exactKeys(value, authKeysOf(value)))
    return ["fix_plan.json authorization has invalid fields"];
  const revisionErrors = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(
    String(value.source_revision),
  )
    ? []
    : ["authorization.source_revision must be a full commit id"];
  const declarations = declarationResult(value);
  return [
    ...revisionErrors,
    ...specPathErrors(value, specPaths),
    ...declarations.errors,
    ...selectedCaseErrors(value.selected_cases),
    ...assertionChangeErrors(value),
  ];
}

// The human path checks the approval digests; --mode approved-draft (ADR 0055) checks the automation-review
// approval reference and the mode's limits instead (approved/planMode.mjs).
const modeChecks = (mode) =>
  mode === APPROVED_DRAFT
    ? {
        keys: APPROVED_DRAFT_PLAN_KEYS,
        approval: (plan) => [
          ...approvedDraftApprovalErrors(plan.approval),
          ...planModeErrors(plan),
        ],
      }
    : {
        keys: PLAN_KEYS,
        approval: (plan, humanBytes) =>
          approvalErrors(plan.approval, plan.authorization, humanBytes),
      };

export async function readPlanAuthorization({
  planPath,
  reuseEvidencePath,
  specPaths = [],
  mode = null,
} = {}) {
  const checks = modeChecks(mode);
  const expectedPlan = resolve(dirname(planPath), "fix_plan.json");
  const runDir = resolve(dirname(planPath), "..");
  const expectedEvidence = join(runDir, "context", "page_object_reuse.json");
  const errors = [];
  if (resolve(planPath) !== expectedPlan)
    errors.push("plan path must identify work/fix_plan.json");
  if (resolve(reuseEvidencePath) !== expectedEvidence) {
    errors.push(
      "page_object_reuse.json path must be the run-local context artifact",
    );
  }
  let plan;
  let humanBytes;
  try {
    plan = JSON.parse(await readFile(planPath, "utf8"));
  } catch (error) {
    return {
      ok: false,
      errors: [...errors, `fix_plan.json is unreadable: ${error.message}`],
    };
  }
  try {
    humanBytes = await readFile(join(runDir, "work", "fix_plan.md"));
  } catch (error) {
    return {
      ok: false,
      errors: [...errors, `fix_plan.md is unreadable: ${error.message}`],
    };
  }
  if (!exactKeys(plan, checks.keys))
    errors.push("fix_plan.json has invalid top-level fields");
  if (plan.version !== VERSION)
    errors.push(`fix_plan.json version must be ${VERSION}`);
  errors.push(...authorizationErrors(plan.authorization, specPaths));
  errors.push(...checks.approval(plan, humanBytes));
  return {
    ok: errors.length === 0,
    errors,
    runDir,
    authorization: plan.authorization,
    approval: plan.approval,
    proposals: plan.proposals ?? [],
  };
}
