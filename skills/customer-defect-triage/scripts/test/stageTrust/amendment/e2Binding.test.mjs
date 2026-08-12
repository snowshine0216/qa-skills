import { expect, it } from "vitest";
import { STAGE_2_CONTRACT } from "../../../lib/stageTrust/contract.mjs";
import { validateEvidenceProfiles } from "../../../lib/stageTrust/rollout.mjs";
import { sha256 } from "../../../lib/sha256.mjs";
import { deps, evidence, gateInput, oid, sanitizedArtifact, stageEvidence, tree, writeGate } from "../capsuleFixtures.mjs";

it("rejects a self-consistently rehashed A2 prompt artifact not derived from sealed inputs", async () => {
  const changed = JSON.parse(sanitizedArtifact);
  changed.acceptedEvidenceIds = changed.acceptedEvidenceIds.toReversed();
  const bytes = JSON.stringify(changed), forged = structuredClone(evidence), base = deps();
  forged.A2.artifacts[3].sha256 = sha256(bytes);
  const readBound = async (safeRoot, path) => path.includes("sanitized-observation-evidence") ? bytes : base.readBound(safeRoot, path);
  await expect(validateEvidenceProfiles(forged, STAGE_2_CONTRACT, { ...base, hashText: sha256, readBound }, oid, tree)).rejects.toThrow("EVIDENCE_PROFILE_INVALID");
});

it("rejects E2 authority drift from the current amendment, A2 prompt, and gate seal", async () => {
  const base = deps([]), current = await base.loadAmendmentAuthority(oid);
  const wrongAuthority = { ...current, authority: { ...current.authority, versionBundle: { ...current.authority.versionBundle, sha256: "9".repeat(64) } } };
  await expect(writeGate(gateInput(), { ...base, loadAmendmentAuthority: async () => wrongAuthority })).rejects.toThrow("REAL_E2_INVALID");
  const wrongA2 = stageEvidence(STAGE_2_CONTRACT).map((group) => group.id === "A2"
    ? { ...group, artifacts: group.artifacts.map((artifact, index) => index === 3 ? { ...artifact, sha256: "8".repeat(64) } : artifact) } : group);
  await expect(writeGate(gateInput({ evidence: wrongA2 }), base)).rejects.toThrow("REAL_E2_INVALID");
  await expect(writeGate(gateInput({ amendmentSealSha256: "7".repeat(64) }), base)).rejects.toThrow("REAL_E2_INVALID");
  const v1Authority = { ...current, authority: { ...current.authority, amendment: { ...current.authority.amendment,
    version: "stage-2-trust-amendment/v1", seal: { path: "gates/stage-2/trust-amendment/seal.json", sha256: "a".repeat(64) } } } };
  await expect(writeGate(gateInput(), { ...base, loadAmendmentAuthority: async () => v1Authority })).rejects.toThrow("REAL_E2_INVALID");
});
