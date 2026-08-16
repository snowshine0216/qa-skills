import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { collectCommentAuthorFacts } from "../../lib/comment-author-facts.mjs";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { createSanitizedObservationEvidence, validSanitizedObservationEvidence } from "../../lib/promptAuthority/sanitizedObservationEvidence.mjs";

const cutoff = "2026-08-10T01:33:05.412Z";
const policyPath = "skills/customer-defect-triage/config/comment-author-policy.json";
const candidate = { candidateCommit: "a".repeat(40), candidateTree: "b".repeat(40), authorPolicyGitBlob: "c".repeat(40) };
const sourceRecord = () => ({ issueKey: "BCDA-10700", sourceRevision: "2026-08-10T00:00:00.000Z",
  sourcePolicyVersion: "customer-defect-source-v2", redactionProfileVersion: "customer-defect-redaction-v2",
  comments: ["comment-1", "comment-2"].map((id) => ({ id, created: "2026-08-10T00:00:00.000Z",
    updated: "2026-08-10T00:00:00.000Z", author: { accountId: `account-${id.at(-1)}`, accountType: "atlassian" } })) });
const artifactInputs = async () => {
  const source = sourceRecord(), sourceBytes = canonicalJson(source);
  const reconciliationBytes = canonicalJson({ records: [{ issueKey: source.issueKey, sourceRevision: source.sourceRevision,
    commentCount: source.comments.length }] }), policyBytes = await readFile(policyPath, "utf8"), policy = JSON.parse(policyBytes);
  const facts = collectCommentAuthorFacts({ sourceRecord: source, lifecycleGeneration: 1, asOfCutoff: cutoff, policy });
  const a2Facts = { schemaVersion: "customer-defect-triage/comment-author-facts/v1",
    candidateCommit: candidate.candidateCommit, candidateTree: candidate.candidateTree, acceptance: { issueKey: source.issueKey,
      acceptedCommentIds: facts.map(({ commentId }) => commentId), acceptedFactCount: facts.length }, facts };
  const a2Inventory = { schemaVersion: "customer-defect-triage/full-comment-inventory/v1", candidateCommit: candidate.candidateCommit,
    candidateTree: candidate.candidateTree, stage1ReconciliationSha256: sha256(reconciliationBytes),
    sources: [{ issueKey: source.issueKey, sourceRecordSha256: sha256(sourceBytes) }],
    comments: facts.map(({ commentId }) => ({ issueKey: source.issueKey, commentId })) };
  return { reconciliationBytes, sourceBytes, policyBytes, policyPath, a2Facts, a2Inventory, cutoff, ...candidate,
    sourceAnchors: { reconciliationSha256: sha256(reconciliationBytes), sourceSha256: sha256(sourceBytes) } };
};

describe("A2 supplemental sanitized observation evidence", () => {
  it("RED: deterministically binds sealed source, reviewed policy, A2 facts, and a body-free prompt", async () => {
    const input = await artifactInputs();
    const artifact = createSanitizedObservationEvidence(input);
    expect(artifact).toMatchObject({ schemaVersion: "customer-defect-triage/sanitized-observation-evidence/v1", issueKey: "BCDA-10700",
      stage1ReconciliationSha256: input.sourceAnchors.reconciliationSha256,
      stage1SourceRecordSha256: input.sourceAnchors.sourceSha256,
      a2InventorySha256: sha256(canonicalJson(input.a2Inventory)),
      acceptedEvidenceIds: ["comment-1", "comment-2"] });
    expect(artifact.promptInput).toEqual({ issueKey: "BCDA-10700", evidence: artifact.sanitizedEvidence });
    expect(artifact.promptHash).toBe(sha256(canonicalJson(artifact.promptInput)));
    expect(JSON.stringify(artifact)).not.toMatch(/displayName|email|excerpt|description|text/i);
    expect(validSanitizedObservationEvidence(artifact, input)).toBe(true);
  });

  it("RED: rejects source/policy/facts/hash drift, unexpected keys, and body leakage", async () => {
    const input = await artifactInputs();
    const artifact = createSanitizedObservationEvidence(input);
    const changedSource = { ...input, sourceBytes: input.sourceBytes.replace("comment-1", "comment-x") };
    const changedFacts = structuredClone(input); changedFacts.a2Facts.facts[0].authorKind = "automation";
    const changedPolicy = { ...input, policyBytes: input.policyBytes.replace("Gamma AI", "Gamma AI drift") };
    const changedInventory = structuredClone(input); changedInventory.a2Inventory.comments.pop();
    const bodyLeak = structuredClone(artifact); bodyLeak.sanitizedEvidence[0].body = "forbidden";
    const wrongHash = { ...artifact, promptHash: "f".repeat(64) };
    const unexpected = { ...artifact, unexpected: true };
    expect(() => createSanitizedObservationEvidence(changedSource)).toThrow("A2_SOURCE_ANCHOR_MISMATCH");
    expect(() => createSanitizedObservationEvidence(changedFacts)).toThrow("A2_FACTS_POLICY_MISMATCH");
    expect(validSanitizedObservationEvidence(artifact, changedPolicy)).toBe(false);
    expect(validSanitizedObservationEvidence(artifact, changedInventory)).toBe(false);
    expect([bodyLeak, wrongHash, unexpected].every((value) => !validSanitizedObservationEvidence(value, input))).toBe(true);
  });
});
