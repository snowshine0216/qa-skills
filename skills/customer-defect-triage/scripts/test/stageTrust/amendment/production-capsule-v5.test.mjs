import { expect, it } from "vitest";
import { createStageTrustContexts } from "../../../lib/stageTrust/commands/context.mjs";
import { requireStageGate, stageTrustPaths, writeStageGate } from "../../../lib/stageTrust/core.mjs";
import { createStageTrustFs } from "../../../lib/stageTrust/fs.mjs";

it("uses the active v6 authority chain before a production Stage 2 capsule can be written or required", async () => {
  const actual = createStageTrustFs(process.cwd()), head = await actual.currentHead(), paths = stageTrustPaths(process.cwd());
  const fs = { ...actual, readBound: async (_root, path) => path.endsWith("predecessor.json")
    ? JSON.stringify({ promotionSealSha256: "a".repeat(64) }) : path.endsWith("seal.json") ? "{}" : actual.readBound(_root, path) };
  const { gateContext } = createStageTrustContexts({ fs, currentHead: head, directory: paths.transition, paths,
    approvedPredecessor: "a".repeat(40), approvedStage1E1: {}, productionPromotion: async () => undefined });
  const calls = [];
  gateContext.loadAmendmentAuthority = async (commit) => { calls.push(commit); throw new Error("V6_CHAIN_USED"); };
  const values = { "--stage": "2", "--automated": "A1,A2,A3,A4,A5", "--eyeball": "E1,E2", "--approved-by": "xuyin",
    "--transition-seal": `${paths.transition}/seal.json`, "--real-evidence": `${paths.root}/output/customer-defect-triage/gates/stage-2/attempts/v6/real/E2/verification.json`,
    "--real-approval": `${paths.root}/output/customer-defect-triage/gates/stage-2/attempts/v6/real/E2/approval.json` };
  await expect(requireStageGate({ "--stage": "2" }, fs, head, gateContext)).rejects.toThrow("V6_CHAIN_USED");
  await expect(writeStageGate(values, fs, head, gateContext)).rejects.toThrow("V6_CHAIN_USED");
  expect(calls).toEqual([head, head]);
});
