import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { canonicalJson } from "../../lib/canonical-json.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { AUTHORITY_VERIFIER_SHA256 } from "../../lib/stageTrust/authority.mjs";
import { verifyExternalAuthority } from "../../lib/stageTrust/fs.mjs";

it("accepts only an exact hash-bound decision from an injected verifier seam", () => {
  const payload = { candidateCommit: "a".repeat(40), candidateTree: "b".repeat(40), artifacts: { verification: { bytes: "verification", sha256: sha256("verification") } } };
  const runner = (_path, _args, options) => {
    const request = JSON.parse(options.input);
    return `${canonicalJson({ schemaVersion: "customer-defect-triage/external-authority-decision/v1", authorityKind: request.authorityKind,
      payloadSha256: sha256(canonicalJson(request)), decision: "approved" })}\n`;
  };
  let inspectedHash;
  const metadata = { verifierPath: "/fixture/verifier", inspect: (_path, expectedHash) => (inspectedHash = expectedHash, true), runner };
  expect(verifyExternalAuthority("fixture", payload, metadata)).toBe(true);
  expect(AUTHORITY_VERIFIER_SHA256).toBe("ef192d5a09202e0c37b11318b6afddd5f1513f433770a5579b0135e041b3c3cc");
  expect(sha256(readFileSync(new URL("../../authorityVerifier/verifier.py", import.meta.url)))).toBe(AUTHORITY_VERIFIER_SHA256);
  expect(inspectedHash).toBe(AUTHORITY_VERIFIER_SHA256);
  expect(verifyExternalAuthority("fixture", payload, { ...metadata, runner: () => "approved\n" })).toBe(false);
  expect(verifyExternalAuthority("fixture", payload)).toBe(false);
});
