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

it("rejects sensitive nested A2 keys before E1 publication", async () => {
  const root = await attemptRoot();
  await writeJson(a4(root), report);
  await writeJson(a2(root), { ...facts, facts: [{ nested: { token: "opaque" } }] });
  await expect(renderTriageReview({ evaluation: a4(root), commentFacts: a2(root), outputDir: e1(root), candidateCommit: commit, candidateTree: tree, canonicalRoot: root })).rejects.toThrow("STAGE2_BODY_FREE_REQUIRED");
});

const validAttempt = () => ({ attemptId: "attempt-1", status: "completed", bindingCount: 3,
  streams: ["trace", "cost", "journal"].map((id) => ({ id, attemptId: "attempt-1", hash: "c".repeat(64) })) });
const a5Fixture = (attempts) => ({ schemaVersion: "customer-defect-triage/spawn-resume-regression/v1", mode: "fixture_regression", attempts });

it("writes derived zero-count A5 output for complete exact streams", async () => {
  const root = await attemptRoot();
  const outputDir = `${root}/gates/stage-2/attempts/v2/automated/A5`;
  const fixture = join(root, "fixture.json");
  await writeJson(fixture, a5Fixture([validAttempt()]));
  const result = await verifySpawnResume({ fixtures: fixture, outputDir, candidateCommit: commit, candidateTree: tree, canonicalRoot: root });
  expect(JSON.parse(await readFile(result.path, "utf8"))).toMatchObject({ completeAttemptEvidence: true, missingBindingCount: 0, crossStreamMismatchCount: 0, inventedZeroCount: 0 });
});

it("rejects every malformed A5 attempt record before publication", async () => {
  const mutations = [
    () => null,
    (attempt) => ({ ...attempt, status: "pending" }),
    (attempt) => ({ ...attempt, attemptId: "" }),
    (attempt) => ({ ...attempt, streams: "not-an-array" }),
    (attempt) => ({ ...attempt, streams: attempt.streams.slice(0, 2) }),
    (attempt) => ({ ...attempt, streams: [{ ...attempt.streams[0] }, { ...attempt.streams[0] }, attempt.streams[2]] }),
    (attempt) => ({ ...attempt, streams: [{ ...attempt.streams[0], id: "wrong" }, ...attempt.streams.slice(1)] }),
    (attempt) => ({ ...attempt, streams: [{ ...attempt.streams[0], attemptId: "other" }, ...attempt.streams.slice(1)] }),
    (attempt) => ({ ...attempt, streams: [{ ...attempt.streams[0], hash: "0".repeat(64) }, ...attempt.streams.slice(1)] }),
    (attempt) => ({ ...attempt, streams: [{ ...attempt.streams[0], hash: "z".repeat(64) }, ...attempt.streams.slice(1)] }),
    (attempt) => ({ ...attempt, bindingCount: 2 }),
    (attempt) => ({ ...attempt, bindingCount: 4 }),
  ];
  for (const mutate of mutations) {
    const root = await attemptRoot(), fixture = join(root, "fixture.json");
    await writeJson(fixture, a5Fixture([mutate(validAttempt())]));
    await expect(verifySpawnResume({ fixtures: fixture, outputDir: `${root}/gates/stage-2/attempts/v2/automated/A5`, candidateCommit: commit, candidateTree: tree, canonicalRoot: root })).rejects.toThrow("STAGE2_FIXTURE_INVALID");
  }
});
