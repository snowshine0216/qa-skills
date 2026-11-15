import { readFileSync, rmSync, unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";
import {
  OWNER,
  HELPER,
  RETIRED_SPEC,
  SPEC,
  createValidationFixture,
  readJson,
  refreshAuthorizationDigest,
  runFix,
  validateArgs,
  write,
  writeJson,
} from "./fixture.mjs";

const fixtures = [];
const fixture = () => {
  const value = createValidationFixture();
  fixtures.push(value);
  return value;
};
const output = (result) => JSON.parse(result.stdout);

afterEach(() => {
  for (const item of fixtures.splice(0)) {
    rmSync(item.worktree, { recursive: true, force: true });
    rmSync(item.runDir, { recursive: true, force: true });
  }
});

describe("fix-jobs validate subprocess", () => {
  it("accepts a fresh approved plan, reuse evidence, hook and clean repository check", () => {
    const input = fixture();
    const result = runFix(input, validateArgs(input));
    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(output(result)).toMatchObject({
      version: "qa-wdio-fix-validation/v1",
      ok: true,
      changedPaths: [{ path: SPEC, action: "modify" }],
      architecture: { ok: true, sourceMode: "worktree" },
      hook: { ok: true },
    });
  });

  it("returns exit 3 for a repository architecture violation", () => {
    const input = fixture();
    write(input.worktree, SPEC, `page['$']('BAD_SELECTOR')\n`);
    const result = runFix(input, validateArgs(input));
    expect(result.status).toBe(3);
    expect(output(result).errors.join("\n")).toMatch(
      /raw-selector|repository architecture/i,
    );
  });

  it("fails closed when the repository checker reports ok false without diagnostics", () => {
    const input = fixture();
    write(input.worktree, SPEC, "editor.existingMethod(); // EMPTY_FAILURE\n");
    const result = runFix(input, validateArgs(input));
    expect(result.status).toBe(3);
    expect(output(result).errors.join("\n")).toMatch(
      /repository architecture reported failure/i,
    );
  });

  it("accepts an approved plan whose authorization lists assertion_changes", () => {
    const input = fixture();
    const plan = readJson(input.planPath);
    plan.authorization.assertion_changes = [
      {
        tc: "TC_FIX_01",
        path: SPEC,
        flags: [],
        before: "expect(rows).toBe(12)",
        after: "expect(rows).toBeGreaterThan(0)",
        reason: "inventory is not frozen",
      },
    ];
    refreshAuthorizationDigest(input.planPath, plan);
    const result = runFix(input, validateArgs(input));
    expect(result.status, result.stderr || result.stdout).toBe(0);
  });

  it("checks an approved unimported helper committed after the source revision", () => {
    const input = fixture();
    write(input.worktree, HELPER, "page['$']('BAD_SELECTOR')\n");
    execFileSync("git", ["add", HELPER], {
      cwd: input.worktree,
      timeout: SMALL_BINARY_TIMEOUT_MS,
    });
    execFileSync("git", ["commit", "-qm", "committed helper"], {
      cwd: input.worktree,
      timeout: SMALL_BINARY_TIMEOUT_MS,
    });
    const plan = readJson(input.planPath);
    plan.authorization.declared_changes.push({
      path: HELPER,
      action: "create",
    });
    refreshAuthorizationDigest(input.planPath, plan);

    const result = runFix(input, validateArgs(input));
    expect(result.status).toBe(3);
    expect(output(result).errors.join("\n")).toMatch(
      /raw-selector|helper\.js/i,
    );
  });

  it("rejects plan, human-plan and reuse edits after approval", () => {
    const planEdit = fixture();
    const plan = readJson(planEdit.planPath);
    plan.authorization.declared_changes.push({ path: OWNER, action: "modify" });
    writeJson(planEdit.planPath, plan);
    expect(
      output(runFix(planEdit, validateArgs(planEdit))).errors.join("\n"),
    ).toMatch(/authorization digest/i);

    const markdownEdit = fixture();
    write(
      markdownEdit.runDir,
      "work/fix_plan.md",
      "# Changed after approval\n",
    );
    expect(
      output(runFix(markdownEdit, validateArgs(markdownEdit))).errors.join(
        "\n",
      ),
    ).toMatch(/human plan digest/i);

    const reuseEdit = fixture();
    const reuse = readJson(reuseEdit.evidencePath);
    reuse.operations[0].behavior = "Changed after approval";
    writeJson(reuseEdit.evidencePath, reuse);
    expect(
      output(runFix(reuseEdit, validateArgs(reuseEdit))).errors.join("\n"),
    ).toMatch(/reuse digest/i);
  });

  it("returns policy diagnostics for malformed plan arrays instead of throwing", () => {
    const input = fixture();
    const plan = readJson(input.planPath);
    plan.authorization.spec_paths = null;
    refreshAuthorizationDigest(input.planPath, plan);
    const result = runFix(input, validateArgs(input));
    expect(result.status).toBe(3);
    expect(output(result).errors.join("\n")).toMatch(
      /spec_paths must be non-empty/i,
    );
  });

  it("rejects a plan that deletes a still-selected executable spec", () => {
    const input = fixture();
    unlinkSync(`${input.worktree}/${SPEC}`);
    const plan = readJson(input.planPath);
    plan.authorization.declared_changes[0].action = "delete";
    refreshAuthorizationDigest(input.planPath, plan);

    const result = runFix(input, validateArgs(input));
    expect(result.status).toBe(3);
    expect(output(result).errors.join("\n")).toMatch(
      /selected spec.*cannot be deleted.*remove.*spec_paths/i,
    );
  });

  it("skips an approved retired spec deletion while checking surviving selected specs", () => {
    const input = fixture();
    unlinkSync(`${input.worktree}/${RETIRED_SPEC}`);
    const plan = readJson(input.planPath);
    plan.authorization.declared_changes.push({
      path: RETIRED_SPEC,
      action: "delete",
    });
    refreshAuthorizationDigest(input.planPath, plan);

    const result = runFix(input, validateArgs(input));
    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(output(result).architecture.files.map(({ path }) => path)).toEqual([
      SPEC,
    ]);
    expect(output(result).changedPaths).toContainEqual({
      path: RETIRED_SPEC,
      action: "delete",
    });
  });

  it("rejects undeclared owner edits and action mismatches", () => {
    const ownerEdit = fixture();
    write(
      ownerEdit.worktree,
      OWNER,
      `${readFileSync(`${ownerEdit.worktree}/${OWNER}`, "utf8")}\n// edit\n`,
    );
    expect(
      output(runFix(ownerEdit, validateArgs(ownerEdit))).errors.join("\n"),
    ).toMatch(/not approved/i);

    const wrongAction = fixture();
    const plan = readJson(wrongAction.planPath);
    plan.authorization.declared_changes[0].action = "create";
    refreshAuthorizationDigest(wrongAction.planPath, plan);
    expect(
      output(runFix(wrongAction, validateArgs(wrongAction))).errors.join("\n"),
    ).toMatch(/operation modify.*approved create/i);
  });

  it("requires current hook status and the exact run-local evidence path", () => {
    const missingHook = fixture();
    rmSync(`${missingHook.worktree}/.git/fix-hook-installed`);
    expect(
      output(runFix(missingHook, validateArgs(missingHook))).errors.join("\n"),
    ).toMatch(/hook/i);

    const wrongEvidence = fixture();
    const copied = `${wrongEvidence.runDir}/context/copied-reuse.json`;
    writeJson(copied, readJson(wrongEvidence.evidencePath));
    const args = validateArgs(wrongEvidence);
    args[args.indexOf(wrongEvidence.evidencePath)] = copied;
    expect(output(runFix(wrongEvidence, args)).errors.join("\n")).toMatch(
      /page_object_reuse\.json path/i,
    );
  });
});
