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
    expect(recording).not.toMatch(/not checked against a live session/);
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

describe("fix-jobs grok usage guidance (T11-05b G2-D1, L1, live check)", () => {
  const recording = () =>
    (read("skills/qa-wdio-fix-jobs/SKILL.md").match(/## Recording([\s\S]*?)## 1\. Extract/)?.[1] ?? "")
      .replace(/\s+/g, " ");

  it("names the allocation, unit, eventId, meterId and usageId conventions and where the totals sit", () => {
    const text = recording();
    expect(text).toMatch(/`allocation: \{ "task": "<taskKey>" \}`/);
    expect(text).toMatch(/only when the task has exactly one attempt/);
    expect(text).toMatch(/`unit`: `tokens` for token categories, `turns` for `turns` and `user-turns`, `USD` for `cost-usd`/);
    expect(text).toMatch(/USD = `costUsdTicks` \/ 1e10/);
    expect(text).toMatch(/`eventId: usage:<session-id>:<category>:<read>`/);
    expect(text).toMatch(/`meterId: grok:<session-id>`/);
    expect(text).toMatch(/totals sit in the top-level `session` object; ignore the `turns` rows and `modelUsage`/);
  });

  it("re-reads a resumed session under the same meter and usage ids: complete replaces, incomplete leaves a valueless marker", () => {
    const text = recording();
    expect(text).toMatch(/resume without `--fork-session`/);
    expect(text).toMatch(/re-read `grok usage <session-id>` at the end of the resumed session under the same `meterId` and `usageId`/);
    expect(text).toMatch(/a complete re-read replaces the earlier totals; it is never added to them/);
    expect(text).toMatch(/`usageIsIncomplete: true` on a re-read → record a valueless marker per category \(`incomplete: true`, no `amount`/);
    expect(text).toMatch(/`costIsPartial: true` on a re-read → the same marker for `cost-usd` only/);
    expect(text).not.toMatch(/a later total then replaces the earlier one/);
  });

  it("records the live check: absent flags mean false and overlapping token categories are never summed", () => {
    const text = recording();
    expect(text).toMatch(/absent `usageIsIncomplete` or `costIsPartial` means false/);
    expect(text).toMatch(/`cachedReadTokens` is inside `inputTokens` and `reasoningTokens` inside `outputTokens`/);
    expect(text).toMatch(/tokens = `input-tokens` \+ `output-tokens`, which equals grok's own `totalTokens`/);
    expect(text).toMatch(/checked against 34 live sessions on 2026-10-20/);
  });

  it("marks what the live check could not show: cache creation inside input, and the two flags (T11-05c, #1027)", () => {
    const text = recording();
    expect(text).toMatch(/whether `cacheCreationTokens` sits inside `inputTokens` is unverified \(it was 0 in all 34 live sessions\)/);
    expect(text).toMatch(/match, except `usageIsIncomplete` and `costIsPartial`, which no live session carried/);
    expect(text).toMatch(/flag-true path is checked in T11-05c \(#1027\)/);
    expect(text).not.toMatch(/cache and reasoning tokens are never added/);
  });

  it("skips cost-usd when primaryModelId is missing but keeps the other categories (R6 Q-A)", () => {
    const text = recording();
    expect(text).toMatch(/`primaryModelId` missing → skip `cost-usd`, so the fix counts as not covered for cost; still record tokens, turns and user-turns/);
    expect(text).not.toMatch(/`cost_model: null`/);
  });

  it("maps the fix-attempts fields onto reported cost, user turns, the owner's verdict and the incomplete marker (R6 Q-B)", () => {
    const mapping = read("skills/qa-wdio-fix-jobs/eval/MAPPING.md");
    expect(mapping).not.toMatch(/price\.rate/);
    expect(mapping).toMatch(/\| `process\.user_turns` \| `usage` category `user-turns` \|/);
    expect(mapping).toMatch(/\| `process\.cost_usd` \| `usage` category `cost-usd`[^|]*reported[^|]*\|/);
    expect(mapping).toMatch(/\| `process\.cost_source` \|/);
    expect(mapping).toMatch(/\| `process\.cost_model` \| `costModel` of the counted `cost-usd` events \|/);
    expect(mapping).toMatch(/latest `human-review` revision on the attempt's candidate/);
    expect(mapping).toMatch(/`incomplete: true`[^\n]*`usage-incomplete`/);
  });

  it("documents turns and user-turns as whole counts: refused at record time, a stored fraction is invalid-turns (R8 D4)", () => {
    const mapping = read("skills/qa-wdio-fix-jobs/eval/MAPPING.md").replace(/\s+/g, " ");
    expect(mapping).toMatch(/`turns` and `user-turns` are whole counts: the recorder refuses a non-integer amount, and a stored non-integer \(recorded before that check\) makes the field null with `invalid-turns`; it is never rounded/);
    expect(recording()).toMatch(/`turns` and `user-turns` amounts are whole numbers \(integer ≥ 0\); a fraction is refused/);
    expect(read("skills/qa-progress/SKILL.md").replace(/\s+/g, " ")).toMatch(/a stored non-integer `turns` or `user-turns` leaves that fix not covered for it \(`invalid-turns`\), never rounded/);
  });

  it("documents cost from more than one model as one summed reported cost with no model (R7)", () => {
    const mapping = read("skills/qa-wdio-fix-jobs/eval/MAPPING.md").replace(/\s+/g, " ");
    expect(mapping).toMatch(/counted `cost-usd` events name more than one `costModel`: `cost_usd` is the sum of their reported amounts, `cost_source` is `reported`, and `cost_model` is null with `multiple-cost-models`; there is no per-model split/);
  });

  it("says where the recorded totals appear in the report and the fix-attempts view", () => {
    const text = recording();
    expect(text).toMatch(/report: Turns to success, User turns per accepted fix, Tokens per accepted fix, Cost per accepted fix \(USD\)/);
    expect(text).toMatch(/fix-attempts view: `process\.turns`, `user_turns`, `tokens_in`, `tokens_out`, `cost_usd`, `cost_source`, `cost_model`/);
  });
});

describe("qa-progress report verdicts (T11-05b)", () => {
  const skill = () => read("skills/qa-progress/SKILL.md").replace(/\s+/g, " ");

  it("reads the owner's human-review verdicts with edited counted as accepted and pending kept out of verdict denominators", () => {
    const text = skill();
    expect(text).toMatch(/latest `human-review` revision on the task's current candidate/);
    expect(text).toMatch(/`edited` counts as accepted, with the accepted-only count beside it/);
    expect(text).toMatch(/stays `pending`, is excluded from verdict denominators and is counted under blockers/);
    expect(text).toMatch(/`wrong` verdicts forced by `fixQualityRule: product-bug-test-change`/);
    expect(text).toMatch(/`answeredFixQuality` is never shown/);
    expect(text).not.toMatch(/Until T11-05b reads/);
  });

  it("documents the fix-attempts user_turns and the reported-only cost", () => {
    const text = skill();
    expect(text).toMatch(/`user_turns` from `user-turns`/);
    expect(text).toMatch(/`cost_usd` only from reported `cost-usd` events/);
    expect(text).toMatch(/A session without `primaryModelId` records no `cost-usd`, so that fix is not covered for cost/);
  });

  it("counts pending reviews and record completeness on the current candidate (N1, N2, N5)", () => {
    const text = skill();
    expect(text).toMatch(/A fix with no candidate yet has nothing to review and is not pending/);
    expect(text).toMatch(/a rerun batch and a safety scan of the current candidate, a verdict and usage/);
    expect(text).toMatch(/until a safety scan is recorded on any task in the snapshot, not only this week's/);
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

describe("fix-jobs owner review (T11-03)", () => {
  const ownerReview = () =>
    read("skills/qa-wdio-fix-jobs/SKILL.md").match(
      /## 7\. Owner review([\s\S]*?)## Telemetry/,
    )?.[1] ?? "";

  it("shows the review-queue card at the end of the session and records only the owner's answer", () => {
    const step = ownerReview();
    expect(step).toMatch(/end of every fix session/);
    expect(step).toMatch(/"views": \["review-queue"\]/);
    expect(step).toMatch(/flags → diff summary → 3\/3 and siblings → verdict \/ root cause \/ fix quality/);
    expect(step).toMatch(/Never fill in or suggest the verdict/);
    expect(step).toMatch(/review-fix --input <JSON>/);
    expect(step).toMatch(/`reviewSeconds`/);
    expect(step).toMatch(/`expectedRevision`/);
    expect(step).toMatch(/stays\s+`pending`/);
    expect(step).toMatch(/appends a revision/);
    expect(step).toMatch(/`sourceRef`/);
    expect(step).toMatch(/`QA_PROGRESS_APPROVED_REVIEWER`/);
    expect(step).toMatch(/policy, not identity/);
    expect(step).toMatch(/~\/\.qa-skills\/\.env` is read only when the primary checkout has no `\.env`/);
    expect(step).toMatch(/re-send the original `review-fix` input/);
    expect(step).toMatch(/```json\n\{"views": \["review-queue"\], "asOf": "[^"]+"\}\n```/);
    expect(step).toMatch(/including `now`/);
    expect(step).toMatch(/overrides an exported\s+`QA_PROGRESS_APPROVED_REVIEWER`/);
    expect(step).not.toMatch(/O3a: the environment or/);
  });

  it("maps the checklist answers onto the human-review event", () => {
    const checklist = read("skills/qa-wdio-fix-jobs/eval/review-checklist.md");
    expect(checklist).toMatch(/`human-review`/);
    expect(checklist).toMatch(/`review-fix`/);
    for (const field of ["verdict", "rootCause", "fixQuality", "reviewer", "reviewSeconds", "note", "candidateRevision", "expectedRevision", "sourceRef", "reviewSecondsSource", "answeredFixQuality"]) {
      expect(checklist).toMatch(new RegExp("`" + field + "`"));
    }
    expect(checklist).toMatch(/`product-bug-test-change`/);
    expect(checklist).toMatch(/`pending`/);
  });
});
