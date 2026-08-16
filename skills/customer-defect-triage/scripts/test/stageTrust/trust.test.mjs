import { describe, expect, it } from "vitest";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NODE_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";
import { STAGE_2_CONTRACT, STAGE_3_CONTRACT, STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT, STAGE_7_CONTRACT } from "../../lib/stageTrust/contract.mjs";
import { validEvidenceProfile } from "../../lib/stageTrust/profiles.mjs";
import { runStageTrust, validateStage7Options } from "../../stage-trust.mjs";
import { validStage4Artifacts } from "../../lib/stageTrust/rollout.mjs";
import { createStageTrustFs } from "../../lib/stageTrust/fs.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { promptEvidenceMatchesStage1Facts, validManifest, validReceipt, validResult } from "../../lib/stageTrust/observation.mjs";
import { canonicalJson, rawArtifacts, realVerification, source, stage2Facts } from "./profileFixtures.mjs";
import { sourceRecordForFacts } from "./evidenceFixtures.mjs";
import { makeHistory } from "./gitFixtures.mjs";
import { rebindCanary, rebindShadow, rolloutGroup, stage4Groups } from "./rolloutFixtures.mjs";
const paths = ("shadow/scope shadow/window shadow/evidence-manifest shadow/approval canary/scope canary/window canary/evidence-manifest " +
  "canary/approval rollback-rehearsal/receipt rollback-rehearsal/approval cutover/approval " +
  "verification/result").split(" ").map((path) => `rollout/real/${path}.json`);
const rolloutKeys = ("--shadow-scope --shadow-window --real-shadow --shadow-approval --canary-scope --canary-window --real-canary " +
  "--canary-approval --rollback-receipt --rollback-approval --cutover-approval --real-verification").split(" ");
const rolloutOptions = (root) => Object.fromEntries(rolloutKeys.map((key, index) => [key,
  `${root}/output/customer-defect-triage/gates/stage-7/${paths[index]}`]));
const invalidRollout = ({ base, group }) => expect(validEvidenceProfile("stage7-rollout", group[1], base.candidateCommit, base.candidateTree, 1,
  group)).toBe(false);
const manifestForPrompt = (manifest, prompt, sanitizedInputHash, issueKey = manifest.issueKey) => ({ ...manifest, issueKey, prompt,
  promptHash: sha256(prompt), sanitizedInputHash, issueFingerprint: sha256(canonicalJson({ issueKey, sourceRevision: manifest.sourceRevision,
  sanitizedInputHash })) });
