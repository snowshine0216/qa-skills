import { expect, it } from "vitest";
import { captureSuccessorAmendment, validateSuccessorCaptureRepository } from "../../../lib/stageTrust/amendment/successor.mjs";
import { STAGE_2_CONTRACT_V5 } from "../../../lib/stageTrust/contract.mjs";
import { text } from "../../../lib/stageTrust/contract.mjs";

it("captures a closed v5 package chained to v4 and binding attempts/v5", async () => {
  const written = [], changedPaths = ["skills/customer-defect-triage/scripts/cli.mjs", "skills/customer-defect-triage/scripts/test/runtime/canonicalRoot.test.mjs"];
  const protectedPaths = [...changedPaths, "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/successor.mjs",
    "skills/customer-defect-triage/scripts/lib/stageTrust/fs.mjs", "skills/customer-defect-triage/scripts/lib/realEvidence/adapters/index.mjs",
    "skills/customer-defect-triage/config/comment-author-policy.json", "skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json",
    "skills/customer-defect-triage/scripts/lib/realEvidence/publisher.py", "skills/customer-defect-triage/scripts/lib/stageTrust/publisher.py",
    "skills/customer-defect-triage/scripts/lib/version-bundle.mjs", "skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs"];
  const base = {
    changedPathsRange: async () => changedPaths,
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async () => ({ oid: "a".repeat(40), mode: "100644", type: "blob" }),
    stage2Contract: STAGE_2_CONTRACT_V5, isFirstParentAncestor: async () => true, protectedPaths,
    writePackage: async (documents) => written.push(documents),
  };
  await captureSuccessorAmendment({ baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), priorSealSha256: "f".repeat(64), version: "v5" }, base);
  expect(written[0]["baseline.json"].schemaVersion).toBe("customer-defect-triage/stage-trust-amendment-baseline/v5");
  expect(written[0]["contract.json"].realEvidenceVersion).toBe("attempts/v5");
  expect(written[0]["contract.json"].changedPaths).toEqual(changedPaths);
  expect(written[0]["contract.json"].protectedPaths).toEqual([...protectedPaths].sort());
  expect(Object.keys(written[0]["successor.json"].protectedBlobs)).toEqual([...protectedPaths].sort());
  const files = Object.fromEntries(Object.entries(written[0]).map(([name, value]) => [name, text(value)]));
  for (const driftedPath of protectedPaths.filter((path) => !changedPaths.includes(path)))
    await expect(validateSuccessorCaptureRepository({ files, priorSealSha256: "f".repeat(64), currentHead: "9".repeat(40), version: "v5" }, {
      ...base,
      entryAtCommit: async (commit, path) => commit === "9".repeat(40) && path === driftedPath
        ? { oid: "9".repeat(40), mode: "100644", type: "blob" } : { oid: "a".repeat(40), mode: "100644", type: "blob" },
    })).rejects.toThrow("AMENDMENT_V5_INVALID");
});
