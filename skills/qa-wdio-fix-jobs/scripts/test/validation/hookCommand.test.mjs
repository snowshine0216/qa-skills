import { rmSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { createValidationFixture, runFix } from "./fixture.mjs";

const fixtures = [];
const fixture = () => {
  const value = createValidationFixture();
  fixtures.push(value);
  rmSync(`${value.worktree}/.git/fix-hook-installed`);
  return value;
};
const output = (result) => JSON.parse(result.stdout);

afterEach(() => {
  for (const item of fixtures.splice(0)) {
    rmSync(item.worktree, { recursive: true, force: true });
    rmSync(item.runDir, { recursive: true, force: true });
  }
});

describe("fix-jobs hook subprocess", () => {
  it("reports missing status, installs in the selected checkout and reports ready", () => {
    const input = fixture();
    const missing = runFix(input, [
      "hook",
      "status",
      "--worktree",
      input.worktree,
    ]);
    expect(missing.status).toBe(3);
    expect(output(missing)).toMatchObject({ ok: false, status: "missing" });

    const installed = runFix(input, [
      "hook",
      "install",
      "--worktree",
      input.worktree,
    ]);
    expect(installed.status, installed.stderr).toBe(0);
    expect(output(installed)).toMatchObject({ ok: true, status: "installed" });
    expect(
      runFix(input, ["hook", "status", "--worktree", input.worktree]).status,
    ).toBe(0);
  });
});
