import { expect, it } from "vitest";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { artifact, run } from "./fixture.mjs";

const commit = "a".repeat(40);
const tree = "b".repeat(40);
const bundle = "c".repeat(64);
const controller = "https://jenkins.example.invalid";
const job = "customer-defect-triage/rollout";
const reject = (value) => {
  const result = run(value);
  expect(result.error).toBeUndefined();
  expect(result.signal).toBeNull();
  expect(result.status).not.toBe(0);
  expect(result.stdout).toBe("");
};
const policy = {
  schemaVersion: "customer-defect-triage/real-rollout-policy/v1",
  approvedBy: "xuyin",
  sourcePolicyVersion: "v1",
  rosterPolicyVersion: "v1",
  operatorPolicyVersion: "v1",
  redactionProfileVersion: "redaction-v1",
  completenessRequired: true,
  quarantineRequired: true,
  approvedAt: "2026-08-09T00:00:00Z",
};
const identity = ({ runId, jenkinsControllerUrl, jenkinsJobFullName, jenkinsBuildNumber, jenkinsQueueId }) => ({
  runId, jenkinsControllerUrl, jenkinsJobFullName, jenkinsBuildNumber, jenkinsQueueId,
});
const manifestRun = (overrides = {}) => ({
  runId: "shadow-scheduled-run",
  trigger: "jenkins",
  sourceKind: "real_scheduled_rollout",
  scheduledAt: "2026-08-10T00:00:00Z",
  jenkinsAuthority: "jenkins-controller-api/v1",
  jenkinsControllerUrl: controller,
  jenkinsJobFullName: job,
  jenkinsBuildNumber: 101,
  jenkinsQueueId: "shadow-scheduled-run-queue",
  jenkinsBuildUrl: `${controller}/job/${job}/101`,
  candidateCommit: commit,
  candidateTree: tree,
  versionBundleSha256: bundle,
  ...overrides,
});
const receiptRun = (item, overrides = {}) => ({
  runId: item.runId,
  sourceKind: "real_scheduled_rollout",
  status: "completed",
  startedAt: "2026-08-10T00:00:00Z",
  endedAt: "2026-08-10T01:00:00Z",
  manifestSha256: sha256(canonicalJson(item)),
  jenkinsAuthority: item.jenkinsAuthority,
  jenkinsControllerUrl: item.jenkinsControllerUrl,
  jenkinsJobFullName: item.jenkinsJobFullName,
  jenkinsBuildNumber: item.jenkinsBuildNumber,
  jenkinsBuildUrl: item.jenkinsBuildUrl,
  completeness: { complete: true },
  redaction: { profileVersion: "redaction-v1", passed: true },
  quarantine: { required: false, findingCount: 0 },
  ...overrides,
});
const jenkinsRequest = ({ payload = {}, policy: policyOverrides = {}, manifest = {}, receipt = {}, run: runOverrides = {}, receiptRun: receiptOverrides = {} } = {}) => {
  const approvedPolicy = { ...policy, ...policyOverrides };
  const item = manifestRun(runOverrides);
  const document = {
    schemaVersion: "customer-defect-triage/jenkins-rollout-manifest/v1",
    candidateCommit: commit,
    candidateTree: tree,
    versionBundleSha256: bundle,
    approvedPolicySha256: sha256(canonicalJson(approvedPolicy)),
    runs: [item],
    ...manifest,
  };
  const receiptDocument = {
    schemaVersion: "customer-defect-triage/jenkins-rollout-receipt/v1",
    candidateCommit: commit,
    candidateTree: tree,
    versionBundleSha256: bundle,
    runManifestSha256: sha256(canonicalJson(document)),
    runs: [receiptRun(item, receiptOverrides)],
    ...receipt,
  };
  return {
    schemaVersion: "customer-defect-triage/external-authority-request/v1",
    authorityKind: "jenkins",
    payload: {
      candidateCommit: commit,
      candidateTree: tree,
      artifacts: { manifest: artifact(document), receipt: artifact(receiptDocument), policy: artifact(approvedPolicy) },
      ...payload,
    },
  };
};

it("approves a hash-bound jenkins request", () => {
  const input = jenkinsRequest(), result = run(input);
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    schemaVersion: "customer-defect-triage/external-authority-decision/v1",
    authorityKind: "jenkins",
    payloadSha256: sha256(canonicalJson(input)),
    decision: "approved",
  });
});
it("approves a write-gate payload that includes run identifiers", () => {
  const input = jenkinsRequest();
  input.payload.identifiers = { runs: JSON.parse(input.payload.artifacts.manifest.bytes).runs.map(identity) };
  const result = run(input);
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    schemaVersion: "customer-defect-triage/external-authority-decision/v1",
    authorityKind: "jenkins",
    payloadSha256: sha256(canonicalJson(input)),
    decision: "approved",
  });
});
it("approves extra deliveries and inclusions on a receipt run", () => {
  expect(run(jenkinsRequest({ receiptRun: { deliveries: [], inclusions: [] } })).status).toBe(0);
});
it.each([
  ["an extra request key", (value) => { value.unexpected = true; }],
  ["a manifest artifact hash mismatch", (value) => { value.payload.artifacts.manifest.sha256 = "0".repeat(64); }],
  ["a receipt artifact hash mismatch", (value) => { value.payload.artifacts.receipt.sha256 = "0".repeat(64); }],
  ["a policy artifact hash mismatch", (value) => { value.payload.artifacts.policy.sha256 = "0".repeat(64); }],
  ["a wrong policy schema", (value) => Object.assign(value, jenkinsRequest({ policy: { schemaVersion: "wrong" } }))],
  ["a drifted candidate commit", (value) => { value.payload.candidateCommit = "d".repeat(40); }],
  ["a drifted candidate tree", (value) => { value.payload.candidateTree = "d".repeat(40); }],
  ["a wrong artifact set", (value) => { delete value.payload.artifacts.policy; }],
  ["a boolean build number", (value) => Object.assign(value, jenkinsRequest({ run: { jenkinsBuildNumber: true } }))],
  ["a boolean findingCount zero", (value) => Object.assign(value, jenkinsRequest({ receiptRun: { quarantine: { required: false, findingCount: false } } }))],
  ["an http controller URL", (value) => Object.assign(value, jenkinsRequest({ run: { jenkinsControllerUrl: "http://jenkins.example.invalid", jenkinsBuildUrl: "http://jenkins.example.invalid/job/rollout/101" } }))],
  ["empty runs", (value) => Object.assign(value, jenkinsRequest({ manifest: { runs: [] }, receipt: { runs: [] } }))],
  ["mismatched identifiers.runs", (value) => { value.payload.identifiers = { runs: [{ ...identity(manifestRun()), runId: "other" }] }; }],
])("rejects %s", (_name, mutate) => {
  const input = jenkinsRequest();
  mutate(input);
  reject(input);
});
