import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8");

describe("fix-jobs workflow documentation", () => {
  it("requires a WDIO source inventory before page-object reuse review", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const diagnose =
      skill.match(/## 2\. Diagnose([\s\S]*?)## 3\. Plan halt/)?.[1] ?? "";

    expect(diagnose).toMatch(/context\/source_inventory\.json/);
    expect(diagnose).toMatch(/checkout_root/);
    expect(diagnose).toMatch(/wdio_paths/);
  });

  it("requires reuse discovery and digest-bound machine authorization before implementation", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const template = read(
      "skills/qa-wdio-fix-jobs/references/plan-template.md",
    );
    const methodology = read(
      "skills/qa-wdio-fix-jobs/references/methodology.md",
    );
    for (const source of [skill, template, methodology]) {
      expect(source).toMatch(/reuse_existing/);
      expect(source).toMatch(/extend_existing/);
      expect(source).toMatch(/page_object_reuse\.json/);
    }
    expect(template).toMatch(/fix_plan\.json/);
    expect(template).toMatch(/authorization_digest/);
    expect(template).toMatch(/human_plan_sha256/);
    expect(template).toMatch(/reuse_digest/);
  });

  it("requires hook status and fresh validation before local, CI and shipping claims", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    expect(skill).toMatch(/run\.sh hook status/);
    expect(skill).toMatch(/run\.sh validate/);
    expect(skill).toMatch(/before each\s+local run/i);
    expect(skill).toMatch(/before each\s+CI trigger/i);
    expect(skill).toMatch(/before commit or push/i);
  });
});

// ADR-0044 amendment 2026-11-27: fix-jobs writes its own qa-task-metrics/v1 records (run.sh metrics, and after
// record-pr) through lib/task-metrics; the retired recorder route, owner review card and eval projection stay banned.
describe("fix-jobs has no recorder route (ADR-0044, ADR-0052); task metrics are its own records", () => {
  it("has no recorder, owner review card, eval projection or qa-progress dependency", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    // record-pr (T11b) only writes the opened PR's events/pr-link file into the run folder; the retired
    // `record` recorder route stays banned.
    expect(skill).not.toMatch(/run\.sh record\b(?!-pr\b)/);
    expect(skill).not.toMatch(/qa-progress/);
    expect(skill).not.toMatch(/review-fix/);
    expect(skill).not.toMatch(/eval\//);
    expect(skill).not.toMatch(/## Recording/);
    expect(skill).not.toMatch(/## 7\. Owner review/);
  });

  it("says fix outcomes are measured by harness-scorecard from existing evidence", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    expect(skill).toMatch(/harness-scorecard/);
  });

  it("run.sh has no record route (record-pr only links the opened PR; metrics writes task-metrics records)", () => {
    const runSh = read("skills/qa-wdio-fix-jobs/scripts/run.sh");
    expect(runSh).toMatch(/^  metrics\)$/m);
    expect(runSh.replaceAll(/record-pr|recordPrCommand/g, '')).not.toMatch(/record/i);
    expect(runSh).not.toMatch(/qa-progress/);
  });
});

describe("fix-jobs local green (ADR-0039 3/3 gate)", () => {
  const localGreen = () =>
    read("skills/qa-wdio-fix-jobs/SKILL.md").match(
      /## 5\. Local green([\s\S]*?)## 6\. CI green/,
    )?.[1] ?? "";

  it("scans the candidate, then reruns the failing tests three times on the exact candidate with siblings", () => {
    const step = localGreen();
    expect(step).toMatch(/run\.sh scan --worktree/);
    expect(step).toMatch(/three times/i);
    expect(step).toMatch(/exact candidate/i);
    expect(step).toMatch(/sibling/i);
    expect(step).toMatch(/3\/3 clean/);
    expect(step).toMatch(/2\/3[^\n]*flaky/i);
    expect(step).not.toMatch(/at least twice/i);
    expect(step).not.toMatch(/two consecutive local runs/i);
    expect(step).not.toMatch(/-batch` event|`safety-scan` event/);
  });
});

describe("fix-jobs pull request carries the ai-qa/v1 results block", () => {
  const prStep = () =>
    read("skills/qa-wdio-fix-jobs/SKILL.md").match(
      /## 7\. Pull request([\s\S]*?)## Approved-draft mode/,
    )?.[1] ?? "";

  it("finalizes work/PR.md with run.sh pr-body and opens the PR from that file", () => {
    const step = prStep();
    expect(step).toMatch(/run\.sh pr-body/);
    expect(step).toMatch(/ai-qa\/v1/);
    expect(step).toMatch(/always/i);
    expect(step).toMatch(/--body-file <run-dir>\/work\/PR\.md/);
    expect(step).toMatch(/safety_scan\.json/);
  });

  it("requires per-change approval for flagged waits, timeouts and retries, not only assertions", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const rule = skill.match(/## Assertion and risky changes need explicit approval \(hard rule\)([\s\S]*?)\n## /)?.[1] ?? "";
    expect(rule).toMatch(/wait_or_sleep_added/);
    expect(rule).toMatch(/timeout_increased/);
    expect(rule).toMatch(/retry_added/);
    expect(rule).toMatch(/assertion_changes/);
    expect(skill).not.toMatch(/waits[^.]*don't need this extra approval/i);
    const template = read("skills/qa-wdio-fix-jobs/references/plan-template.md");
    expect(template).toMatch(/## Risky changes/);
  });

  it("documents the machine assertion table in the plan template", () => {
    const template = read("skills/qa-wdio-fix-jobs/references/plan-template.md");
    expect(template).toMatch(/"assertion_changes"/);
    expect(template).toMatch(/ai-qa\/v1/);
  });

  // ADR 0055 (amended 2026-11-21): automation-review's CLI runs the mode (run.sh fix-resume from any session, or the
  // scheduler after session D), never an agent; the human path is unchanged.
  it("documents the approved-draft mode without changing the human path", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    expect(skill).toMatch(/^disable-model-invocation: true$/m);
    const mode = skill.match(/## Approved-draft mode([\s\S]*?)## Metrics/)?.[1] ?? "";
    expect(mode).toMatch(/ADR 0055/);
    expect(mode).toMatch(/human path[^.]*unchanged/i);
    for (const verb of ["worktree", "validate", "candidate", "local-run", "publish"]) {
      expect(mode).toContain(`run.sh ${verb} --mode approved-draft`);
    }
    expect(mode).toMatch(/locator and interaction-step changes only/i);
    expect(mode).toMatch(/proposal-only/);
    expect(mode).toMatch(/--draft/);
    expect(mode).toMatch(/fix-record --run <dir> --case <id> --check/);
    expect(mode).toMatch(/--mode approved-draft --case <caseId>/);
    expect(mode).toMatch(/never from an agent/);
    expect(mode).toMatch(/run\.sh fix-resume/);
    expect(skill).not.toMatch(/session D only/);
    const runSh = read("skills/qa-wdio-fix-jobs/scripts/run.sh");
    expect(runSh).toMatch(/--mode approved-draft/);
  });
});
