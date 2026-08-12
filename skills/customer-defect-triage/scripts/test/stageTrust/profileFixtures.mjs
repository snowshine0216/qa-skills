import { chmod, mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { text } from "../../lib/stageTrust/contract.mjs";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { resumeObservationExtraction } from "../../lib/observation-resume.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { RATE_CARD, createObservationFacts } from "../observation-resume-fixtures.mjs";
import { createObservationBundle } from "../observation-spawn-fixtures.mjs";
import { evidenceBytes, factArtifact, fullInventoryArtifact, playwrightReport, sourceRecordForFacts, vitestReport } from "./evidenceFixtures.mjs";
const observationFacts = await createObservationFacts();
export const oid = observationFacts.manifest.codeRevision;
export const tree = "d".repeat(40);
const outerIdentity = (commit, tree, manifest) => ({ sourceKind: "real_outer_orchestrator", candidateCommit: commit, candidateTree: tree,
  versionBundleSha256: manifest.versionBundleId });
const REAL_ARTIFACT_IDS = ["manifest", "receipt", "result", "resume", "trace", "cost", "journal", "sanitization"];
export const root = "/qa";
export const gates = `${root}/output/customer-defect-triage/gates`;
export const realDirectory = `${gates}/stage-2/attempts/v2/real/E2`;
export const source = canonicalJson({ records: [{ issueKey: "BCDA-10700", commentCount: 16, changelogCount: 45, assigneeAccountId: "account-1",
  assigneeDisplayName: null, updated: "2026-08-10T00:00:00.000Z", sourceRevision: "2026-08-10T00:00:00.000Z",
  sanitizedObservationEvidenceSha256: observationFacts.manifest.sanitizedInputHash }] });
export const greenResult = (extra = {}) => ({ schemaVersion: "customer-defect-triage/stage-gate-result/v1", status: "green", candidateCommit: oid,
  candidateTree: tree, residualFindingCount: 0, metrics: {}, ...extra });
export const impossibleStage5Date = () => {
  const predecessor = { stage4Commit: "a".repeat(40), capsuleChain: {} }, predecessorText = text(predecessor);
  const unsigned = { schemaVersion: "customer-defect-triage/stage-entry-seal/v1", approvedBy: "xuyin",
    approvedAt: "2026-02-30T00:00:00.000Z", stage4Commit: predecessor.stage4Commit, stage4GateResultSha256: "b".repeat(64),
    predecessorPath: "/fixture/predecessor.json", anchorCommit: "c".repeat(40), anchorTree: "d".repeat(40),
    predecessorSha256: sha256(predecessorText), stage4GateTrailer: `Customer-Defect-Triage-Stage-4-Gate: ${predecessor.stage4Commit}`,
    stage4PreflightTrailer: `Customer-Defect-Triage-Stage-4-Preflight-SHA256: ${sha256(predecessorText)}`,
    capsuleChain: predecessor.capsuleChain };
  return { predecessor, predecessorText, unsigned, seal: { ...unsigned, contentHash: sha256(text(unsigned)) } };
};
export const profileArtifacts = (contract) => Object.fromEntries(Object.entries(contract.evidence).map(([id, spec]) => [id, { profile: spec.profile,
  artifacts: spec.paths.map((path) => ({ path: `${gates}/stage-${contract.stage}/${path}`, sha256: "b".repeat(64) })) }]));
export const review = () => `candidateCommit: ${oid}\ncandidateTree: ${tree}\nstatus: green\n`;
export const genericResult = () => greenResult({ replayMismatchCount: 0, sharedWriterViolationCount: 0, staleFencePublishCount: 0,
  completeAttemptEvidence: true, missingBindingCount: 0, inventedZeroCount: 0, crossStreamMismatchCount: 0, goldenMatchRate: 1,
  lostHumanObservationCount: 0, expectedIssueCount: 6, matchedIssueCount: 6 });
export const genericEvidence = (path, profile = "closed") => {
  if (path.endsWith(".md")) return review();
  if (path.includes("vitest") || path.includes("playwright")) return JSON.stringify(vitestReport(profile));
  return JSON.stringify(genericResult());
};
const playwrightSpec = (title, index) => ({ tags: [], title, ok: true, id: title,
  file: "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs", line: index + 2, column: 1, tests: [{ timeout: 30_000,
  annotations: [], expectedStatus: "passed", projectName: "chromium", projectId: "chromium", status: "expected", results: [{ workerIndex: 0,
  parallelIndex: 0, status: "passed", duration: 1, errors: [], stdout: [], stderr: [], retry: 0, startTime: "2026-08-11T00:00:00.000Z",
  attachments: [], annotations: [] }] }] });
export const realPlaywright = () => ({ config: { rootDir: "/qa", projects: [{ outputDir: "output/playwright/customer-defect-triage", repeatEach: 1,
  retries: 0, metadata: {}, id: "chromium", name: "chromium", testDir: "skills/customer-defect-triage/scripts/test/browser", testIgnore: [],
  testMatch: [], timeout: 30_000 }] }, suites: [{ title: "customer defect triage",
  file: "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs", line: 1, column: 1,
  specs: ("triage-desktop triage-medium triage-mobile summary needs-human-review assignment-pending stale-revision " +
    "assignment-confirmed corrected-proposal no-proposal processed-non-triage")
    .split(" ").map(playwrightSpec) }], errors: [], stats: { startTime: "2026-08-11T00:00:00.000Z", duration: 1, expected: 1,
  unexpected: 0, flaky: 0, skipped: 0 } });
export const sourceHash = sha256(source);
export const relocatedArtifactTree = async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-relocated-"));
  const entries = Array.from({ length: 140 }, (_, index) => `tree/${String(index).padStart(3, "0")}.json`);
  await Promise.all(entries.map(async (path) => {
    const target = join(root, path);
    await mkdir(join(target, ".."), { recursive: true, mode: 0o700 });
    await writeFile(target, `${path}\n`, { mode: 0o644 });
  }));
  const lines = entries.map((path) => `${sha256(`${path}\n`)}  ./${path}`).join("\n");
  const manifest = `${lines}\n`;
  await writeFile(join(root, "migration-manifest.sha256"), manifest, { mode: 0o644 });
  return { root, entries, expected: { manifestSha256: sha256(manifest), count: entries.length } };
};
export const stage2Facts = () => factArtifact(oid, tree, sourceHash);
const stage1Anchor = (reconciliation, sources, cutoff = "2026-08-11T00:00:00.000Z") => ({ reconciliationSha256: sha256(reconciliation),
  sourceSetSha256: sha256(canonicalJson(sources.map(({ issueKey, sourceRecordSha256 }) => ({ issueKey, sourceRecordSha256 }))
    .sort((left, right) => left.issueKey.localeCompare(right.issueKey)))), sourceCount: sources.length, cutoff });