it("RED: accepts Stage 7 literal paths only at the active QA root", () => {
  const values = rolloutOptions("/tmp/qa-root");
  expect(() => validateStage7Options(7, values)).not.toThrow();
  expect(() => validateStage7Options(7, { ...values, "--real-canary": `${values["--real-canary"]}.forged` })).toThrow("GATE_WRITE_INVALID");
});
it("GREEN: keeps launcher production import closure sealed from mutable observation runtime", async () => {
  const files = ["../../stage-trust.mjs", "../../lib/stageTrust/contract.mjs", "../../lib/stageTrust/core.mjs", "../../lib/stageTrust/fs.mjs",
    "../../lib/stageTrust/observation.mjs"];
  const sources = await Promise.all(files.map((path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8")));
  expect(sources.join("\n")).not.toMatch(/from ['\"]\.\.\/observation-(?:schema|prompt|spawn)\.mjs['\"]/);
});
it("RED: binds each real result observation to its immutable prompt fact and mirrors producer sanitization", () => {
  const [manifest, receipt, result] = rawArtifacts.slice(0, 3).map(JSON.parse);
  const promptInput = JSON.parse(manifest.prompt.slice(manifest.prompt.lastIndexOf("\n{") + 1));
  const reconciliation = canonicalJson({ ...JSON.parse(source), records: JSON.parse(source).records.map((record) => ({ ...record,
    sanitizedObservationEvidenceSha256: sha256(canonicalJson(promptInput)) })) });
  const facts = JSON.stringify({ ...JSON.parse(stage2Facts()), stage1SourceManifestSha256: sha256(reconciliation) });
  const sourceRecord = `${canonicalJson(sourceRecordForFacts(facts))}\n`;
  expect(promptEvidenceMatchesStage1Facts(manifest, facts, sourceRecord, reconciliation)).toBe(true);
  const input = JSON.parse(manifest.prompt.slice(manifest.prompt.lastIndexOf("\n{") + 1));
  const drifted = { ...input, evidence: [{ ...input.evidence[0], authorKind: "automation" }] };
  const prompt = `${manifest.prompt.slice(0, manifest.prompt.lastIndexOf("\n{"))}\n${canonicalJson(drifted)}`;
  const sanitizedInputHash = sha256(canonicalJson(drifted));
  expect(promptEvidenceMatchesStage1Facts(manifestForPrompt(manifest, prompt, sanitizedInputHash), facts, sourceRecord, reconciliation)).toBe(false);
  for (const mutation of [{ environment: "other" }, { excerpt: "Different sanitized excerpt." }]) {
    const changed = { ...input, evidence: [{ ...input.evidence[0], ...mutation }] };
    const changedPrompt = `${manifest.prompt.slice(0, manifest.prompt.lastIndexOf("\n{"))}\n${canonicalJson(changed)}`;
    const changedHash = sha256(canonicalJson(changed));
    expect(promptEvidenceMatchesStage1Facts(manifestForPrompt(manifest, changedPrompt, changedHash), facts, sourceRecord, reconciliation)).toBe(false);
  }
  const changed = { ...input, evidence: [{ ...input.evidence[0], environment: "other" }] };
  const changedPrompt = `${manifest.prompt.slice(0, manifest.prompt.lastIndexOf("\n{"))}\n${canonicalJson(changed)}`;
  const changedHash = sha256(canonicalJson(changed));
  const pairedMutableForgery = JSON.stringify({ ...JSON.parse(facts), stage1SourceManifestSha256: "", sanitizedObservationEvidenceSha256: changedHash });
  const pairedReconciliation = canonicalJson({ ...JSON.parse(reconciliation),
    records: JSON.parse(reconciliation).records.map((record) => ({ ...record, sanitizedObservationEvidenceSha256: changedHash })) });
  const pairedFacts = JSON.stringify({ ...JSON.parse(pairedMutableForgery), stage1SourceManifestSha256: sha256(pairedReconciliation) });
  expect(promptEvidenceMatchesStage1Facts(manifestForPrompt(manifest, changedPrompt, changedHash), pairedFacts, sourceRecord,
    pairedReconciliation)).toBe(false);
  expect(validResult(result, manifest)).toBe(true);
  const alternate = { ...input, issueKey: "BCED-10700" };
  const alternateHash = sha256(canonicalJson(alternate));
  const alternatePrompt = `${manifest.prompt.slice(0, manifest.prompt.lastIndexOf("\n{"))}\n${canonicalJson(alternate)}`;
  expect(validManifest(manifestForPrompt(manifest, alternatePrompt, alternateHash, alternate.issueKey), realVerification)).toBe(true);
  expect(validManifest({ ...manifest, issueKey: "BCZZ-10700" }, realVerification)).toBe(false);
  const invalidObservations = [{ authorKind: "automation" }, { sourceKind: "jira_description" }, { createdAt: null }, { environment: "other" },
    { excerpt: "raw Jira payload" }, { excerpt: "https://example.invalid/path?token=secret" }, { excerpt: "Set-Cookie session=secret" }];
  for (const mutation of invalidObservations) expect(validResult({ ...result, observations: [{ ...result.observations[0], ...mutation }] },
    manifest)).toBe(false);
  const mixed = structuredClone(receipt);
  mixed.tokens.cachedInputTokens = { value: 20, reason: null, source: "adapter_measurement" };
  mixed.tokens.outputTokens = { value: null, reason: "provider_did_not_report", source: "unavailable" };
  expect(validReceipt(mixed, manifest, result, realVerification)).toBe(true);
});
it("fixes Stage 4–7 successor contracts including Stage 7 rollout and null terminal", () => {
  expect([STAGE_4_CONTRACT, STAGE_5_CONTRACT, STAGE_6_CONTRACT].map(({ nextStage }) => nextStage)).toEqual([5, 6, 7]);
  expect(STAGE_7_CONTRACT.nextStage).toBeNull();
  const stage7Paths = "canary/evidence-manifest canary/approval verification/result jenkins/run-manifest jenkins/run-receipt policy/approval"
    .split(" ").map((path) => `rollout/real/${path}.json`);
  expect(STAGE_7_CONTRACT.evidence.E1.paths).toEqual(expect.arrayContaining(stage7Paths));
  expect(STAGE_7_CONTRACT.evidence.E1.paths).toHaveLength(21);
});
it("binds Stage 7 canary artifacts and rejects duplicate receipt identities", () => {
  const { base, group, raw } = rolloutGroup();
  const valid = () => validEvidenceProfile("stage7-rollout", group[1], base.candidateCommit, base.candidateTree, 1, group);
  expect(valid()).toBe(true);
  group[7] = raw({ ...JSON.parse(group[7]), deliveryArtifactSha256s: [] });
  expect(valid()).toBe(false);
  invalidRollout(rolloutGroup(true));
  const selfAuthored = rolloutGroup();
  const scope = JSON.parse(selfAuthored.group[1]);
  scope.scheduledRuns[0] = { ...scope.scheduledRuns[0], manifest: { runId: "forged", trigger: "jenkins" } };
  selfAuthored.group[1] = selfAuthored.raw(scope);
  invalidRollout(selfAuthored);
  const policyMutation = rolloutGroup();
  const manifest = JSON.parse(policyMutation.group[18]);
  policyMutation.group[18] = policyMutation.raw({ ...manifest, approvedPolicy: JSON.parse(policyMutation.group[20]) });
  invalidRollout(policyMutation);
  const receiptOnly = rolloutGroup();
  const receiptManifest = JSON.parse(receiptOnly.group[18]);
  const receipt = JSON.parse(receiptOnly.group[19]);
  receiptManifest.runs = receiptManifest.runs.filter(({ runId }) => runId !== "canary-delivery");
  receiptOnly.group[18] = receiptOnly.raw(receiptManifest);
  receipt.runManifestSha256 = sha256(receiptOnly.group[18]);
  receiptOnly.group[19] = receiptOnly.raw(receipt);
  invalidRollout(receiptOnly);
  const fakeJenkins = rolloutGroup();
  const fakeManifest = JSON.parse(fakeJenkins.group[18]);
  fakeManifest.runs[1].jenkinsAuthority = "fixture-string";
  fakeJenkins.group[18] = fakeJenkins.raw(fakeManifest);
  invalidRollout(fakeJenkins);
  const outOfWindow = rolloutGroup();
  const outOfWindowManifest = JSON.parse(outOfWindow.group[18]);
  outOfWindowManifest.runs[0].scheduledAt = "2026-08-09T23:00:00Z";
  outOfWindow.group[18] = outOfWindow.raw(outOfWindowManifest);
  rebindShadow(outOfWindow);
  const cutover = JSON.parse(outOfWindow.group[16]);
  outOfWindow.group[16] = outOfWindow.raw({ ...cutover, shadowApprovalSha256: sha256(outOfWindow.group[4]) });
  const verification = JSON.parse(outOfWindow.group[17]);
  outOfWindow.group[17] = outOfWindow.raw({ ...verification, shadowApprovalSha256: sha256(outOfWindow.group[4]),
    cutoverApprovalSha256: sha256(outOfWindow.group[16]) });
  invalidRollout(outOfWindow);
});
it("rejects drifted delivery, inclusion, completeness, and quarantine proof", () => {
  const payloadDrift = rolloutGroup();
  const payloadReceipt = JSON.parse(payloadDrift.group[19]);
  const payloadRun = payloadReceipt.runs[2];
  payloadRun.deliveries[0].payloadSha256 = sha256("drifted rendered payload");
  const deliverySha256 = sha256(canonicalJson(payloadRun.deliveries[0]));
  payloadRun.inclusions[0].deliverySha256 = deliverySha256;
  payloadDrift.group[9] = payloadDrift.raw({ ...JSON.parse(payloadDrift.group[9]), deliverySha256,
    inclusionSha256: sha256(canonicalJson(payloadRun.inclusions[0])) });
  payloadDrift.group[19] = payloadDrift.raw(payloadReceipt);
  rebindCanary(payloadDrift);
  invalidRollout(payloadDrift);
  const brokenLink = rolloutGroup();
  const protectedReceipt = JSON.parse(brokenLink.group[19]);
  const deliveryRun = protectedReceipt.runs[2];
  deliveryRun.inclusions[0].deliverySha256 = "f".repeat(64);
  brokenLink.group[9] = brokenLink.raw({ ...JSON.parse(brokenLink.group[9]), inclusionSha256: sha256(canonicalJson(deliveryRun.inclusions[0])) });
  brokenLink.group[19] = brokenLink.raw(protectedReceipt);
  rebindCanary(brokenLink);
  invalidRollout(brokenLink);
  const incompleteRun = rolloutGroup();
  const incompleteReceipt = JSON.parse(incompleteRun.group[19]);
  incompleteReceipt.runs[2].completeness.complete = false;
  incompleteRun.group[19] = incompleteRun.raw(incompleteReceipt);
  invalidRollout(incompleteRun);
  const quarantinedRun = rolloutGroup();
  const quarantinedReceipt = JSON.parse(quarantinedRun.group[19]);
  quarantinedReceipt.runs[2].quarantine.findingCount = 1;
  quarantinedRun.group[19] = quarantinedRun.raw(quarantinedReceipt);
  invalidRollout(quarantinedRun);
  const missingRun = rolloutGroup();
  const missingReceipt = JSON.parse(missingRun.group[19]);
  missingReceipt.runs = [];
  missingRun.group[19] = missingRun.raw(missingReceipt);
  invalidRollout(missingRun);
  const missingDelivery = rolloutGroup();
  const missingDeliveryReceipt = JSON.parse(missingDelivery.group[19]);
  missingDeliveryReceipt.runs[2].deliveries = [];
  missingDelivery.group[19] = missingDelivery.raw(missingDeliveryReceipt);
  invalidRollout(missingDelivery);
});
it("uses the attested system Git when PATH supplies a hostile shim", async () => {
  const shim = await mkdtemp(join(tmpdir(), "stage-trust-hostile-git-"));
  const executable = join(shim, "git");
  const history = await makeHistory();
  const module = fileURLToPath(new URL("../../lib/stageTrust/fs.mjs", import.meta.url));
  try {
    await writeFile(executable, "#!/bin/sh\necho hostile-path-git >&2\nexit 99\n", "utf8");
    await chmod(executable, 0o755);
    const moduleUrl = JSON.stringify(`file://${module}`);
    const script = `import { createStageTrustFs } from ${moduleUrl}; console.log(await createStageTrustFs(process.cwd()).currentHead())`;
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval", script], { cwd: history.root, env: { ...process.env, PATH: shim },
      encoding: "utf8", timeout: NODE_TIMEOUT_MS });
    expect(result).toMatchObject({ status: 0, stdout: `${history.successor}\n`, stderr: "" });
  } finally {
    await rm(shim, { recursive: true, force: true });
  }
});
it("parses literal Stage 7 rollout options and rejects an omitted canary delivery artifact", async () => {
  const values = rolloutOptions("/tmp/rollout");
  const args = ["write-gate", "--stage", "7", "--automated", "A1,A2,A3,A4,A5", "--eyeball", "E1", ...Object.entries(values).flat()];
  await expect(runStageTrust([...args, "--approved-by", "xuyin"])).rejects.toThrow(/GATE_WRITE_INVALID|PATH_OUTSIDE_ALLOWED_ROOT/);
  const withoutCanaryApproval = args.filter((value) => value !== "--canary-approval" && value !== values["--canary-approval"]);
  await expect(runStageTrust(withoutCanaryApproval)).rejects.toThrow("GATE_WRITE_INVALID");
});
