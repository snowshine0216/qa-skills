import { STAGE_2_CONTRACT, STAGE_3_CONTRACT, STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT, STAGE_7_CONTRACT, text,
  validateCanonicalGateResult } from "../../lib/stageTrust/contract.mjs";
import { validEvidenceProfile } from "../../lib/stageTrust/profiles.mjs";
import { validStage4Cohesion } from "../../lib/stageTrust/rollout.mjs";
import { validateEvidenceProfiles, validateGateCapsule, writeGate } from "../../lib/stageTrust/gates.mjs";
import { validateReferenceRegistry } from "../../lib/stageTrust/registry.mjs";
import { validRealArtifact } from "../../lib/stageTrust/fs.mjs";
import { buildClosureRegistry } from "../../lib/stageTrust/transition.mjs";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { createObservationFacts } from "../observation-resume-fixtures.mjs";
import { factArtifact, fullInventoryArtifact, playwrightReport, sourceRecordForFacts, vitestReport } from "./evidenceFixtures.mjs";
import { producerShapedE2 } from "./profileFixtures.mjs";
import { rolloutGroup } from "./rolloutFixtures.mjs";
const facts = await createObservationFacts();
const oid = facts.manifest.codeRevision;
const tree = "d".repeat(40);
const root = "/qa";
const gates = `${root}/output/customer-defect-triage/gates`;
const realDirectory = `${gates}/stage-2/real/E2`;
const source = canonicalJson({ projects: ["BCDA", "BCED", "BCFR", "BCIN", "BCVE"], records: [{ issueKey: "BCDA-10700",
  commentCount: 16, changelogCount: 45, assigneeAccountId: "account-1",
  assigneeDisplayName: null, updated: "2026-08-10T00:00:00.000Z", sourceRevision: "2026-08-10T00:00:00.000Z",
  sanitizedObservationEvidenceSha256: facts.manifest.sanitizedInputHash }] });
const real = await producerShapedE2(oid, tree, realDirectory, source);
const factsArtifact = factArtifact(oid, tree, sha256(source));
const sourceRecord = text(sourceRecordForFacts(factsArtifact));
const inventoryArtifact = fullInventoryArtifact(oid, tree, factsArtifact, sha256(source));
const sourceRecordSha256 = sha256(sourceRecord);
const approvedStage1E1 = Object.freeze({ reconciliationSha256: sha256(source), sourceSetSha256: sha256(canonicalJson(
  JSON.parse(inventoryArtifact).sources.map(({ issueKey, sourceRecordSha256 }) => ({ issueKey, sourceRecordSha256 })),
)), sourceCount: 1, cutoff: "2026-08-11T00:00:00.000Z" });
const rawArtifacts = real.artifacts;
const realVerification = JSON.parse(real.verification);
const realApproval = JSON.parse(real.approval);
const contracts = Object.freeze({ 2: STAGE_2_CONTRACT, 3: STAGE_3_CONTRACT, 4: STAGE_4_CONTRACT, 5: STAGE_5_CONTRACT, 6: STAGE_6_CONTRACT,
  7: STAGE_7_CONTRACT });
const artifacts = (contract) => Object.fromEntries(Object.entries(contract.evidence).map(([id, spec]) => [id, { profile: spec.profile,
  artifacts: spec.paths.map((path) => ({ path: `${gates}/stage-${contract.stage}/${path}`, sha256: "b".repeat(64) })) }]));
const evidence = {
  ...artifacts(STAGE_2_CONTRACT),
  A2: { profile: STAGE_2_CONTRACT.evidence.A2.profile, artifacts: STAGE_2_CONTRACT.evidence.A2.paths.map((path, index) => ({
    path: `${gates}/stage-2/${path}`, sha256: index === 1 ? sha256(factsArtifact) : index === 2 ? sha256(inventoryArtifact) : "b".repeat(64) })) },
  E2: {
    profile: "real-outer-orchestrator",
    artifacts: [
      { path: `${realDirectory}/verification.json`, sha256: sha256(real.verification) },
      { path: `${realDirectory}/approval.json`, sha256: sha256(real.approval) },
    ],
  },
};
const stageEvidence = (contract) => Object.entries(contract.stage === 2 ? evidence : artifacts(contract)).map(([id, group]) => ({ id, ...group }));
const gateResult = (contract) => text({ schemaVersion: "customer-defect-triage/stage-gate-result/v1", status: "green", candidateCommit: oid,
  candidateTree: tree, residualFindingCount: 0, metrics: {}, evidence: contract.stage === 2 ? evidence : artifacts(contract) });
const greenResult = (extra = {}) => ({ schemaVersion: "customer-defect-triage/stage-gate-result/v1", status: "green", candidateCommit: oid,
  candidateTree: tree, residualFindingCount: 0, metrics: {}, ...extra });
const realNames = ["manifest.json", "dispatch-receipt.json", "validated-result.json", "resume-receipt.json", "trace-join.json", "cost-join.json",
  "journal-join.json", "sanitization-result.json"];
const genericResult = () => greenResult({ replayMismatchCount: 0, sharedWriterViolationCount: 0, staleFencePublishCount: 0,
  completeAttemptEvidence: true, missingBindingCount: 0, inventedZeroCount: 0, crossStreamMismatchCount: 0, goldenMatchRate: 1,
  lostHumanObservationCount: 0, expectedIssueCount: 6, matchedIssueCount: 6, segmentHighWaterMarks: ["fixture-segment"],
  projectionGeneration: "fixture-generation", generationCount: 1 });