export const stage1FactBindingFixture = () => {
  const facts = JSON.parse(stage2Facts()), sourceBytes = text(sourceRecordForFacts(stage2Facts()));
  const reconciliation = canonicalJson({ records: [{ issueKey: "BCDA-10700", commentCount: 16, changelogCount: 45, assigneeAccountId: "account-1",
    assigneeDisplayName: null, updated: facts.facts[0].sourceRevision, sourceRevision: facts.facts[0].sourceRevision }] });
  const bound = { ...facts, stage1SourceRecordSha256: sha256(sourceBytes), stage1SourceManifestSha256: sha256(reconciliation) };
  const deps = (record = sourceBytes, manifest = reconciliation) => ({ approvedStage1SourceRecordSha256: sha256(sourceBytes), hashText: sha256,
    readStage1Source: async (_root, path) => path.endsWith("reconciliation.json") ? manifest : record });
  const forgedFacts = bound.facts.map((fact, index) => ({ ...fact, commentId: `forged-${index}` }));
  const forged = { ...bound, facts: forgedFacts, acceptance: { ...bound.acceptance, acceptedCommentIds: forgedFacts.map(({ commentId }) => commentId) } };
  const invalid = canonicalJson({ ...JSON.parse(sourceBytes), checksum: "f".repeat(64) });
  const wrongCount = canonicalJson({ records: [{ ...JSON.parse(reconciliation).records[0], commentCount: 15 }] });
  const forgedRecord = text(sourceRecordForFacts(JSON.stringify(forged)));
  const invalidBindings = [[bound, ["forged", reconciliation]],
    [{ ...forged, stage1SourceRecordSha256: sha256(forgedRecord) }, [forgedRecord, reconciliation]],
    [{ ...bound, stage1SourceRecordSha256: "f".repeat(64) }, [sourceBytes, reconciliation]],
    [{ ...bound, stage1SourceRecordSha256: sha256(invalid) }, [invalid, reconciliation]],
    [{ ...bound, stage1SourceManifestSha256: sha256(wrongCount) }, [sourceBytes, wrongCount]]];
  return { bound, deps, invalidBindings };
};
export const stage1InventoryFixture = () => {
  const facts = stage2Facts(), sourceBytes = text(sourceRecordForFacts(facts));
  const reconciliation = text({ projects: ["BCDA", "BCED", "BCFR", "BCIN", "BCVE"], records: [{ issueKey: "BCDA-10700",
    commentCount: 16, sourceRevision: JSON.parse(facts).facts[0].sourceRevision }] });
  const inventory = fullInventoryArtifact(oid, tree, facts, sha256(reconciliation)), anchor = stage1Anchor(reconciliation, JSON.parse(inventory).sources);
  const deps = (record = sourceBytes, manifest = reconciliation, approvedStage1E1 = anchor) => ({ hashText: sha256, approvedStage1E1,
    readStage1Source: async (_root, path) => path.endsWith("reconciliation.json") ? manifest : record });
  return { anchor, deps, inventory, reconciliation, sourceBytes };
};
const gateRoot = (home, stage) => join(home, "output/customer-defect-triage/gates", `stage-${stage}`);
const writers = Object.fromEntries(["trace", "cost", "journal"].map((stream) => [stream,
  async (record) => ({ schemaVersion: "customer-defect-triage/observation-stream-write-receipt/v1", stream, writeId: `${stream}-fixture`,
  recordHash: sha256(canonicalJson(record)) })]));
