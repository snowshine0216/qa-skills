import { expect, it } from "vitest";
import { captureSuccessorAmendment } from "../../../lib/stageTrust/amendment/successor.mjs";
import { STAGE_2_CONTRACT_V5 } from "../../../lib/stageTrust/contract.mjs";

it("captures a closed v5 package chained to v4 and binding attempts/v5", async () => {
  const written = [], changedPaths = ["skills/customer-defect-triage/scripts/cli.mjs", "skills/customer-defect-triage/scripts/test/runtime/canonicalRoot.test.mjs"];
  await captureSuccessorAmendment({ baselineCommit: "b".repeat(40), successorCommit: "d".repeat(40), priorSealSha256: "f".repeat(64), version: "v5" }, {
    changedPathsRange: async () => changedPaths,
    commitTree: async (commit) => commit === "b".repeat(40) ? "c".repeat(40) : "e".repeat(40),
    entryAtCommit: async () => ({ oid: "a".repeat(40), mode: "100644", type: "blob" }),
    stage2Contract: STAGE_2_CONTRACT_V5, isFirstParentAncestor: async () => true, writePackage: async (documents) => written.push(documents),
  });
  expect(written[0]["baseline.json"].schemaVersion).toBe("customer-defect-triage/stage-trust-amendment-baseline/v5");
  expect(written[0]["contract.json"].realEvidenceVersion).toBe("attempts/v5");
  expect(written[0]["contract.json"].changedPaths).toEqual(changedPaths);
  expect(Object.keys(written[0]["successor.json"].protectedBlobs)).toEqual(changedPaths);
});
