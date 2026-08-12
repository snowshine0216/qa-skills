import { describe, expect, it } from "vitest";
import { STAGE_2_CONTRACT, STAGE_3_CONTRACT, STAGE_4_CONTRACT, buildClosureRegistry, capsule, deps, evidence, gateInput, gates, oid, rawArtifacts,
  realDirectory, realVerification, root, stageEvidence, tree, unscopedRunGroup, validEvidenceProfile, vitestReport, validateGateCapsule,
  validateReferenceRegistry, writeGate } from "./capsuleFixtures.mjs";
import { validManifest, validResult } from "../../lib/stageTrust/observation.mjs";
import { validStage4Artifacts, validateEvidenceProfiles } from "../../lib/stageTrust/rollout.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { invalidDecidedAssignment, rebindStage4, stage4Groups } from "./rolloutFixtures.mjs";
import { invalidStage4Groups, recordingRead } from "./evidenceFixtures.mjs";
it("rejects an extra protected run outside shadow, canary, and delivery scopes", () => {
  const fixture = unscopedRunGroup();
  expect(validEvidenceProfile("stage7-rollout", fixture.group[1], fixture.base.candidateCommit, fixture.base.candidateTree, 1,
    fixture.group)).toBe(false);
});
it("durably prepares a four-document capsule only after complete A1-A5/E1-E2 validation", async () => {
  const written = [];
  const result = await writeGate(gateInput(), deps(written));
  expect(Object.keys(written[0]).sort()).toEqual(["approval.json", "contract.json", "seal.json", "verification.json"]);
  expect(result.seal.status).toBe("green");
});
it("rejects fixture E2 paths and missing or misgrouped A5 before any write", async () => {
  const written = [];
  const input = gateInput({
    realEvidence: `${gates}/stage-2/automated/A5/result.json`,
    evidence: Object.entries(evidence).slice(1).map(([id, value]) => ({ id, ...value })),
  });
  await expect(writeGate(input, deps(written))).rejects.toThrow("GATE_WRITE_INVALID");
  await expect(writeGate(gateInput({ approvedBy: "non-xuyin" }), deps(written))).rejects.toThrow("GATE_WRITE_INVALID");
  expect(written).toEqual([]);
});
it("requires candidate ancestry, exact tree, canonical contract, and distinct final approval bytes", async () => {
  const valid = capsule();
  await expect(validateGateCapsule(valid, deps())).resolves.toMatchObject({ candidateCommit: oid });
  for (const [mutate, error] of [
    [(value) => ({ ...value, verification: { ...value.verification, realEvidencePath: "/fixtures/e2.json" } }), "GATE_VERIFICATION_INVALID"],
    [(value) => ({ ...value, approval: { ...value.approval, approvedBy: "non-xuyin" } }), "GATE_APPROVAL_INVALID"],
    [(value) => ({ ...value, verification: { ...value.verification, nextContract: {} } }), "GATE_VERIFICATION_INVALID"],
  ]) await expect(validateGateCapsule(mutate(valid), deps())).rejects.toThrow(error);
});
it("binds the real outer-orchestrator verification and distinct approval to the exact candidate before writing", async () => {
  const written = [];
  const invalidDeps = { ...deps(written), readBound: async () => JSON.stringify({ status: "green", residualFindingCount: 1 }) };
  await expect(writeGate(gateInput(), invalidDeps)).rejects.toThrow("REAL_E2_INVALID");
  expect(written).toEqual([]);
});
it("RED: requires an injected production authority verifier after binding immutable E2 bytes", async () => {
  const rejectedDeps = { ...deps([]), verifyRealAuthority: async () => false };
  await expect(writeGate(gateInput(), rejectedDeps)).rejects.toThrow("REAL_E2_EXTERNAL_AUTHORITY_INVALID");
});
it("writes Stage 3 from the predecessor-declared closed contract without mutable runtime import", async () => {
  const written = [];
  const input = { stage: 3, contract: STAGE_3_CONTRACT, nextContract: STAGE_4_CONTRACT, approvedBy: "xuyin", candidateCommit: oid,
    candidateTree: tree, predecessorSealSha256: "e".repeat(64), successorSealSha256: "f".repeat(64), predecessorCapsuleSealSha256: "b".repeat(64),
    evidence: stageEvidence(STAGE_3_CONTRACT), directory: "/gate" };
  await expect(writeGate(input, deps(written))).resolves.toMatchObject({ verification: { nextContract: STAGE_4_CONTRACT } });
  await expect(writeGate({ ...input, predecessorSealSha256: "d".repeat(64) }, deps([]))).rejects.toThrow("GATE_PREDECESSOR_ROOT_MISMATCH");
  expect(written).toHaveLength(1);
});
it("RED: roots absolute Vitest suite paths in the exact production repository", () => {
  const report = vitestReport("stage3-summary-tests");
  expect(validEvidenceProfile("stage3-summary-tests", JSON.stringify(report), oid, tree, 0, [], root)).toBe(true);
  report.testResults[0].name = `/tmp/skills/fake/${report.testResults[0].name.split("/").at(-1)}`;
  expect(validEvidenceProfile("stage3-summary-tests", JSON.stringify(report), oid, tree, 0, [], root)).toBe(false);
});
it("RED: reproduces protected manifest and observation producer semantics", () => {
  const manifest = JSON.parse(rawArtifacts[0]);
  const result = JSON.parse(rawArtifacts[2]);
  expect(validManifest(manifest, realVerification, realDirectory)).toBe(true);
  expect(validManifest({ ...manifest, prompt: "forged", promptHash: "f".repeat(64) }, realVerification, realDirectory)).toBe(false);
  const robot = structuredClone(result);
  robot.observations[0].authorKind = "robot";
  expect(validResult(robot, manifest)).toBe(false);
  const verbose = structuredClone(result);
  verbose.observations[0].excerpt = "x".repeat(1000);
  expect(validResult(verbose, manifest)).toBe(false);
});
it("RED: gate result tree must equal the capsule candidate tree", async () => {
  const changedResult = { schemaVersion: "customer-defect-triage/stage-gate-result/v1", status: "green", candidateCommit: oid,
    candidateTree: "a".repeat(40), residualFindingCount: 0, metrics: {}, evidence };
  const readBound = async (_root, path) => path.endsWith("gate-result.json") ? JSON.stringify(changedResult) : deps().readBound(_root, path);
  const changed = { ...deps(), readBound };
  await expect(validateGateCapsule(capsule(), changed)).rejects.toThrow("GATE_RESULT_INVALID");
});
it("rejects duplicate, cyclic, orphan, and hash-drifted Stage 4 closure references", async () => {
  const record = { id: "capsule", kind: "capsule-document", path: `${gates}/stage-4/gate-capsule/seal.json`, sha256: "c".repeat(64), references: [] };
  const registryDeps = { safeRoot: root, commit: oid, hashText: (value) => (value === "drift" ? "d".repeat(64) : "c".repeat(64)),
    readBound: async () => "{}", entryAtCommit: async () => ({ oid, mode: "100644" }) };
  await expect(validateReferenceRegistry([record, { ...record }], [record, { ...record }], registryDeps)).rejects.toThrow("DUPLICATE_LOGICAL_ID");
  await expect(validateReferenceRegistry([{ ...record, references: ["missing"] }], [record], registryDeps)).rejects.toThrow("UNREGISTERED_REFERENCE");
  await expect(validateReferenceRegistry([record], [record], { ...registryDeps, hashText: () => "d".repeat(64) })).rejects.toThrow("BOUND_HASH_MISMATCH");
});
it("discovers nested path and reference fields and rejects an unreachable orphan", async () => {
  const seal = { id: "seal", kind: "capsule-document", path: `${gates}/stage-4/gate-capsule/seal.json`, sha256: "c".repeat(64), references: ["evidence"] };
  const evidenceRecord = { id: "evidence", kind: "evidence-artifact", path: `${gates}/stage-4/automated/A1/result.json`, sha256: "c".repeat(64),
    references: [] };
  const registryDeps = { safeRoot: root, commit: oid, hashText: () => "c".repeat(64), readBound: async () => "{}", entryAtCommit: async () => ({ oid,
    mode: "100644" }), rootIds: ["seal"], boundDocuments: [{ nestedEvidencePath: evidenceRecord.path, nestedReferences: ["evidence"] }] };
  await expect(validateReferenceRegistry([seal, evidenceRecord], [seal, evidenceRecord], registryDeps)).resolves.toHaveLength(2);
  await expect(validateReferenceRegistry([seal], [seal], registryDeps)).rejects.toThrow("UNREGISTERED_REFERENCE");
});
it("fails closed for every authority-bearing nested path/reference value", async () => {
  const gate = { contract: {}, verification: { gateResultPath: `${gates}/stage-4/gate-result.json`, gateResultSha256: "c".repeat(64), evidence: {} },
    approval: {}, seal: {} };
  const registry = (value, bytes = "{}") => buildClosureRegistry({ root, stages: [[4, gate]], blobs: {}, deps: { hashText: () => "c".repeat(64),
    readBound: async (_root, path) => (path.endsWith("seal.json") ? JSON.stringify(value) : bytes) } });
  const invalid = [
    [{ nestedPath: "/tmp/evil.json" }, "{}", "UNREGISTERED_REFERENCE"],
    [{ nestedReferences: ["missing"] }, "{}", "UNREGISTERED_REFERENCE"],
    [{ nestedPath: `${gates}/stage-4/automated/A1/nested.json` }, "{", "MALFORMED_REGISTERED_JSON"],
  ];
  for (const [value, bytes, error] of invalid) await expect(registry(value, bytes)).rejects.toThrow(error);
});
it("registers all 40 rooted blobs, gate results, and predecessor seals for Stage 4-to-5 closure", async () => {
  const blob = { oid, mode: "100644", type: "blob" };
  const blobs = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`protected-${index}.mjs`, blob]));
  const gate = (stage) => ({ contract: {}, verification: { gateResultPath: `${gates}/stage-${stage}/gate-result.json`,
    gateResultSha256: "c".repeat(64), evidence: {} }, approval: {}, seal: {} });
  const closure = await buildClosureRegistry({
    root, stages: [
      [2, gate(2)],
      [3, gate(3)],
      [4, gate(4)],
    ],
    blobs,
    deps: { hashText: () => "c".repeat(64), readBound: async () => "{}" },
  });
  expect(closure.records.filter((record) => record.kind === "repository-blob")).toHaveLength(40);
  expect(closure.records.map(({ id }) => id)).toEqual(expect.arrayContaining(["stage-1:promotion-seal.json", "stage-2:successor-seal.json",
    "stage-4:gate-result.json"]));
});
it("requires exact Stage 4 corpus, roster timing, body-free ledger, and processor reconciliation", () => {
  const fixture = stage4Groups();
  const stage4Deps = (boundStage2Inventory = fixture.boundStage2Inventory) => ({ hashText: sha256, boundStage2Inventory });
  expect(validStage4Artifacts(fixture.groups, stage4Deps())).toBe(true);
  expect(validStage4Artifacts(fixture.groups, stage4Deps(null))).toBe(false);
  const wrongRoster = stage4Groups(Array.from({ length: 12 }, (_, index) => `other-${index}`));
  expect(validStage4Artifacts(wrongRoster.groups, { hashText: sha256, boundStage2Inventory: wrongRoster.boundStage2Inventory })).toBe(false);
  for (const groups of invalidStage4Groups(fixture.groups)) expect(validStage4Artifacts(groups, stage4Deps())).toBe(false);
});
it("RED: binds all raw Stage 4 identities to the complete immutable Stage 2 fact corpus", () => {
  const fixture = stage4Groups();
  const stage4Deps = { hashText: sha256, boundStage2Inventory: fixture.boundStage2Inventory };
  expect(validStage4Artifacts(fixture.groups, stage4Deps)).toBe(true);
  const mutations = [
    (groups) => {
      const corpus = JSON.parse(groups.E1[2]);
      corpus.generations.pop();
      groups.E1[2] = JSON.stringify(corpus);
      groups.E1[3] = groups.E1[3].split("\n").slice(0, -1).join("\n");
      const adjudication = JSON.parse(groups.E1[5]);
      groups.E1[5] = JSON.stringify({ ...adjudication, records: adjudication.records.slice(0, -1) });
    },
    (groups) => {
      const ledger = groups.E1[3].split("\n").map(JSON.parse);
      ledger[0] = { ...ledger[0], processedBy: ["account-0"] };
      groups.E1[3] = ledger.map(JSON.stringify).join("\n");
      const corpus = JSON.parse(groups.E1[2]);
      corpus.generations[0] = ledger[0];
      groups.E1[2] = JSON.stringify(corpus);
    },
    (groups) => {
      const roster = JSON.parse(groups.E1[4]);
      roster.candidates[0] = { ...roster.candidates[0], effectiveFrom: "2026-08-11T00:00:00Z" };
      groups.E1[4] = JSON.stringify(roster);
    },
    (groups) => {
      const adjudication = JSON.parse(groups.E1[5]);
      adjudication.records[0] = { ...adjudication.records[0], processedBy: [] };
      groups.E1[5] = JSON.stringify(adjudication);
    },
  ];
  for (const mutate of mutations) {
    const groups = structuredClone(fixture.groups);
    mutate(groups);
    rebindStage4(groups);
    expect(validStage4Artifacts(groups, stage4Deps)).toBe(false);
  }
});
it("RED: requires eligible non-null decided assignments", () => {
  const fixture = invalidDecidedAssignment();
  expect(validStage4Artifacts(fixture.groups, { hashText: sha256, boundStage2Inventory: fixture.boundStage2Inventory })).toBe(false);
});
it("fails closed when the fixed Stage 2-to-3 production chain cannot bind facts", async () => {
  const reads = [];
  const deps = { safeRoot: root, hashText: sha256, readBound: recordingRead(reads) };
  await expect(validateEvidenceProfiles({}, { stage: 4, evidence: {} }, deps, oid, tree, "a".repeat(64)))
    .rejects.toThrow("STAGE4_EVIDENCE_COHERENCE_INVALID");
  expect(reads.sort()).toEqual(["stage-2/automated/A2/comment-author-facts.json",
    "stage-2/automated/A2/full-comment-inventory.json", "stage-2/gate-capsule/seal.json",
    "stage-2/gate-capsule/verification.json", "stage-3/gate-capsule/seal.json", "stage-3/gate-capsule/verification.json"]
    .map((path) => `${gates}/${path}`).sort());
});