const e2Artifact = (stage, id, spec, index, commit, tree, real, sourceHash, revision, inventory, repository) => {
  if (stage === 2 && id === "E2") return real[index];
  if (spec.profile === "stage2-a2-tests-and-body-free-facts" && index === 1) return factArtifact(commit, tree, sourceHash, revision);
  if (spec.profile === "stage2-a2-tests-and-body-free-facts" && index === 2) return inventory;
  return evidenceBytes(spec.profile, commit, tree, index, repository);
};
const artifactPath = (home, stage, path, repository) => (path.startsWith("@repository/") ? join(repository, path.slice(12)) : join(gateRoot(home,
  stage), path));
const gateResult = (contract, commit, tree) => text({ schemaVersion: "customer-defect-triage/stage-gate-result/v1", status: "green",
  candidateCommit: commit, candidateTree: tree, residualFindingCount: 0, metrics: {}, evidence: Object.fromEntries([...contract.automated,
  ...contract.eyeball].map((id) => [id, "a".repeat(64)])) });
const stage2Context = async (home) => {
  const source = await readFile(join(gateRoot(home, 1), "eyeball/E1/reconciliation.json"), "utf8");
  return { source, sourceHash: sha256(source), revision: JSON.parse(source).records.find(({ issueKey }) => issueKey === "BCDA-10700")?.sourceRevision };
};
const fullInventory = async (home, commit, tree) => {
  const base = join(gateRoot(home, 1), "eyeball/E1");
  const manifestBytes = await readFile(join(base, "reconciliation.json"), "utf8");
  const manifest = JSON.parse(manifestBytes);
  const rows = manifest.candidates ?? manifest.records;
  const sources = await Promise.all(rows.map(async (row) => {
    const issueKey = row.key ?? row.issueKey;
    const bytes = await readFile(join(base, "source-records", `${issueKey}.json`), "utf8");
    return { row, source: JSON.parse(bytes), bytes };
  }));
  const comments = sources.flatMap(({ source }) => source.comments.map((comment) => ({ issueKey: source.issueKey, lifecycleGeneration: 1,
    commentId: comment.id, commentCreatedAt: new Date(comment.created).toISOString(), authorAccountId: comment.author?.accountId ?? null,
    authorAccountType: comment.author?.accountType ?? null, sourceRevision: source.sourceRevision, sourcePolicyVersion: source.sourcePolicyVersion,
    redactionProfileVersion: source.redactionProfileVersion, asOfCutoff: "2026-08-10T01:33:05.412Z" })));
  return text({ schemaVersion: "customer-defect-triage/full-comment-inventory/v1", candidateCommit: commit, candidateTree: tree,
    stage1ReconciliationSha256: sha256(manifestBytes), projects: manifest.projects, issueCount: sources.length, commentCount: comments.length,
    sources: sources.map(({ source, bytes }) => ({ issueKey: source.issueKey, commentCount: source.comments.length,
      sourceRecordSha256: sha256(bytes), sourceRevisionSha256: sha256(source.sourceRevision) })), comments });
};
export const writeEvidence = async (home, stage, contract, commit, tree, writeProtected, real = [], repository = process.cwd()) => {
  const context = stage === 2 ? await stage2Context(home) : { sourceHash: "a".repeat(64) };
  if (stage === 2) await writeProtected(join(gateRoot(home, 1), "eyeball/E1/source-records/BCDA-10700.json"),
    text(sourceRecordForFacts(factArtifact(commit, tree, context.sourceHash, context.revision))));
  if (stage === 2) context.inventory = await fullInventory(home, commit, tree);
  const entries = Object.entries(contract.evidence);
  const bytes = (id, spec, index) => e2Artifact(stage, id, spec, index, commit, tree, real, context.sourceHash,
    context.revision, context.inventory, repository);
  await Promise.all(
    entries.flatMap(([id, spec]) =>
      spec.paths.map(async (path, index) => {
        const target = artifactPath(home, stage, path, repository);
        await writeProtected(target, bytes(id, spec, index));
        if (path.startsWith("@repository/")) await chmod(target, 0o644);
      }),
    ),
  );
  await writeProtected(join(gateRoot(home, stage), "gate-result.json"), gateResult(contract, commit, tree));
  return Object.fromEntries(entries.map(([id, spec]) => [id, { profile: spec.profile, artifacts: spec.paths.map((path,
    index) => ({ path: artifactPath(home, stage, path, repository), sha256: sha256(bytes(id, spec, index)) })) }]));
};
export async function producerShapedE2(commit, tree, directory, source) {
  const facts = await createObservationFacts();
  const bundle = createObservationBundle({ ...facts.manifest, codeRevision: commit });
  const resultPath = `${directory}/validated-result.json`;
  const manifest = { ...facts.manifest, status: "awaiting_outer_orchestrator", codeRevision: commit,
    sanitizedInputRef: `${directory.replace("/stage-2/attempts/v2/real/E2", "/stage-1")}/eyeball/E1/reconciliation.json#sha256=${sha256(source)}`,
    versionBundleId: bundle.versionBundleId, resultPath };
  const resultDocument = { ...facts.result, manifestHash: sha256(canonicalJson(manifest)), versionBundleId: bundle.versionBundleId, resultPath };
  const receipt = { ...facts.receipt, manifestHash: sha256(canonicalJson(manifest)), resultHash: sha256(canonicalJson(resultDocument)), resultPath };
  const receiptPath = `${directory}/dispatch-receipt.json`;
  const documents = { [`${directory}/manifest.json`]: manifest, [resultPath]: resultDocument, [receiptPath]: receipt };
  const resume = await resumeObservationExtraction(`${directory}/manifest.json`, resultPath, { receiptPath, rateCard: RATE_CARD,
    versionBundle: bundle, readJson: async (path) => documents[path], writers });
  const sanitization = { schemaVersion: "customer-defect-triage/sanitized-evidence-manifest/v1", ...outerIdentity(commit, tree, manifest),
    runId: manifest.runId, issueKey: manifest.issueKey, lifecycleGeneration: manifest.lifecycleGeneration,
    sanitizedInputHash: manifest.sanitizedInputHash, residualFindingCount: 0 };
  const artifacts = [manifest, receipt, resultDocument, resume, ...Object.values(resume.receipts), sanitization].map(canonicalJson);
  const verification = { schemaVersion: "customer-defect-triage/real-outer-orchestrator-verification/v1", status: "green", ...outerIdentity(commit,
    tree, manifest), attemptId: receipt.attemptId, artifactIds: REAL_ARTIFACT_IDS, artifactHashes: artifacts.map(sha256),
    completeRealArtifactCount: 8, exactCommitMatch: true, crossStreamMismatchCount: 0, residualFindingCount: 0 };
  const approval = { schemaVersion: "customer-defect-triage/real-outer-orchestrator-approval/v1", approvedBy: "outer-fixture-reviewer",
    approvalScope: "real-outer-orchestrator", verificationSha256: sha256(text(verification)), candidateCommit: commit, candidateTree: tree,
    versionBundleSha256: manifest.versionBundleId, attemptId: receipt.attemptId, artifactIds: verification.artifactIds,
    artifactHashes: verification.artifactHashes };
  return { artifacts, verification: text(verification), approval: text(approval) };
}
export const real = await producerShapedE2(oid, tree, realDirectory, source);
export const rawArtifacts = real.artifacts;
export const realVerification = JSON.parse(real.verification);
export { canonicalJson, factArtifact, observationFacts, playwrightReport, sha256, vitestReport };
