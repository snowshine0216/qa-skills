import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { evaluateTriage, renderTriageReview } from "../../lib/stage2-public.mjs";
import { validEvidenceProfile } from "../../lib/stageTrust/profiles.mjs";
import { goldenFixture, goldenObservationCount, representativeFacts } from "./fixtures/e1.mjs";

const commit = "a".repeat(40), tree = "b".repeat(40);
const paths = (root) => ({ a4: `${root}/gates/stage-2/attempts/v2/automated/A4`,
  facts: `${root}/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json`, e1: `${root}/gates/stage-2/attempts/v2/eyeball/E1` });
const replaceSecond = (bytes, key, value) => {
  let seen = 0;
  return bytes.replace(new RegExp(`(${key}: )([^\\n]+)`, "g"), (match, prefix) => ++seen === 2 ? `${prefix}${value}` : match);
};
const removeFirstObservation = (bytes) => bytes.replace(/- issueKey:[\s\S]+?(?=\n- issueKey:)/, "");
const valid = (bytes, index) => validEvidenceProfile("chronological-review", bytes, commit, tree, index, [], "/qa");

it("round-trips the genuine six-issue evidence shape through renderer and profile", async () => {
  const root = await mkdtemp("/private/tmp/stage2-e1-profile-"), target = paths(root);
  await evaluateTriage({ fixtures: goldenFixture, outputDir: target.a4, candidateCommit: commit, candidateTree: tree, canonicalRoot: root });
  await mkdir(target.facts.slice(0, target.facts.lastIndexOf("/")), { recursive: true });
  await writeFile(target.facts, JSON.stringify(representativeFacts(commit, tree)));
  await renderTriageReview({ evaluation: `${target.a4}/evaluation.json`, commentFacts: target.facts, outputDir: target.e1,
    candidateCommit: commit, candidateTree: tree, canonicalRoot: root });
  const chronology = await readFile(`${target.e1}/chronological-evidence.md`, "utf8");
  const provenance = await readFile(`${target.e1}/comment-author-provenance.md`, "utf8");
  expect(await goldenObservationCount()).toBe(11);
  expect([valid(chronology, 0), valid(provenance, 1)]).toEqual([true, true]);
  const invalidChronology = [removeFirstObservation(chronology), replaceSecond(chronology, "evidenceId", "10880-human"),
    replaceSecond(chronology, "createdAt", "2026-08-09T00:00:00.000Z")];
  expect(invalidChronology.every((bytes) => !valid(bytes, 0))).toBe(true);
  expect(valid(provenance.replace("authorKind: automation", "authorKind: human"), 1)).toBe(false);
});

it("rejects marker-only E1 documents", () => {
  const superficial = `candidateCommit: ${commit}\ncandidateTree: ${tree}\nstatus: green\n`;
  expect([0, 1].every((index) => !valid(superficial, index))).toBe(true);
});
