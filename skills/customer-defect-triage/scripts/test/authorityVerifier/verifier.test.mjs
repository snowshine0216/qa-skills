import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { approvalDocument, prepareDocument, resumeDocuments, verificationDocument } from "../../lib/realEvidence/v2/staged.mjs";
import { authority, dispatch, durable, manifest, rate, result, source } from "../realEvidence/v2/fixture.mjs";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";
const VERIFIER = process.env.AUTHORITY_VERIFIER_PATH ?? fileURLToPath(new URL("../../authorityVerifier/verifier.py", import.meta.url));
const keyDirectory = mkdtempSync(join(tmpdir(), "authority-verifier-")); const privateKey = join(keyDirectory, "outer-dispatch");
const allowedSigners = join(keyDirectory, "allowed-signers"); const identityAllowedSigners = join(keyDirectory, "identity-allowed-signers");
const principal = "customer-defect-triage-outer-dispatch";
const namespace = "customer-defect-triage-outer-dispatch-v1";
const streams = ["trace", "cost", "journal"];
const scanned = ["manifest.json", "dispatch-receipt.json", "validated-result.json", "resume-receipt.json", "trace-join.json", "cost-join.json", "journal-join.json"];
execFileSync("/usr/bin/ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", "", "-f", privateKey], {
  stdio: "ignore", timeout: SMALL_BINARY_TIMEOUT_MS,
});
const publicKey = readFileSync(`${privateKey}.pub`, "utf8").trim().split(" ").slice(0, 2).join(" ");
writeFileSync(allowedSigners, `${principal} namespaces="${namespace}" ${publicKey}\n`);
const identityKey = Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from("ssh-ed25519"), Buffer.from([0, 0, 0, 32]), Buffer.from([1, ...Array(31).fill(0)])]).toString("base64");
writeFileSync(identityAllowedSigners, `${principal} namespaces="${namespace}" ssh-ed25519 ${identityKey}\n`);
const attest = (item, prepared, resultHash, durableRecords) => {
  const payload = { candidateCommit: prepared.authority.candidateCommit, candidateTree: prepared.authority.candidateTree,
    attemptId: prepared.attemptId, requestSha256: prepared.requestHash, manifestHash: sha256(canonicalJson(prepared)), modelCallId: item.modelCallId,
    timestamps: item.timestamps, timing: item.timing, tokens: item.tokens, resultHash,
    streamRecordHashes: Object.fromEntries(Object.entries(durableRecords).map(([stream, join]) => [stream, join.receipt.recordHash])) };
  const message = join(keyDirectory, `payload-${payload.manifestHash}.json`);
  writeFileSync(message, canonicalJson(payload));
  execFileSync("/usr/bin/ssh-keygen", ["-Y", "sign", "-f", privateKey, "-n", namespace, message], {
    stdio: "ignore", timeout: SMALL_BINARY_TIMEOUT_MS,
  });
  return { schemaVersion: "customer-defect-triage/outer-dispatch-attestation/v1", algorithm: "sshsig-ed25519",
    keyId: "customer-defect-triage-outer-dispatch-v1", payload,
    signature: readFileSync(`${message}.sig`).toString("base64") };
};
const artifact = (value) => { const bytes = canonicalJson(value); return { bytes, sha256: sha256(bytes) }; };
const preparedManifest = (version) => {
  if (version === "v2") return manifest();
  const amendment = { ...authority.amendment, version: "stage-2-trust-amendment/v3",
    seal: { ...authority.amendment.seal, path: "gates/stage-2/trust-amendments/v3/seal.json" } };
  const preparedAuthority = { ...authority, amendment,
    a2PromptArtifact: { ...authority.a2PromptArtifact, path: "gates/stage-2/attempts/v3/automated/A2/sanitized-observation-evidence.json" } };
  return prepareDocument({ descriptor: { schemaVersion: "customer-defect-triage/stage-2-amendment-authority/v3", authority: preparedAuthority }, source, rate });
};
const request = (version = "v2") => {
  const prepared = preparedManifest(version), receipt = { ...dispatch(prepared), externalDispatchAuthority: null }, unsigned = result(prepared, receipt), durableRecords = durable(prepared, unsigned);
  receipt.externalDispatchAuthority = attest(receipt, prepared, unsigned.resultHash, durableRecords);
  const response = result(prepared, receipt);
  const files = { "manifest.json": prepared, "dispatch-receipt.json": receipt, "validated-result.json": response,
    ...resumeDocuments({ manifest: prepared, dispatch: receipt, result: response, durable: durableRecords, rate }) };
  files["verification.json"] = verificationDocument({ files, rate });
  files["approval.json"] = approvalDocument(files["verification.json"], "xuyin");
  return { schemaVersion: "customer-defect-triage/external-authority-request/v1", authorityKind: "real-e2",
    payload: { candidateCommit: prepared.authority.candidateCommit, candidateTree: prepared.authority.candidateTree,
      artifacts: Object.fromEntries(Object.entries(files).map(([name, value]) => [name, artifact(value)])), identifiers: { attemptId: prepared.attemptId } } };
};
const replaceVersion = (value, version) => {
  if (Array.isArray(value)) return value.map((item) => replaceVersion(item, version));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    key === "schemaVersion" && typeof item === "string" ? item.replace(/\/v[23]$/, `/${version}`) : replaceVersion(item, version)]));
};
const refreshTail = (value) => {
  const files = packageFiles(value);
  files["sanitization-result.json"].scannedFileHashes = Object.fromEntries(scanned.map((name) => [name, sha256(canonicalJson(files[name]))]));
  const verification = files["verification.json"], approval = files["approval.json"];
  verification.fileHashes = Object.fromEntries([...scanned, "sanitization-result.json"].map((name) => [name, sha256(canonicalJson(files[name]))]));
  approval.verificationSha256 = sha256(canonicalJson(verification));
  publishFiles(value, files);
};
const versionedRequest = (version = "v4", mutate = () => {}) => {
  const value = request(version === "v2" ? "v2" : "v3"), files = packageFiles(value);
  for (const name of Object.keys(files)) files[name] = replaceVersion(files[name], version);
  publishFiles(value, files);
  const updated = packageFiles(value), prepared = updated["manifest.json"], receipt = updated["dispatch-receipt.json"], response = updated["validated-result.json"];
  const manifestHash = sha256(canonicalJson(prepared)); receipt.manifestHash = manifestHash; response.manifestHash = manifestHash;
  response.resultHash = sha256(canonicalJson({ terminalDisposition: response.terminalDisposition, observations: response.observations, unresolvedQuestions: response.unresolvedQuestions }));
  mutate(updated);
  for (const stream of streams) { const joined = updated[`${stream}-join.json`]; joined.record.manifestHash = manifestHash; joined.record.resultHash = response.resultHash; joined.receipt.recordHash = sha256(canonicalJson(joined.record)); }
  receipt.externalDispatchAuthority = attest(receipt, prepared, response.resultHash, Object.fromEntries(streams.map((stream) => [stream, updated[`${stream}-join.json`]])));
  response.dispatchReceiptHash = sha256(canonicalJson(receipt));
  const recordHashes = Object.fromEntries(streams.map((stream) => [stream, updated[`${stream}-join.json`].receipt.recordHash]));
  const resume = updated["resume-receipt.json"], sanitization = updated["sanitization-result.json"];
  resume.manifestHash = manifestHash; resume.dispatchReceiptHash = sha256(canonicalJson(receipt)); resume.resultHash = sha256(canonicalJson(response)); resume.streamRecordHashes = recordHashes;
  sanitization.manifestHash = manifestHash; sanitization.scannedFileHashes = Object.fromEntries(scanned.map((name) => [name, sha256(canonicalJson(updated[name]))]));
  const verification = updated["verification.json"]; verification.manifestHash = manifestHash; verification.streamRecordHashes = recordHashes;
  const approval = updated["approval.json"]; approval.manifestHash = manifestHash;
  publishFiles(value, updated); refreshTail(value);
  return value;
};
const v4Request = () => versionedRequest();
const run = (value, signers = allowedSigners) => spawnSync(VERIFIER, [], { encoding: "utf8", input: `${canonicalJson(value)}\n`, timeout: SMALL_BINARY_TIMEOUT_MS,
  env: { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", TZ: "UTC", AUTHORITY_VERIFIER_ALLOWED_SIGNERS_PATH: signers } });
const packageFiles = (value) => Object.fromEntries(Object.entries(value.payload.artifacts).map(([name, item]) => [name, JSON.parse(item.bytes)]));
const publishFiles = (value, files) => { value.payload.artifacts = Object.fromEntries(Object.entries(files).map(([name, item]) => [name, artifact(item)])); };
const rebuildUnsigned = (value, change) => {
  const files = packageFiles(value), manifest = change(files, files["manifest.json"]);
  const dispatch = files["dispatch-receipt.json"], result = files["validated-result.json"];
  const manifestHash = sha256(canonicalJson(manifest));
  dispatch.manifestHash = manifestHash; dispatch.acceptedEvidenceIds = manifest.acceptedEvidenceIds;
  result.manifestHash = manifestHash; result.acceptedEvidenceIds = manifest.acceptedEvidenceIds;
  result.dispatchReceiptHash = sha256(canonicalJson(dispatch));
  result.resultHash = sha256(canonicalJson({ terminalDisposition: result.terminalDisposition, observations: result.observations, unresolvedQuestions: result.unresolvedQuestions }));
  for (const stream of ["trace", "cost", "journal"]) {
    const joined = files[`${stream}-join.json`], record = joined.record;
    record.manifestHash = manifestHash; record.acceptedEvidenceIds = manifest.acceptedEvidenceIds; record.resultHash = result.resultHash;
    if (stream === "trace") record.payload.outputSha256 = result.resultHash;
    joined.receipt.recordHash = sha256(canonicalJson(record));
  }
  const streams = Object.fromEntries(["trace", "cost", "journal"].map((stream) => [stream, files[`${stream}-join.json`].receipt.recordHash]));
  const resume = files["resume-receipt.json"];
  resume.manifestHash = manifestHash; resume.dispatchReceiptHash = sha256(canonicalJson(dispatch)); resume.resultHash = sha256(canonicalJson(result)); resume.streamRecordHashes = streams;
  const scanned = ["manifest.json", "dispatch-receipt.json", "validated-result.json", "resume-receipt.json", "trace-join.json", "cost-join.json", "journal-join.json"];
  const sanitization = files["sanitization-result.json"];
  sanitization.manifestHash = manifestHash; sanitization.scannedFileHashes = Object.fromEntries(scanned.map((name) => [name, sha256(canonicalJson(files[name]))]));
  const verification = files["verification.json"];
  verification.manifestHash = manifestHash; verification.fileHashes = Object.fromEntries([...scanned, "sanitization-result.json"].map((name) => [name, sha256(canonicalJson(files[name]))])); verification.streamRecordHashes = streams;
  const approval = files["approval.json"];
  approval.manifestHash = manifestHash; approval.verificationSha256 = sha256(canonicalJson(verification));
  publishFiles(value, files);
};
  it.each([["v2", () => request("v2")], ["v3", () => request("v3")], ["v4", v4Request]])("approves an exact coherent %s E2 package", (_version, packageRequest) => {
    expect(run(packageRequest()).status).toBe(0);
  });
  it("rejects a package with otherwise-bound mixed real-E2 schema versions", () => {
    const input = request("v3"), files = packageFiles(input);
    files["sanitization-result.json"].schemaVersion = "customer-defect-triage/real-e2-sanitization-result/v2";
    publishFiles(input, files); refreshTail(input);
    expect(run(input).status).not.toBe(0);
  });
  it.each(["v2", "v3", "v4"])("RED: rejects nested stream receipt schema/type/cardinality in a %s package", (version) => {
    for (const mutate of [(receipt) => { receipt.unexpected = true; }, (receipt) => { receipt.writeId = 7; }, (receipt) => { receipt.schemaVersion = "wrong"; }]) {
      const input = version === "v4" ? v4Request() : request(version), files = packageFiles(input); mutate(files["trace-join.json"].receipt);
      publishFiles(input, files); refreshTail(input); expect(run(input).status).not.toBe(0);
    }
  });
  it.each(["v2", "v3", "v4"])("rejects nested stream record schema/type/cardinality in a signed %s package", (version) => {
    for (const mutate of [(record) => { record.unexpected = true; }, (record) => { record.recordIdentity.writer = 7; }, (record) => { record.schemaVersion = "wrong"; }]) {
      const input = versionedRequest(version, (files) => mutate(files["trace-join.json"].record)); expect(run(input).status).not.toBe(0);
    }
  });
  it.each(["v2", "v3", "v4"])("rejects a signed %s stream payload type mismatch", (version) => {
    const input = versionedRequest(version, (files) => { files["trace-join.json"].record.payload.outputSha256 = 7; });
    expect(run(input).status).not.toBe(0);
  });
it("approves a complete hash-bound, signed v2 E2 package", () => {
  const input = request(), result = run(input); expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({ schemaVersion: "customer-defect-triage/external-authority-decision/v1", authorityKind: "real-e2", payloadSha256: sha256(canonicalJson(input)), decision: "approved" });
});
  it.each([
    ["missing a raw package artifact", (value) => { delete value.payload.artifacts["journal-join.json"]; }],
    ["fabricated verification hashes", (value) => { const verification = JSON.parse(value.payload.artifacts["verification.json"].bytes); verification.fileHashes["manifest.json"] = "0".repeat(64); value.payload.artifacts["verification.json"] = artifact(verification); }],
    ["a forged dispatch signature", (value) => { const receipt = JSON.parse(value.payload.artifacts["dispatch-receipt.json"].bytes); receipt.externalDispatchAuthority.signature = "0".repeat(128); value.payload.artifacts["dispatch-receipt.json"] = artifact(receipt); }],
    ["a dispatch payload detached from the candidate", (value) => { const receipt = JSON.parse(value.payload.artifacts["dispatch-receipt.json"].bytes); receipt.externalDispatchAuthority.payload.candidateCommit = "0".repeat(40); value.payload.artifacts["dispatch-receipt.json"] = artifact(receipt); }],
    ["a coherent result replacement after signed dispatch", (value) => rebuildUnsigned(value, (files, manifest) => {
      files["validated-result.json"].observations[0].outcome = "rejected"; return manifest;
    })],
    ["a fully recomputed manifest accepted-ID substitution retaining a genuine signature", (value) => rebuildUnsigned(value, (files, manifest) => {
      manifest.acceptedEvidenceIds = ["comment-2"];
      files["validated-result.json"].observations[0].evidenceId = "comment-2";
      return manifest;
    })],
    ["a recomputed but drifted stream record", (value) => {
      const joined = JSON.parse(value.payload.artifacts["trace-join.json"].bytes);
      joined.record.tokens.outputTokens.value = 9;
      joined.receipt.recordHash = sha256(canonicalJson(joined.record));
      value.payload.artifacts["trace-join.json"] = artifact(joined);
      const verification = JSON.parse(value.payload.artifacts["verification.json"].bytes);
      verification.streamRecordHashes.trace = joined.receipt.recordHash;
      verification.fileHashes["trace-join.json"] = sha256(canonicalJson(joined));
      value.payload.artifacts["verification.json"] = artifact(verification);
      const approval = JSON.parse(value.payload.artifacts["approval.json"].bytes);
      approval.verificationSha256 = sha256(canonicalJson(verification));
      value.payload.artifacts["approval.json"] = artifact(approval);
    }],
    ["a coherent three-stream replacement retaining a genuine signature", (value) => rebuildUnsigned(value, (files, manifest) => {
      for (const stream of ["trace", "cost", "journal"]) files[`${stream}-join.json`].record.recordIdentity.recordSha256 = sha256(stream);
      return manifest;
    })],
    ["a fabricated green sanitization result", (value) => {
      const scan = JSON.parse(value.payload.artifacts["sanitization-result.json"].bytes);
      scan.scannedFileHashes["validated-result.json"] = "0".repeat(64);
      value.payload.artifacts["sanitization-result.json"] = artifact(scan);
      const verification = JSON.parse(value.payload.artifacts["verification.json"].bytes);
      verification.fileHashes["sanitization-result.json"] = sha256(canonicalJson(scan));
      value.payload.artifacts["verification.json"] = artifact(verification);
      const approval = JSON.parse(value.payload.artifacts["approval.json"].bytes);
      approval.verificationSha256 = sha256(canonicalJson(verification));
      value.payload.artifacts["approval.json"] = artifact(approval);
    }],
  ])("rejects %s", (_name, mutate) => {
    const input = request(); mutate(input);
    const result = run(input);
    expect(result.status).not.toBe(0); expect(result.stdout).toBe("");
  });
  it("rejects an identity Ed25519 allowed signer before signature verification", () => {
    const execution = run(request(), identityAllowedSigners);
    expect(execution.status).not.toBe(0); expect(execution.stdout).toBe("");
  });
