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
const swapValues = (bytes, key, left, right) => {
  let index = 0;
  const found = [...bytes.matchAll(new RegExp(`(?:- )?${key}: ([^\\n]+)`, "g"))].map((match) => match[1]);
  return bytes.replace(new RegExp(`((?:- )?${key}: )([^\\n]+)`, "g"), (match, prefix) => {
    const current = index++;
    return current === left ? `${prefix}${found[right]}` : current === right ? `${prefix}${found[left]}` : match;
  });
};
const renderE1 = async () => {
  const root = await mkdtemp("/private/tmp/stage2-e1-profile-"), target = paths(root);
  await evaluateTriage({ fixtures: goldenFixture, outputDir: target.a4, candidateCommit: commit, candidateTree: tree, canonicalRoot: root });
  await mkdir(target.facts.slice(0, target.facts.lastIndexOf("/")), { recursive: true });
  await writeFile(target.facts, JSON.stringify(representativeFacts(commit, tree)));
  await renderTriageReview({ evaluation: `${target.a4}/evaluation.json`, commentFacts: target.facts, outputDir: target.e1,
    candidateCommit: commit, candidateTree: tree, canonicalRoot: root });
  return Promise.all([readFile(`${target.e1}/chronological-evidence.md`, "utf8"), readFile(`${target.e1}/comment-author-provenance.md`, "utf8")]);
};

it("round-trips the genuine six-issue evidence shape through renderer and profile", async () => {
  const [chronology, provenance] = await renderE1();
  expect(await goldenObservationCount()).toBe(11);
  expect([valid(chronology, 0), valid(provenance, 1)]).toEqual([true, true]);
  const invalidChronology = [removeFirstObservation(chronology), replaceSecond(chronology, "evidenceId", "10880-human"),
    replaceSecond(chronology, "createdAt", "2026-08-09T00:00:00.000Z")];
  expect(invalidChronology.every((bytes) => !valid(bytes, 0))).toBe(true);
  expect(valid(provenance.replace("authorKind: automation", "authorKind: human"), 1)).toBe(false);
});

it("rejects every mix-preserving observation tuple substitution", async () => {
  const [chronology] = await renderE1();
  const substitutions = [["evidenceId", 0, 1], ["issueKey", 0, 1], ["sourceKind", 0, 1], ["authorKind", 0, 7],
    ["createdAt", 0, 7], ["environment", 0, 1], ["outcome", 0, 1], ["confidence", 0, 7]];
  expect(substitutions.map(([key, left, right]) => valid(swapValues(chronology, key, left, right), 0))).toEqual(Array(8).fill(false));
});

it("rejects marker-only E1 documents", () => {
  const superficial = `candidateCommit: ${commit}\ncandidateTree: ${tree}\nstatus: green\n`;
  expect([0, 1].every((index) => !valid(superficial, index))).toBe(true);
});
