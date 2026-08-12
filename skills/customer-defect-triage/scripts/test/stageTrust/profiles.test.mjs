import { expect, it } from "vitest";
import { STAGE_2_CONTRACT, STAGE_3_CONTRACT, STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT, STAGE_7_CONTRACT,
  text, validateCanonicalGateResult, validateStageContract } from "../../lib/stageTrust/contract.mjs";
import { validEvidenceProfile, validStage1FactBinding } from "../../lib/stageTrust/profiles.mjs";
import { validFullCommentInventory, validStage4Cohesion } from "../../lib/stageTrust/rollout.mjs";
import { validateEvidenceProfiles, writeGate } from "../../lib/stageTrust/gates.mjs";
import { validRealArtifact } from "../../lib/stageTrust/fs.mjs";
import { jiraTimestamp, rfc3339, validManifest, validReceipt, validResult } from "../../lib/stageTrust/observation.mjs";
import { canonicalJson, genericEvidence, genericResult, gates, greenResult, oid, observationFacts, playwrightReport, profileArtifacts,
  rawArtifacts, realDirectory, realVerification, root, sha256, stage1FactBindingFixture, stage1InventoryFixture, stage2Facts, tree,
  vitestReport } from "./profileFixtures.mjs";
import { evidenceBytes } from "./evidenceFixtures.mjs";
import { stage4Groups } from "./rolloutFixtures.mjs";
const profileDeps = (bytes) => ({ safeRoot: root, repositoryRoot: root, hashText: () => "b".repeat(64), readBound: async (_root, path) => bytes[path] });
const bytesFor = (contract) => Object.fromEntries(Object.entries(profileArtifacts(contract)).flatMap(([,
  group]) => group.artifacts.map(({ path }) => [path, genericEvidence(path, group.profile)])));
