import { expect, it } from "vitest";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { STAGE6_CAPTURES } from "../../lib/stageTrust/registry.mjs";
import { artifact, run } from "./fixture.mjs";

const commit = "a".repeat(40);
const tree = "b".repeat(40);
const captures = Object.fromEntries(STAGE6_CAPTURES.map((name) => [name, sha256(name)]));
const reject = (value) => {
  const result = run(value);
  expect(result.error).toBeUndefined();
  expect(result.signal).toBeNull();
  expect(result.status).not.toBe(0);
  expect(result.stdout).toBe("");
};
const accessibility = (overrides = {}) => ({
  scanCount: 11, seriousFindingCount: 0, criticalFindingCount: 0, ...overrides,
});
const browserRequest = ({ payload = {}, manifest = {} } = {}) => {
  const playwright = artifact({ stats: { expected: 11 } });
  const document = {
    schemaVersion: "customer-defect-triage/playwright-capture-accessibility-manifest/v1",
    candidateCommit: commit,
    candidateTree: tree,
    playwrightReportSha256: playwright.sha256,
    outputDir: "output/playwright/customer-defect-triage",
    testFile: "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs",
    captures,
    accessibilitySha256: "c".repeat(64),
    accessibilityScanSha256s: Object.fromEntries(STAGE6_CAPTURES.map((name) => [name.replace(".png", ""), "d".repeat(64)])),
    accessibility: accessibility(),
    ...manifest,
  };
  return {
    schemaVersion: "customer-defect-triage/external-authority-request/v1",
    authorityKind: "stage6-browser",
    payload: {
      candidateCommit: commit,
      candidateTree: tree,
      artifacts: { playwright, accessibilityManifest: artifact(document) },
      captureHashes: captures,
      ...payload,
    },
  };
};

it("approves a hash-bound stage6-browser request", () => {
  const input = browserRequest(), result = run(input);
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    schemaVersion: "customer-defect-triage/external-authority-decision/v1",
    authorityKind: "stage6-browser",
    payloadSha256: sha256(canonicalJson(input)),
    decision: "approved",
  });
});
it("approves a write-gate payload that includes capture-id identifiers", () => {
  expect(run(browserRequest({ payload: { identifiers: { captureIds: Object.keys(captures).sort() } } })).status).toBe(0);
});
it.each([
  ["an extra request key", (value) => { value.unexpected = true; }],
  ["a playwright artifact hash mismatch", (value) => { value.payload.artifacts.playwright.sha256 = "0".repeat(64); }],
  ["an accessibility-manifest hash mismatch", (value) => { value.payload.artifacts.accessibilityManifest.sha256 = "0".repeat(64); }],
  ["a wrong manifest schema", (value) => Object.assign(value, browserRequest({ manifest: { schemaVersion: "wrong" } }))],
  ["a drifted candidate commit", (value) => { value.payload.candidateCommit = "c".repeat(40); }],
  ["a drifted candidate tree", (value) => { value.payload.candidateTree = "c".repeat(40); }],
  ["a playwright report hash mismatch", (value) => Object.assign(value, browserRequest({ manifest: { playwrightReportSha256: "0".repeat(64) } }))],
  ["capture hashes that diverge from the manifest", (value) => { value.payload.captureHashes = { ...captures, "triage-desktop.png": "0".repeat(64) }; }],
  ["a serious accessibility finding", (value) => Object.assign(value, browserRequest({ manifest: { accessibility: accessibility({ seriousFindingCount: 1 }) } }))],
  ["a critical accessibility finding", (value) => Object.assign(value, browserRequest({ manifest: { accessibility: accessibility({ criticalFindingCount: 1 }) } }))],
  ["a scanCount other than 11", (value) => Object.assign(value, browserRequest({ manifest: { accessibility: accessibility({ scanCount: 10 }) } }))],
  ["boolean zeros for accessibility counts", (value) => Object.assign(value, browserRequest({ manifest: { accessibility: accessibility({ seriousFindingCount: false, criticalFindingCount: false }) } }))],
])("rejects %s", (_name, mutate) => {
  const input = browserRequest();
  mutate(input);
  reject(input);
});
