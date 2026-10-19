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

describe("fix-jobs recording", () => {
  it("saves the task start through the recorder before extract", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const recording = skill.indexOf("run.sh record");
    expect(recording).toBeGreaterThan(-1);
    expect(recording).toBeLessThan(skill.indexOf("## 1. Extract"));
    expect(skill).toMatch(/task-start/);
    expect(skill).toMatch(/evaluation-feedback/);
  });

  it("records the roadmap rerun batch, attempt and candidate fields", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    expect(skill).toMatch(/rerun-batch/);
    expect(skill).toMatch(/siblingResult/);
    expect(skill).toMatch(/model.*effort/);
    expect(skill).toMatch(/linesAdded/);
  });

  it("maps grok usage onto the recorder's usage categories and records nothing when none is reported", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const recording =
      skill.match(/## Recording([\s\S]*?)## 1\. Extract/)?.[1] ?? "";
    expect(recording).toMatch(/grok usage/);
    expect(recording).toMatch(/costUsdTicks[^\n]*1e10[^\n]*`cost-usd`/);
    expect(recording).toMatch(/costSource: reported/);
    expect(recording).toMatch(/costModel[^\n]*primaryModelId/);
    expect(recording).toMatch(/modelCalls[^\n]*`turns`/);
    expect(recording).toMatch(/turnCount[^\n]*`user-turns`/);
    expect(recording).toMatch(/No usage recorded[^\n]*record nothing/);
  });

  it("records grok usage session totals once per session and maps its token fields", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const recording =
      skill.match(/## Recording([\s\S]*?)## 1\. Extract/)?.[1] ?? "";
    expect(recording).toMatch(/session totals/);
    expect(recording).toMatch(/`cumulative: true`/);
    expect(recording).toMatch(/one `meterId` per session/);
    expect(recording).toMatch(/`usageId: <session-id>:<category>`/);
    expect(recording).toMatch(/inputTokens[^\n]*`input-tokens`/);
    expect(recording).toMatch(/outputTokens[^\n]*`output-tokens`/);
    expect(recording).toMatch(/cacheCreationTokens[^\n]*`cache-tokens`/);
    expect(recording).toMatch(/reasoningTokens[^\n]*`reasoning-tokens`/);
  });

  it("follows ruling R3 for incomplete or partial grok usage and unverified field names", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const recording =
      skill.match(/## Recording([\s\S]*?)## 1\. Extract/)?.[1] ?? "";
    expect(recording).toMatch(/`usageIsIncomplete: true`[^\n]*record no usage/);
    expect(recording).toMatch(/`costIsPartial: true`[^\n]*skip `cost-usd`/);
    expect(recording).toMatch(/no other status/);
    expect(recording).toMatch(/missing or renamed field[^\n]*never 0/i);
    expect(recording).toMatch(/grok 1\.0\.25 schema[^\n]*not checked against a live session/);
  });

  it("reads grok usage once after the session ends and records neither apiDurationMs nor totalTokens", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    const recording =
      skill.match(/## Recording([\s\S]*?)## 1\. Extract/)?.[1] ?? "";
    expect(recording).toMatch(/read `grok usage` once, after the session\s+ends/);
    expect(recording).toMatch(/`apiDurationMs`[^\n]*not recorded/);
    expect(recording).toMatch(/leave `totalTokens` out/);
    expect(recording).not.toMatch(/record `?totalTokens`?/);
  });
});

describe("fix-jobs local green (ADR-0039 3/3 gate)", () => {
  const localGreen = () =>
    read("skills/qa-wdio-fix-jobs/SKILL.md").match(
      /## 5\. Local green([\s\S]*?)## 6\. CI green/,
    )?.[1] ?? "";

  it("reruns the failing tests three times on the exact candidate and records the batch", () => {
    const step = localGreen();
    expect(step).toMatch(/three times/i);
    expect(step).toMatch(/exact candidate/i);
    expect(step).toMatch(/rerun-batch/);
    expect(step).toMatch(/sibling/i);
    expect(step).toMatch(/2\/3[^\n]*flaky/i);
    expect(step).not.toMatch(/at least twice/i);
    expect(step).not.toMatch(/two consecutive local runs/i);
  });

  it("points the per-attempt records at the derived fix-attempts view", () => {
    const skill = read("skills/qa-wdio-fix-jobs/SKILL.md");
    expect(skill).toMatch(/status --input <JSON>/);
    expect(skill).toMatch(/"views": \["fix-attempts"\]/);
    expect(skill).not.toMatch(/--views/);
    expect(read("skills/qa-wdio-fix-jobs/eval/MAPPING.md")).toMatch(/null_reasons/);
  });
});

