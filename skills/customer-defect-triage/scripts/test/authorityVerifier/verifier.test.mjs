import { expect, it } from "vitest";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { validFinalV2Package } from "../../lib/realEvidence/v2/staged.mjs";
import { rate } from "../realEvidence/v2/fixture.mjs";
import { allowedSigners, artifact, identityAllowedSigners, packageFiles, publishFiles, rebuildUnsigned, refreshPackage, request, run, v5Request, v6Request, v7Request, versionedRequest } from "./fixture.mjs";

const exactVersions = ["v2", "v3", "v4", "v5", "v6", "v7"];
const fresh = (version) => version === "v5" ? v5Request() : version === "v6" ? v6Request() : version === "v7" ? v7Request() : request(version);
const rejectExecution = (result) => { expect(result.error).toBeUndefined(); expect(result.signal).toBeNull(); expect(result.status).not.toBe(0); expect(result.stdout).toBe(""); };
const reject = (value) => rejectExecution(run(value));
const updateArtifact = (value, name, mutate) => { const document = JSON.parse(value.payload.artifacts[name].bytes); mutate(document); value.payload.artifacts[name] = artifact(document); };
const mutateActual = (files, mutate) => { for (const name of ["dispatch-receipt.json", "validated-result.json", "trace-join.json", "cost-join.json", "journal-join.json"]) mutate(name.endsWith("join.json") ? files[name].record : files[name]); };