const evidenceProfile = (profile, value, index = 0) => validEvidenceProfile(profile, JSON.stringify(value), oid, tree, index, [], root);
it("rejects legacy Stage 2 A1-A4 and accepts only A1-A5/E1-E2", () => {
  expect(() => validateStageContract({ ...STAGE_2_CONTRACT, automated: ["A1", "A2", "A3", "A4"] })).toThrow("INVALID_STAGE_CONTRACT");
  expect(validateStageContract(STAGE_2_CONTRACT)).toEqual(STAGE_2_CONTRACT);
});
it("validates contracts without freezing or sorting caller-owned input", () => {
  const candidate = JSON.parse(JSON.stringify(STAGE_2_CONTRACT));
  const before = JSON.stringify(candidate);
  expect(validateStageContract(candidate)).toEqual(STAGE_2_CONTRACT);
  expect([Object.isFrozen(candidate), JSON.stringify(candidate)]).toEqual([false, before]);
});
it("binds Stage 2 acceptance facts to immutable Stage 1 bytes", async () => {
  const { bound, deps, invalidBindings } = stage1FactBindingFixture();
  await expect(validStage1FactBinding(JSON.stringify(bound), root, deps())).resolves.toBe(true);
  for (const [candidate, supplied] of invalidBindings) await expect(validStage1FactBinding(JSON.stringify(candidate), root,
    deps(...supplied))).resolves.toBe(false);
});
it("accepts only canonical gate documents and closed evidence profiles", async () => {
  const canonical = { ...greenResult(), evidence: profileArtifacts(STAGE_5_CONTRACT) };
  expect([validateCanonicalGateResult(canonical, STAGE_5_CONTRACT), validateCanonicalGateResult({ ...canonical, evidence: {} },
    STAGE_5_CONTRACT)]).toEqual([true, false]);
  const contract = { ...STAGE_6_CONTRACT, automated: ["A1"], eyeball: [], evidence: { A1: STAGE_6_CONTRACT.evidence.A1 } };
  const bytes = bytesFor(contract);
  await expect(validateEvidenceProfiles(profileArtifacts(contract), contract, profileDeps(bytes), oid, tree)).resolves.toEqual(expect.any(Object));
  bytes[`${gates}/stage-6/automated/A1/vitest.json`] = "{}";
  await expect(validateEvidenceProfiles(profileArtifacts(contract), contract, profileDeps(bytes), oid, tree)).rejects.toThrow("EVIDENCE_PROFILE_INVALID");
});
it("rejects generic, copied, malformed, and secret-bearing evidence", () => {
  const profiles = [STAGE_3_CONTRACT, STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT,
    STAGE_7_CONTRACT].flatMap((contract) => Object.values(contract.evidence).map(({ profile }) => profile));
  expect(profiles.every((profile) => !evidenceProfile(profile, genericResult()))).toBe(true);
  expect(evidenceProfile("vitest-json", { ...vitestReport(), candidateCommit: oid })).toBe(false);
  expect(evidenceProfile("vitest-json", { ...vitestReport(), meta: { password: "x" } })).toBe(false);
  expect(validEvidenceProfile("playwright-json", JSON.stringify({ ...playwrightReport(), meta: { secret: "x" } }), oid, tree, 0)).toBe(false);
});
it("requires rooted Vitest suites, aggregates, and passing assertions", () => {
  const report = vitestReport("stage3-summary-tests");
  expect(evidenceProfile("stage3-summary-tests", report)).toBe(true);
  const copies = [
    { ...report, testResults: report.testResults.map((suite) => ({ ...suite, name: suite.name.split("/").at(-1) })) },
    { ...report, numPassedTests: 2, numTotalTests: 2 },
    { ...report, success: false },
  ];
  copies.push({ ...report, testResults: [{ ...report.testResults[0], assertionResults: [{ ...report.testResults[0].assertionResults[0],
    status: "failed" }] }] });
  expect(copies.every((copy) => !evidenceProfile("stage3-summary-tests", copy))).toBe(true);
  expect(validEvidenceProfile("stage4-owner-evaluation", evidenceBytes("stage4-owner-evaluation", oid, tree), oid, tree, 0, [], root)).toBe(true);
});
it("RED: binds A1 suite identities to the documented repository-relative paths", () => {
  const report = vitestReport("stage2-a1-tests");
  expect(validEvidenceProfile("stage2-a1-tests", JSON.stringify(report), oid, tree, 0, [], root)).toBe(true);
  const copied = structuredClone(report);
  copied.testResults[2].name = `${root}/skills/customer-defect-triage/scripts/test/gateCapsule.test.mjs`;
  expect(validEvidenceProfile("stage2-a1-tests", JSON.stringify(copied), oid, tree, 0, [], root)).toBe(false);
  const counterfeit = structuredClone(report);
  counterfeit.testResults[2].name = `${root}/skills/counterfeit/scripts/test/stageTrust/gateCapsule.test.mjs`;
  expect(validEvidenceProfile("stage2-a1-tests", JSON.stringify(counterfeit), oid, tree, 0, [], root)).toBe(false);
});
it("accepts authentic Vitest 4 logical suite counters without relaxing exact A1 files", () => {
  const report = vitestReport("stage2-a1-tests", root);
  report.numPassedTestSuites = 12;
  report.numTotalTestSuites = 12;
  expect(validEvidenceProfile("stage2-a1-tests", JSON.stringify(report), oid, tree, 0, [], root)).toBe(true);
  report.numTotalTestSuites = 11;
  expect(validEvidenceProfile("stage2-a1-tests", JSON.stringify(report), oid, tree, 0, [], root)).toBe(false);
});
it("rejects duplicate, missing, extra, pending, todo, and failed active Vitest files", () => {
  const mutations = [
    (value) => ({ ...value, testResults: [...value.testResults, value.testResults[0]] }),
    (value) => ({ ...value, testResults: value.testResults.slice(1) }),
    (value) => ({ ...value, testResults: [...value.testResults, { ...value.testResults[0], name: `${root}/skills/customer-defect-triage/scripts/test/extra.test.mjs` }] }),
    (value) => ({ ...value, numPendingTests: 1 }), (value) => ({ ...value, numTodoTests: 1 }),
    (value) => ({ ...value, testResults: [{ ...value.testResults[0], assertionResults: [{ ...value.testResults[0].assertionResults[0], status: "failed" }] }, ...value.testResults.slice(1)] }),
  ];
  expect(mutations.every((mutate) => !validEvidenceProfile("stage2-a1-tests", JSON.stringify(mutate(vitestReport("stage2-a1-tests", root))), oid, tree, 0, [], root))).toBe(true);
});
it("rejects duplicate assertion identities in active Stage 2 Vitest JSON", () => {
  const report = vitestReport("stage2-a1-tests", root);
  report.testResults[1] = { ...report.testResults[1], assertionResults: [{ ...report.testResults[1].assertionResults[0],
    fullName: report.testResults[0].assertionResults[0].fullName }] };
  expect(validEvidenceProfile("stage2-a1-tests", JSON.stringify(report), oid, tree, 0, [], root)).toBe(false);
});
it("rejects Stage 2 E1 markdown without chronological provenance markers", () => {
  const superficial = `candidateCommit: ${oid}\ncandidateTree: ${tree}\nstatus: green\n`;
  expect([0, 1].every((index) => !validEvidenceProfile("chronological-review", superficial, oid, tree, index, [], root))).toBe(true);
});
it("validates body-free facts against the immutable Stage 1 source bytes", async () => {
  const facts = JSON.parse(stage2Facts());
  expect(validEvidenceProfile("vitest-and-body-free-facts", JSON.stringify({ ...facts, facts: [{ ...facts.facts[0], nested: { body: "leak" } }] }),
    oid, tree, 1)).toBe(false);
  const invalidFacts = [{ ...facts, facts: [] }, { ...facts, candidateCommit: "a".repeat(40) }, { ...facts, renderedFactCount: 15 }];
  expect(invalidFacts.every((copy) => !validEvidenceProfile("stage2-a2-tests-and-body-free-facts", JSON.stringify(copy), oid, tree, 1))).toBe(true);
});
it("RED: rejects a truncated inventory and any reconciliation or source-record drift", async () => {
  const { deps, inventory, reconciliation, sourceBytes } = stage1InventoryFixture();
  await expect(validFullCommentInventory(inventory, root, deps(), oid, tree)).resolves.toBe(true);
  const truncated = { ...JSON.parse(inventory), comments: JSON.parse(inventory).comments.slice(1), commentCount: 15 };
  await expect(validFullCommentInventory(text(truncated), root, deps(), oid, tree)).resolves.toBe(false);
  await expect(validFullCommentInventory(inventory, root, deps(`{}`, reconciliation), oid, tree)).resolves.toBe(false);
  await expect(validFullCommentInventory(inventory, root, deps(sourceBytes, text({ records: [] })), oid, tree)).resolves.toBe(false);
  const rehashed = JSON.parse(inventory);
  rehashed.sources[0].sourceRecordSha256 = "f".repeat(64);
  await expect(validFullCommentInventory(text(rehashed), root, deps(sourceBytes, reconciliation), oid, tree)).resolves.toBe(false);
});
it("RED: accepts calendar-valid Jira offsets but rejects impossible dates and self-selected inventory bounds", async () => {
  expect([jiraTimestamp("2026-08-07T04:01:12.090-0400"), jiraTimestamp("2026-02-30T04:01:12.090-0400"),
    rfc3339("2026-08-07T04:01:12.090-0400")]).toEqual([true, false, false]);
  const fixture = stage1InventoryFixture(), inventory = JSON.parse(fixture.inventory), deps = fixture.deps();
  expect(await validFullCommentInventory(text(inventory), root, deps, oid, tree)).toBe(true);
  const altered = structuredClone(inventory);
  altered.comments[0].lifecycleGeneration = 2;
  expect(await validFullCommentInventory(text(altered), root, deps, oid, tree)).toBe(false);
  const selfSelected = structuredClone(inventory);
  selfSelected.comments = selfSelected.comments.map((comment) => ({ ...comment, asOfCutoff: "2026-08-12T00:00:00.000Z" }));
  expect(await validFullCommentInventory(text(selfSelected), root, deps, oid, tree)).toBe(false);
});
it("preserves every Stage 4 frozen hash across groups", () => {
  expect(STAGE_4_CONTRACT.evidence.E1.paths.slice(2)).toEqual(["real-owner-evaluation/corpus/corpus-manifest.json",
    "real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl", "approvals/final-eligible-roster.json",
    "real-owner-evaluation/adjudication/adjudication-manifest.json", "real-owner-evaluation/frozen/frozen-evaluation-manifest.json"]);
  const hashes = { frozenEvaluationManifestSha256: "a".repeat(64), rosterApprovalSha256: "b".repeat(64), evaluationSha256: "c".repeat(64),
    proposalBundleSha256: "d".repeat(64), versionBundleSha256: "e".repeat(64) };
  const coherent = Object.fromEntries(Object.keys(STAGE_4_CONTRACT.evidence).map((id) => [id, [JSON.stringify(hashes)]]));
  expect(validStage4Cohesion(coherent)).toBe(true);
  expect(validStage4Cohesion({ ...coherent, A4: [JSON.stringify({ ...hashes, evaluationSha256: "f".repeat(64) })] })).toBe(false);
});
it("keeps Stage 5 plan paths and distinct review semantics", () => {
  expect([STAGE_5_CONTRACT.evidence.A4, STAGE_5_CONTRACT.evidence.A1]).toEqual([
    { paths: ["knowledge-sync-report.json", "knowledge-sync-report.md"], profile: "stage5-replay" },
    { paths: ["automated/A1/vitest.json"], profile: "stage5-a1-tests" },
  ]);
  const reviewStatuses = ["stage5-ready-review", "stage5-incomplete-reopened-review"].map((profile) => validEvidenceProfile(profile,
    evidenceBytes(profile, oid, tree), oid, tree, 0));
  expect([...reviewStatuses, validEvidenceProfile("stage5-ready-review", `candidateCommit: ${oid}\ncandidateTree: ${tree}\nstatus: green\n`, oid,
    tree, 0)]).toEqual([true, true, false]);
});
it("rejects legacy Stage 6 report-only evidence", () => {
  const approval = { schemaVersion: "customer-defect-triage/operator-directory-approval/v1", candidateCommit: oid, candidateTree: tree,
    approvedBy: "fixture", directorySha256: "a".repeat(64), approvalSha256: "b".repeat(64), nested: { body: "leak" } };
  expect([validEvidenceProfile("stage6-operator-approval", JSON.stringify(approval), oid, tree, 0), validEvidenceProfile("stage6-playwright",
    evidenceBytes("stage6-playwright", oid, tree), oid, tree, 0)]).toEqual([false, false]);
});
it("joins Stage 6 operator verification to exact directory and xuyin approval bytes", async () => {
  const directory = JSON.stringify({ version: "operators-v1", operators: [{ accountId: "qe-1" }] });
  const approval = { schemaVersion: "customer-defect-triage/operator-directory-approval/v1", candidateCommit: oid, candidateTree: tree,
    decision: "approved", directoryPath: "skills/customer-defect-triage/config/operator-directory.json", directoryVersion: "operators-v1",
    directorySha256: sha256(directory), enabledAccountIds: ["qe-1"], allowedRoles: ["operator"], reviewedBy: "xuyin", approvedAt: "2026-08-11T00:00:00Z" };
  expect(validEvidenceProfile("stage6-operator-approval", JSON.stringify({ ...approval, approvedAt: "2026-02-30T00:00:00Z" }), oid, tree, 0)).toBe(false);
  const result = { ...genericResult(), approvalHashMismatchCount: 0, newCommandBypassCount: 0, sameCommandSubstitutionCount: 0,
    routineChannelNameCount: 0, directoryApproved: true, directorySha256: sha256(directory), approvalSha256: sha256(JSON.stringify(approval)) };
  const contract = { ...STAGE_6_CONTRACT, automated: ["A3"], eyeball: ["E2"], evidence: { A3: STAGE_6_CONTRACT.evidence.A3,
    E2: STAGE_6_CONTRACT.evidence.E2 } };
  const artifacts = { A3: { profile: "stage6-operator", artifacts: [{ path: "a3", sha256: sha256(JSON.stringify(result)) }] },
    E2: { profile: "stage6-operator-approval", artifacts: [{ path: "e2", sha256: sha256(JSON.stringify(approval)) }] } };
  const readBound = async (_root, path) => (path === "a3" ? JSON.stringify(result) : JSON.stringify(approval));
  const deps = { safeRoot: root, repositoryRoot: root, hashText: sha256, readBound, readRepositoryBound: async () => directory };
  await expect(validateEvidenceProfiles(artifacts, contract, deps, oid, tree)).resolves.toEqual(expect.any(Object));
  result.approvalSha256 = "a".repeat(64);
  artifacts.A3.artifacts[0].sha256 = sha256(JSON.stringify(result));
  await expect(validateEvidenceProfiles(artifacts, contract, deps, oid, tree)).rejects.toThrow("EVIDENCE_PROFILE_INVALID");
});
it("rejects E2 substitutions, identity drift, timing drift, and forged producer fields", () => {
  const [manifest, receipt, result] = rawArtifacts.slice(0, 3).map(JSON.parse);
  expect(rawArtifacts.every((bytes, index) => validRealArtifact(bytes, realVerification, index, rawArtifacts))).toBe(true);
  expect(validRealArtifact(rawArtifacts[0], { ...realVerification, artifactHashes: ["f".repeat(64), ...realVerification.artifactHashes.slice(1)] }, 0,
    rawArtifacts)).toBe(false);
  expect(validRealArtifact(JSON.stringify(greenResult({ sourceKind: "real_outer_orchestrator", artifactId: "manifest",
    artifactSha256: realVerification.artifactHashes[0], attemptId: "attempt-1", versionBundleSha256: "1".repeat(64) })), realVerification, 0)).toBe(false);
  const copied = Object.assign(structuredClone(rawArtifacts), { 2: canonicalJson({ ...observationFacts.result, runId: "prior-run" }) });
  expect(validRealArtifact(copied[2], realVerification, 2, copied)).toBe(false);
  expect(validResult({ ...result, observedModel: "other-model" }, manifest)).toBe(false);
  expect(validReceipt({ ...receipt, observedReasoning: "high" }, manifest, result, realVerification)).toBe(false);
  expect(validReceipt({ ...receipt, timing: { ...receipt.timing, totalElapsedMs: 0 } }, manifest, result, realVerification)).toBe(false);
  const mutations = [{ runId: "" }, { modelCallId: "" }, { promptId: "" }, { outputSchemaId: "" }, { evidenceIds: [] },
    { requestedProvider: "other" }, { requestedModel: "other" }, { requestedReasoning: "high" }, { maxPromptTokens: 11999 },
    { maxResponseTokens: 1999 }, ...["issueFingerprint", "sanitizedInputHash", "promptHash", "outputSchemaHash",
    "versionBundleId"].map((key) => ({ [key]: "not-a-hash" })), { sanitizedInputRef: "inputs/BCDA-10700.json" }, { resultPath: "/tmp/copied-result.json" }];
  expect(validManifest(manifest, realVerification, realDirectory)).toBe(true);
  const sourceRevision = "2026-08-07T04:01:12.090-0400";
  const offsetManifest = { ...manifest, sourceRevision, issueFingerprint: sha256(canonicalJson({ issueKey: manifest.issueKey,
    sourceRevision: new Date(sourceRevision).toISOString(), sanitizedInputHash: manifest.sanitizedInputHash })) };
  expect([validManifest(offsetManifest, realVerification, realDirectory), validManifest({ ...offsetManifest,
    sourceRevision: "2026-02-30T04:01:12.090-0400" }, realVerification, realDirectory)]).toEqual([true, false]);
  expect(mutations.every((mutation) => !validManifest({ ...manifest, ...mutation }, realVerification, realDirectory))).toBe(true);
  const invalidReceipts = [{ ...receipt, rateCardVersion: "other" }, { ...receipt, rateUnit: "per_token" },
    { ...receipt, tokenSemantics: { ...receipt.tokenSemantics, inputExcludesCached: false } }];
  expect(invalidReceipts.every((copy) => !validReceipt(copy, manifest, result, realVerification))).toBe(true);
});
it("accepts unavailable tokens only with provider provenance and rejects weakened contracts", async () => {
  const [manifest, receipt, result] = rawArtifacts.slice(0, 3).map(JSON.parse);
  const unavailable = structuredClone(receipt);
  Object.values(unavailable.tokens).forEach((token) => Object.assign(token, { value: null, reason: "provider_did_not_report", source: "unavailable" }));
  expect(validReceipt(unavailable, manifest, result, realVerification)).toBe(true);
  unavailable.tokens.inputTokens.reason = "unexplained";
  expect(validReceipt(unavailable, manifest, result, realVerification)).toBe(false);
  const contract = { ...STAGE_3_CONTRACT, evidence: { ...STAGE_3_CONTRACT.evidence, A5: { paths: ["automated/A5/result.json"], profile: "command-result" } } };
  const input = { stage: 3, contract, nextContract: STAGE_4_CONTRACT, approvedBy: "fixture", candidateCommit: oid, candidateTree: tree,
    predecessorSealSha256: "e".repeat(64), successorSealSha256: "f".repeat(64), predecessorCapsuleSealSha256: "a".repeat(64), evidence: [],
    directory: "/gate" };
  await expect(writeGate(input, {})).rejects.toThrow("INVALID_STAGE_CONTRACT");
});
