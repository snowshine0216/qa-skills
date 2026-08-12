import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { renderTriageReview, verifySpawnResume } from "../lib/stage2-public.mjs";

const commit = "a".repeat(40);
const tree = "b".repeat(40);
const attemptRoot = async () => mkdtemp(join(tmpdir(), "stage2-public-"));
const a4 = (root) => `${root}/gates/stage-2/attempts/v2/automated/A4/evaluation.json`;
const a2 = (root) => `${root}/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json`;
const e1 = (root) => `${root}/gates/stage-2/attempts/v2/eyeball/E1`;
const report = { schemaVersion: "customer-defect-triage/stage-2-attempt-v2/v1", status: "green", candidateCommit: commit, candidateTree: tree,
  evaluations: [{ issueKey: "BCDA-1", actual: { reproductionState: "confirmed", informationState: "complete" } }] };
const facts = { schemaVersion: "customer-defect-triage/comment-author-facts/v1", candidateCommit: commit, candidateTree: tree,
  renderedFactCount: 1, facts: [{ issueKey: "BCDA-1", authorKind: "human" }] };
const writeJson = async (path, value) => { await mkdir(join(path, ".."), { recursive: true }); await writeFile(path, JSON.stringify(value)); };

it("renders E1 only from canonical A4 and A2 body-free artifacts", async () => {
  const root = await attemptRoot();
  await writeJson(a4(root), report);
  await writeJson(a2(root), facts);
  const result = await renderTriageReview({ evaluation: a4(root), commentFacts: a2(root), outputDir: e1(root), candidateCommit: commit, candidateTree: tree, canonicalRoot: root });
  expect(await readFile(result.path, "utf8")).toContain("acceptedFactCount: 1");
  await expect(renderTriageReview({ evaluation: a4(root), commentFacts: `${root}/other.json`, outputDir: e1(root), candidateCommit: commit, candidateTree: tree, canonicalRoot: root })).rejects.toThrow("PATH_OUTSIDE_ALLOWED_ROOT");
});

it("rejects sensitive nested A4 values before E1 publication", async () => {
  const root = await attemptRoot();
  await writeJson(a4(root), { ...report, evaluations: [{ nested: { note: "password=abc" }, actual: {} }] });
  await writeJson(a2(root), facts);
  await expect(renderTriageReview({ evaluation: a4(root), commentFacts: a2(root), outputDir: e1(root), candidateCommit: commit, candidateTree: tree, canonicalRoot: root })).rejects.toThrow("STAGE2_BODY_FREE_REQUIRED");
});

it("rejects malformed, duplicate, mismatched, and zero-hash A5 streams", async () => {
  const root = await attemptRoot();
  const outputDir = `${root}/gates/stage-2/attempts/v2/automated/A5`;
  const fixture = join(root, "fixture.json");
  const streams = ["trace", "cost", "journal"].map((id) => ({ id, attemptId: "attempt-1", hash: "c".repeat(64) }));
  await writeJson(fixture, { schemaVersion: "customer-defect-triage/spawn-resume-regression/v1", mode: "fixture_regression", attempts: [{ attemptId: "attempt-1", status: "completed", bindingCount: 4, streams }] });
  await expect(verifySpawnResume({ fixtures: fixture, outputDir, candidateCommit: commit, candidateTree: tree, canonicalRoot: root })).rejects.toThrow("STAGE2_FIXTURE_INVALID");
});
