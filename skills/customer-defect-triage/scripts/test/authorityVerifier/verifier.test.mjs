import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { approvalDocument, resumeDocuments, verificationDocument } from "../../lib/realEvidence/v2/staged.mjs";
import { dispatch, durable, manifest, rate, result } from "../realEvidence/v2/fixture.mjs";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";

const VERIFIER = process.env.AUTHORITY_VERIFIER_PATH ?? fileURLToPath(new URL("../../authorityVerifier/verifier.py", import.meta.url));
const keyDirectory = mkdtempSync(join(tmpdir(), "authority-verifier-"));
const privateKey = join(keyDirectory, "outer-dispatch");
const allowedSigners = join(keyDirectory, "allowed-signers");
const identityAllowedSigners = join(keyDirectory, "identity-allowed-signers");
const principal = "customer-defect-triage-outer-dispatch";
const namespace = "customer-defect-triage-outer-dispatch-v1";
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
  const message = join(keyDirectory, `payload-${resultHash}.json`);
  writeFileSync(message, canonicalJson(payload));
  execFileSync("/usr/bin/ssh-keygen", ["-Y", "sign", "-f", privateKey, "-n", namespace, message], {
    stdio: "ignore", timeout: SMALL_BINARY_TIMEOUT_MS,
  });
  return { schemaVersion: "customer-defect-triage/outer-dispatch-attestation/v1", algorithm: "sshsig-ed25519",
    keyId: "customer-defect-triage-outer-dispatch-v1", payload,
    signature: readFileSync(`${message}.sig`).toString("base64") };
};
const artifact = (value) => {
  const bytes = canonicalJson(value);
  return { bytes, sha256: sha256(bytes) };
};
const request = () => {
  const prepared = manifest();
  const receipt = { ...dispatch(prepared), externalDispatchAuthority: null };
  const unsigned = result(prepared, receipt);
  const durableRecords = durable(prepared, unsigned);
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

describe("root-owned authority verifier source", () => {
  it("approves a complete hash-bound, signed v2 E2 package", () => {
    const input = request(), result = run(input);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ schemaVersion: "customer-defect-triage/external-authority-decision/v1",
      authorityKind: "real-e2", payloadSha256: sha256(canonicalJson(input)), decision: "approved" });
  });

  it.each([
    ["missing a raw package artifact", (value) => { delete value.payload.artifacts["journal-join.json"]; }],
    ["fabricated verification hashes", (value) => {
      const verification = JSON.parse(value.payload.artifacts["verification.json"].bytes);
      verification.fileHashes["manifest.json"] = "0".repeat(64);
      value.payload.artifacts["verification.json"] = artifact(verification);
    }],
    ["a forged dispatch signature", (value) => {
      const receipt = JSON.parse(value.payload.artifacts["dispatch-receipt.json"].bytes);
      receipt.externalDispatchAuthority.signature = "0".repeat(128);
      value.payload.artifacts["dispatch-receipt.json"] = artifact(receipt);
    }],
    ["a dispatch payload detached from the candidate", (value) => {
      const receipt = JSON.parse(value.payload.artifacts["dispatch-receipt.json"].bytes);
      receipt.externalDispatchAuthority.payload.candidateCommit = "0".repeat(40);
      value.payload.artifacts["dispatch-receipt.json"] = artifact(receipt);
    }],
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

  it("is valid Python with no non-system dependency", () => {
    expect(() => execFileSync("/usr/bin/python3", ["-I", "-S", "-m", "py_compile", VERIFIER], { env: { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", TZ: "UTC" }, timeout: SMALL_BINARY_TIMEOUT_MS })).not.toThrow();
    expect(readFileSync(VERIFIER, "utf8")).not.toContain("site-packages");
  });
});
