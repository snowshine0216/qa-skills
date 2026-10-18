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
});