it.each([["v2", () => request("v2")], ["v3", () => request("v3")], ["v4", () => request("v4")], ["v5", v5Request], ["v6", v6Request], ["v7", v7Request]])("approves an exact coherent %s E2 package", (_version, packageRequest) => {
  expect(run(packageRequest()).status).toBe(0);
});
it("builds a coherent v5 authority, paths, and declaration package", () => {
  expect(validFinalV2Package({ files: packageFiles(v5Request()), rate })).toBe(true);
});
it("accepts the coherent legacy-v1-authority v2 package recognized by JS", () => {
  const input = request("v2", true); expect(validFinalV2Package({ files: packageFiles(input), rate })).toBe(true); expect(run(input).status).toBe(0);
});
it("rejects a freshly signed v5 package whose authority amendment remains v4", () => {
  const input = versionedRequest("v5", (files) => { files["manifest.json"].authority.amendment.version = "stage-2-trust-amendment/v4"; files["manifest.json"].authority.amendment.seal.path = "gates/stage-2/trust-amendments/v4/seal.json"; files["manifest.json"].authority.a2PromptArtifact.path = "gates/stage-2/attempts/v4/automated/A2/sanitized-observation-evidence.json"; });
  const files = packageFiles(input), manifestHash = sha256(canonicalJson(files["manifest.json"]));
  expect(files["dispatch-receipt.json"].manifestHash).toBe(manifestHash);
  expect(files["validated-result.json"].manifestHash).toBe(manifestHash);
  expect(files["dispatch-receipt.json"].externalDispatchAuthority.payload.manifestHash).toBe(manifestHash);
  reject(input);
});
it("rejects a package with otherwise-bound mixed real-E2 schema versions", () => {
  const input = request("v3"), files = packageFiles(input); files["sanitization-result.json"].schemaVersion = "customer-defect-triage/real-e2-sanitization-result/v2";
  publishFiles(input, files); reject(input);
});
it("rejects a freshly signed v6 package with a v5 declared output", () => {
  reject(versionedRequest("v6", (files) => { files["manifest.json"].declaredOutputs.approval = "gates/stage-2/attempts/v5/real/E2/approval.json"; }));
});
it("rejects a freshly signed v6 package whose authority remains v5", () => {
  reject(versionedRequest("v6", (files) => {
    files["manifest.json"].authority.amendment.version = "stage-2-trust-amendment/v5";
    files["manifest.json"].authority.amendment.seal.path = "gates/stage-2/trust-amendments/v5/seal.json";
    files["manifest.json"].authority.a2PromptArtifact.path = "gates/stage-2/attempts/v5/automated/A2/sanitized-observation-evidence.json";
  }));
});
it("rejects a freshly signed package with mixed v5 and v6 real-E2 schemas", () => {
  reject(versionedRequest("v6", (files) => { files["sanitization-result.json"].schemaVersion = "customer-defect-triage/real-e2-sanitization-result/v5"; }));
});
it("rejects a freshly signed v7 package with a v6 declared output", () => {
  reject(versionedRequest("v7", (files) => { files["manifest.json"].declaredOutputs.approval = "gates/stage-2/attempts/v6/real/E2/approval.json"; }));
});
it("rejects a freshly signed v7 package whose authority remains v6", () => {
  reject(versionedRequest("v7", (files) => {
    files["manifest.json"].authority.amendment.version = "stage-2-trust-amendment/v6";
    files["manifest.json"].authority.amendment.seal.path = "gates/stage-2/trust-amendments/v6/seal.json";
    files["manifest.json"].authority.a2PromptArtifact.path = "gates/stage-2/attempts/v6/automated/A2/sanitized-observation-evidence.json";
  }));
});
it("rejects a freshly signed package with mixed v6 and v7 real-E2 schemas", () => {
  reject(versionedRequest("v7", (files) => { files["sanitization-result.json"].schemaVersion = "customer-defect-triage/real-e2-sanitization-result/v6"; }));
});
it.each(exactVersions)("rejects nested stream receipt schema/type/cardinality in a fresh %s package", (version) => {
  for (const mutate of [(receipt) => { receipt.unexpected = true; }, (receipt) => { receipt.writeId = 7; }, (receipt) => { receipt.schemaVersion = "wrong"; }]) {
    const input = fresh(version), files = packageFiles(input); mutate(files["trace-join.json"].receipt); publishFiles(input, files); reject(input);
  }
});
it.each(exactVersions)("rejects nested stream record schema/type/cardinality in a fresh signed %s package", (version) => {
  for (const mutate of [(record) => { record.unexpected = true; }, (record) => { record.recordIdentity.writer = 7; }, (record) => { record.schemaVersion = "wrong"; }]) reject(versionedRequest(version, (files) => mutate(files["trace-join.json"].record)));
});
it.each(exactVersions)("binds every signed %s stream request field and identity", (version) => {
  for (const [key, value] of [["runId", "other"], ["issueFingerprint", "0".repeat(64)], ["issueKey", "OTHER"], ["lifecycleGeneration", 2], ["attemptId", "other"], ["retryOfAttemptId", "other"], ["provider", "other"], ["model", "other"], ["reasoning", "other"], ["limits", {}], ["promptHash", "0".repeat(64)], ["requestHash", "0".repeat(64)], ["acceptedEvidenceIds", ["other"]], ["sourceKind", "other"], ["recordIdentity", { path: "other", writer: "other", recordSha256: "0".repeat(64) }]]) reject(versionedRequest(version, (files) => { files["trace-join.json"].record[key] = value; }));
});
it.each(exactVersions)("RED: rejects fresh signed %s boolean substitutions", (version) => {
  for (const mutate of [(files) => { files["trace-join.json"].record.lifecycleGeneration = true; }, (files) => { files["cost-join.json"].record.payload.tokenMeasurements.inputTokens.value = false; }, (files) => { files["trace-join.json"].record.timing.queuedMs = false; }]) {
    reject(versionedRequest(version, mutate));
  }
});
it.each(exactVersions)("rejects signed %s result and record actual booleans against dispatch", (version) => {
  reject(versionedRequest(version, (files) => { files["validated-result.json"].timing.queuedMs = false; for (const stream of ["trace", "cost", "journal"]) files[`${stream}-join.json`].record.timing.queuedMs = false; }));
});
it.each(exactVersions)("rejects signed %s trace payload hash/type mismatches", (version) => {
  for (const mutate of [(payload) => { payload.outputSha256 = 7; }, (payload) => { payload.outputSha256 = "0".repeat(64); }, (payload) => { payload.unexpected = true; }]) reject(versionedRequest(version, (files) => mutate(files["trace-join.json"].record.payload)));
});
it.each(exactVersions)("rejects signed %s cost and journal payload mismatches", (version) => {
  for (const [stream, mutate] of [["cost", (record) => { record.payload.tokenMeasurements.inputTokens.value = 1; }], ["cost", (record) => { record.payload.rateAuthoritySha256 = "0".repeat(64); }], ["cost", (record) => { record.cost.reason = "other"; }], ["journal", (record) => { record.payload.consolidationSha256 = 7; }]]) reject(versionedRequest(version, (files) => mutate(files[`${stream}-join.json`].record)));
});
it.each(exactVersions)("rejects non-parseable timestamps and unsafe integers in signed %s actuals", (version) => {
  for (const mutate of [(actual) => { actual.timestamps.startedAt = "not-a-date"; }, (actual) => { actual.timing.totalElapsedMs = 9007199254740992; }, (actual) => { actual.tokens.inputTokens.value = 9007199254740992; }]) reject(versionedRequest(version, (files) => mutateActual(files, mutate)));
});
it.each(exactVersions)("rejects a rehashed %s resume receipt schema/link/cardinality mismatch", (version) => {
  for (const mutate of [(resume) => { resume.unexpected = true; }, (resume) => { resume.resultHash = "0".repeat(64); }, (resume) => { resume.streamRecordHashes = {}; }]) {
    const input = versionedRequest(version), files = packageFiles(input); mutate(files["resume-receipt.json"]); publishFiles(input, files); refreshPackage(input); reject(input);
  }
});
it.each(exactVersions)("RED: exposes residual-finding false as a %s zero", (version) => {
  const input = versionedRequest(version), files = packageFiles(input); files["sanitization-result.json"].residualFindingCount = false;
  publishFiles(input, files); refreshPackage(input); expect(validFinalV2Package({ files: packageFiles(input), rate })).toBe(false); reject(input);
});
it("approves a complete hash-bound, signed v2 E2 package", () => {
  const input = request(), result = run(input); expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({ schemaVersion: "customer-defect-triage/external-authority-decision/v1", authorityKind: "real-e2", payloadSha256: sha256(canonicalJson(input)), decision: "approved" });
});
it.each([
  ["missing a raw package artifact", (value) => { delete value.payload.artifacts["journal-join.json"]; }],
  ["fabricated verification hashes", (value) => updateArtifact(value, "verification.json", (document) => { document.fileHashes["manifest.json"] = "0".repeat(64); })],
  ["a forged dispatch signature", (value) => updateArtifact(value, "dispatch-receipt.json", (document) => { document.externalDispatchAuthority.signature = "0".repeat(128); })],
  ["a dispatch payload detached from the candidate", (value) => updateArtifact(value, "dispatch-receipt.json", (document) => { document.externalDispatchAuthority.payload.candidateCommit = "0".repeat(40); })],
  ["a coherent result replacement after signed dispatch", (value) => rebuildUnsigned(value, (files, manifest) => { files["validated-result.json"].observations[0].outcome = "rejected"; return manifest; })],
  ["a fully recomputed manifest accepted-ID substitution retaining a genuine signature", (value) => rebuildUnsigned(value, (files, manifest) => { manifest.acceptedEvidenceIds = ["comment-2"]; files["validated-result.json"].observations[0].evidenceId = "comment-2"; return manifest; })],
  ["a recomputed but drifted stream record", (value) => updateArtifact(value, "trace-join.json", (document) => { document.record.tokens.outputTokens.value = 9; document.receipt.recordHash = sha256(canonicalJson(document.record)); })],
  ["a coherent three-stream replacement retaining a genuine signature", (value) => rebuildUnsigned(value, (files, manifest) => { for (const stream of ["trace", "cost", "journal"]) files[`${stream}-join.json`].record.recordIdentity.recordSha256 = sha256(stream); return manifest; })],
  ["a fabricated green sanitization result", (value) => updateArtifact(value, "sanitization-result.json", (document) => { document.scannedFileHashes["validated-result.json"] = "0".repeat(64); })],
])("rejects %s", (_name, mutate) => { const input = request(); mutate(input); reject(input); });
it("rejects an identity Ed25519 allowed signer before signature verification", () => rejectExecution(run(request(), identityAllowedSigners)));
it("uses the configured signer path only for verifier execution", () => expect(run(request(), allowedSigners).status).toBe(0));