const testProfile = (path) => {
  if (path.includes("/stage-3/")) {
    if (path.includes("/A1/")) return "stage3-lifecycle-tests";
    if (path.includes("/A2/")) return "stage3-summary-tests";
    return path.includes("/A3/") ? "stage3-recent-tests" : "stage3-outbox-tests";
  }
  return path.includes("/A1/") ? "stage2-a1-tests" : path.includes("/A2/") ? "stage2-a2-tests" : "stage2-a3-tests";
};
const genericEvidence = (path) => {
  if (path.endsWith(".md")) return ["# Lifecycle Replay Review", "## Journal Traceability", "## High-water Marks", `candidateCommit: ${oid}`,
    `candidateTree: ${tree}`, "status: green", ""].join("\n");
  return path.includes("vitest") || path.includes("playwright") ? text(vitestReport(testProfile(path))) : text(genericResult());
};
const realBytes = new Set([...rawArtifacts, real.verification, real.approval, source, factsArtifact, sourceRecord, inventoryArtifact]);
const hashText = (value) => (realBytes.has(value) ? sha256(value) : "b".repeat(64));
const readBound = async (_safeRoot, path) => {
  if (path.endsWith("gate-capsule/verification.json")) return text({ predecessorSealSha256: "e".repeat(64), successorSealSha256: "f".repeat(64) });
  if (path.endsWith("gate-capsule/seal.json")) return text({ schemaVersion: "fixture", status: "green" });
  if (path.endsWith("reconciliation.json")) return source;
  if (path.endsWith("source-records/BCDA-10700.json")) return sourceRecord;
  if (path === `${realDirectory}/verification.json`) return real.verification;
  if (path === `${realDirectory}/approval.json`) return real.approval;
  const index = realNames.indexOf(path.split("/").at(-1));
  if (path.startsWith(realDirectory) && index >= 0) return rawArtifacts[index];
  const stage = /\/stage-(\d+)\/gate-result\.json$/.exec(path)?.[1];
  if (stage) return gateResult(contracts[stage]);
  if (path.includes("comment-author-facts")) return factsArtifact;
  if (path.includes("full-comment-inventory")) return inventoryArtifact;
  return genericEvidence(path);
};
const deps = (written = []) => ({ hashText, currentHead: oid, safeRoot: root, repositoryRoot: root, verifyRealAuthority: async () => true,
  isFirstParentAncestor: async () => true, commitTree: async () => tree, readBound, validateTransition: async () => ({ successorCommit: oid }),
  approvedStage1SourceRecordSha256: sourceRecordSha256, approvedStage1E1, writePackage: async (_directory, documents) => written.push(documents) });
const sealPath = `${gates}/stage-2/trust-transition/seal.json`;
const gateInput = (overrides = {}) => ({ stage: 2, approvedBy: "xuyin", candidateCommit: oid, candidateTree: tree,
  realEvidence: `${realDirectory}/verification.json`, realApproval: `${realDirectory}/approval.json`, transitionSeal: sealPath,
  predecessorSealSha256: "e".repeat(64), successorSealSha256: "b".repeat(64), predecessorCapsuleSealSha256: null,
  evidence: stageEvidence(STAGE_2_CONTRACT), directory: "/gate", ...overrides });
const capsule = () => ({ contract: STAGE_2_CONTRACT, verification: { schemaVersion: "customer-defect-triage/stage-gate-verification/v1",
  status: "green", candidateCommit: oid, candidateTree: tree, gateResultPath: `${gates}/stage-2/gate-result.json`, gateResultSha256: "b".repeat(64),
  realEvidencePath: `${realDirectory}/verification.json`, realApprovalPath: `${realDirectory}/approval.json`, predecessorSealSha256: "e".repeat(64),
  successorSealSha256: "f".repeat(64), predecessorCapsuleSealSha256: null, evidence, nextContract: STAGE_3_CONTRACT },
  approval: { schemaVersion: "customer-defect-triage/stage-gate-approval/v1", approvedBy: "xuyin", approvalScope: "stage-2-gate",
  verificationSha256: "b".repeat(64), contractSha256: "b".repeat(64) }, seal: { schemaVersion: "customer-defect-triage/stage-gate-seal/v1",
  status: "green", verificationSha256: "b".repeat(64), approvalSha256: "b".repeat(64), contractSha256: "b".repeat(64) } });
export { STAGE_2_CONTRACT, STAGE_3_CONTRACT, STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT, STAGE_7_CONTRACT, buildClosureRegistry,
  canonicalJson, capsule, deps, evidence, facts, factArtifact, gateInput, gateResult, gates, greenResult, oid, playwrightReport };
export { rawArtifacts, realApproval, realDirectory, realVerification, root, sealPath, sha256, stageEvidence, tree, validEvidenceProfile,
  validRealArtifact, validStage4Cohesion, validateCanonicalGateResult, validateEvidenceProfiles, validateGateCapsule, validateReferenceRegistry,
  vitestReport, writeGate };
export const unscopedRunGroup = () => {
  const fixture = rolloutGroup(), manifest = JSON.parse(fixture.group[18]), receipt = JSON.parse(fixture.group[19]);
  const extraManifest = { ...manifest.runs[1], runId: "unscoped-run", jenkinsQueueId: "unscoped-queue" };
  const extraReceipt = { ...receipt.runs[1], runId: "unscoped-run", manifestSha256: sha256(canonicalJson(extraManifest)) };
  manifest.runs.push(extraManifest);
  receipt.runs.push(extraReceipt);
  fixture.group[18] = fixture.raw(manifest);
  receipt.runManifestSha256 = sha256(fixture.group[18]);
  fixture.group[19] = fixture.raw(receipt);
  return fixture;
};
