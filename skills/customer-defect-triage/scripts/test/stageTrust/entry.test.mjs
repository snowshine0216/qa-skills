import { describe, expect, it } from "vitest";
import { chmod, lstat, mkdir, mkdtemp, readFile, realpath, readdir, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { STAGE_2_CONTRACT, STAGE_6_CONTRACT } from "../../lib/stageTrust/contract.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { validateStage5Seal } from "../../lib/stageTrust/entry.mjs";
import { createStageTrustFs } from "../../lib/stageTrust/fs.mjs";
import { validateEvidenceProfiles } from "../../lib/stageTrust/gates.mjs";
import { validEvidenceProfile } from "../../lib/stageTrust/profiles.mjs";
import { verifyStage6CaptureHashes } from "../../lib/stageTrust/rollout.mjs";
import { buildClosureRegistry } from "../../lib/stageTrust/transition.mjs";
import { adapter, addFullWorktree, assertLockedTree, git, lockDirectories, makeHistory, stage1PromotionFixture, synthesizeSuccessor,
  unlockDirectories, writeProtected } from "./gitFixtures.mjs";
import { production } from "./evidenceFixtures.mjs";
import { canonicalJson, impossibleStage5Date, oid, realPlaywright, root, tree } from "./profileFixtures.mjs";
const launcher = fileURLToPath(new URL("../../stage-trust.mjs", import.meta.url));
const predecessor = "e37e62f3bbe4528a1c49a541ded1baef38929e81";
const successorChild = (repository) => git(repository, ["log", "--all", "--format=%H %P"])
    .split("\n")
    .map((line) => line.split(" "))
    .find(([, parent]) => parent === predecessor)?.[0];
const gateRoot = (home, stage) => join(home, "output/customer-defect-triage/gates", `stage-${stage}`);
const protectedFile = (path) => mkdir(dirname(path)).then(() => writeFile(path, "{}\n", { mode: 0o400 }));
const profileDeps = (bytes) => ({ safeRoot: root, repositoryRoot: root, hashText: () => "b".repeat(64), readBound: async (_root, path) => bytes[path] });
const cleanup = async (repository, worktree, home) => {
  try {
    git(repository, ["worktree", "remove", "--force", worktree]);
  } catch {}
  await rm(worktree, { recursive: true, force: true });
  if (!home) return;
  try {
    await unlockDirectories(home);
  } catch {}
  await rm(home, { recursive: true, force: true });
};
it("rejects a hash-consistent Stage 5 seal with an impossible approval date", async () => {
  const { predecessor, predecessorText, seal, unsigned } = impossibleStage5Date();
  const deps = { hashText: sha256, commitTree: async () => unsigned.anchorTree, isFirstParentAncestor: async () => true };
  await expect(validateStage5Seal(seal, `${seal.contentHash}.json`, predecessor, predecessorText,
    { "--predecessor-file": unsigned.predecessorPath }, unsigned.anchorCommit, deps)).rejects.toThrow("STAGE5_ENTRY_INVALID");
});
it("rejects a noncanonical output path before inspecting repository state", async () => {
  const history = await makeHistory();
  const home = await mkdtemp(join(tmpdir(), "stage-trust-dirty-"));
  await writeFile(join(history.root, "dirty-bound"), "drift\n");
  expect(() => production(launcher, history.root, { ...process.env, QA_SKILLS_HOME: home }, ["record-predecessor", "--stage", "4", "--output",
    `${gateRoot(home, 5)}/preflight/stage-4-predecessor.json`])).toThrow("PATH_OUTSIDE_ALLOWED_ROOT");
}, 65e3);
it("reads only owner-bound 0400 evidence through a safe root", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-safe-"));
  const fs = createStageTrustFs();
  const bound = join(root, "artifact.json");
  await writeFile(bound, "{}\n");
  await chmod(bound, 0o600);
  await expect(fs.readBound(root, bound)).rejects.toThrow("BOUND_ARTIFACT_UNPROTECTED");
  await chmod(bound, 0o400);
  await expect(fs.readBound(root, bound)).resolves.toBe("{}\n");
});
it("rejects an unprotected transition document without relying on caller metadata", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-document-"));
  await writeFile(join(root, "artifact.json"), "{}\n", { mode: 0o600 });
  await expect(createStageTrustFs().readDocument(root, "artifact.json")).rejects.toThrow("TRANSITION_FILE_UNPROTECTED");
});
it("rejects a bound file whose descriptor metadata changes after its bytes are read", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-post-read-"));
  const bound = join(root, "artifact.json");
  await writeFile(bound, "{}\n");
  await chmod(bound, 0o400);
  const fs = createStageTrustFs(process.cwd(), { afterReadNoFollow: () => chmod(bound, 0o600) });
  await expect(fs.readBound(root, bound)).rejects.toThrow("BOUND_ARTIFACT_RACED");
});
it("rejects an ancestor ABA restore while a bound descriptor is open", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-ancestor-"));
  const parent = join(root, "parent"), bound = join(parent, "artifact.json"), parked = join(root, "parked");
  await protectedFile(bound);
  const fs = createStageTrustFs(process.cwd(), { afterReadNoFollow: async () => {
    await rename(parent, parked);
    await mkdir(parent);
    await rm(parent, { recursive: true });
    await rename(parked, parent);
  } });
  await expect(fs.readBound(root, bound)).rejects.toThrow("BOUND_ANCESTOR_RACED");
});
it("rejects an ABA restore above the configured safe root", async () => {
  const outer = await mkdtemp(join(tmpdir(), "stage-trust-root-ancestor-")), root = join(outer, "root"),
    parked = `${outer}-parked`, bound = join(root, "artifact.json");
  await protectedFile(bound);
  const fs = createStageTrustFs(process.cwd(), { afterReadNoFollow: async () => {
    await rename(outer, parked);
    await mkdir(outer);
    await rm(outer, { recursive: true });
    await rename(parked, outer);
  } });
  await expect(fs.readBound(root, bound)).rejects.toThrow("BOUND_ANCESTOR_RACED");
});
it("RED: rejects writable ancestors for protected reads and transition publication", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-writable-")), fs = createStageTrustFs(), commit = await fs.currentHead();
  const artifact = join(root, "artifact.json");
  await writeFile(artifact, "{}\n");
  await chmod(artifact, 0o400);
  await chmod(root, 0o777);
  await expect(fs.readBound(root, artifact)).rejects.toThrow("UNPROTECTED_BOUND_ANCESTOR");
  await expect(fs.writePackage(join(root, "published"), { "proof.json": {} }, [], true, root, commit)).rejects
    .toThrow("UNPROTECTED_BOUND_ANCESTOR");
});
it("publishes a progressive package beneath a pinned safe root and rejects a symlink escape", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-writer-")), directory = join(root, "nested/transition"), fs = createStageTrustFs(),
    commit = await fs.currentHead();
  const first = { "predecessor.json": {}, "successor.json": {}, "contract.json": {} };
  await expect(fs.writePackage(directory, first, [], false, root, commit)).resolves.toBeUndefined();
  await expect(fs.writePackage(directory, { "verification.json": {} }, Object.keys(first), false, root, commit)).resolves.toBeUndefined();
  await symlink(tmpdir(), join(root, "escape"));
  await expect(fs.writePackage(join(root, "escape/transition"), first, [], false, root, commit)).rejects
    .toThrow("TRANSITION_WRITE_UNSAFE");
});
it("binds only regular 0644 repository Playwright result at literal path", async () => {
  const repository = await mkdtemp(join(tmpdir(), "stage-trust-playwright-"));
  const fs = createStageTrustFs(repository);
  const path = join(repository, "output/playwright/customer-defect-triage/results.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, '{"suites":[]}\n');
  await chmod(path, 0o644);
  await expect(fs.readRepositoryBound("output/playwright/customer-defect-triage/results.json")).resolves.toContain("suites");
});
it("recursively registers schema-declared nested evidence paths from a Stage 4 seal", async () => {
  const root = "/tmp/stage-trust-closure";
  const nested = `${root}/output/customer-defect-triage/gates/stage-4/automated/A1/nested.json`;
  const gate = { contract: {}, verification: { gateResultPath: `${root}/output/customer-defect-triage/gates/stage-4/gate-result.json`,
    gateResultSha256: "c".repeat(64), evidence: {} }, approval: {}, seal: {} };
  const deps = { hashText: () => "c".repeat(64), readBound: async (_root,
    path) => (path.endsWith("seal.json") ? JSON.stringify({ nestedEvidencePath: nested }) : "{}") };
  const closure = await buildClosureRegistry({ root, stages: [[4, gate]], blobs: {}, deps });
  expect(closure.records).toEqual(expect.arrayContaining([expect.objectContaining({ path: nested, kind: "schema-reference" })]));
});
it("rejects symlinked safe roots and symlinked ancestor components", async () => {
  const target = await mkdtemp(join(tmpdir(), "stage-trust-root-"));
  const alias = join(tmpdir(), `stage-trust-link-${Date.now()}`);
  const fs = createStageTrustFs();
  await symlink(target, alias);
  await expect(fs.readBound(alias, join(alias, "artifact.json"))).rejects.toThrow("SYMLINKED_BOUND_PATH");
  await unlink(alias);
});
it("refuses a replaced leaf through its no-follow descriptor read", async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-leaf-"));
  const target = join(root, "target.json");
  const bound = join(root, "bound.json");
  await writeFile(target, "{}\n");
  await chmod(target, 0o400);
  await symlink(target, bound);
  await expect(createStageTrustFs().readBound(root, bound)).rejects.toThrow("SYMLINKED_BOUND_PATH");
});
it("accepts Playwright JSON only when its protected capture manifest binds it", async () => {
  const report = realPlaywright();
  const scans = report.suites[0].specs.map(({ title: journey }) => ({ journey, scanId: `${journey}-axe`, violations: [] }));
  let accessibility = JSON.stringify({ schemaVersion: "customer-defect-triage/playwright-axe-scans/v1", scans });
  const manifest = {
    schemaVersion: "customer-defect-triage/playwright-capture-accessibility-manifest/v1", candidateCommit: oid, candidateTree: tree,
    playwrightReportSha256: sha256(JSON.stringify(report)), outputDir: "output/playwright/customer-defect-triage",
    testFile: "skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs",
    captures: Object.fromEntries(scans.map(({ journey }) => [`${journey}.png`, "b".repeat(64)])), accessibilitySha256: sha256(accessibility),
    accessibilityScanSha256s: Object.fromEntries(scans.map((scan) => [scan.journey, sha256(canonicalJson(scan))])),
    accessibility: { scanCount: scans.length, seriousFindingCount: 0, criticalFindingCount: 0 },
  };
  const group = [JSON.stringify(report), JSON.stringify(manifest)];
  const profile = (index) => validEvidenceProfile("stage6-playwright", group[index], oid, tree, index, group, root);
  expect([profile(0), profile(1)]).toEqual([true, true]);
  const paths = STAGE_6_CONTRACT.evidence.A5.paths;
  expect(paths).toEqual(["@repository/output/playwright/customer-defect-triage/results.json",
    "@repository/output/playwright/customer-defect-triage/capture-accessibility-manifest.json"]);
  const contract = { ...STAGE_6_CONTRACT, automated: ["A5"], eyeball: [], evidence: { A5: STAGE_6_CONTRACT.evidence.A5 } };
  const evidence = { A5: { profile: "stage6-playwright", artifacts: group.map((bytes, index) => ({ path: paths[index].slice(12), sha256: sha256(bytes) })) } };
  const readRepositoryBound = async (path) => {
    if (path.endsWith("results.json")) return group[0];
    if (path.endsWith("manifest.json")) return group[1];
    return path.endsWith("accessibility.json") ? accessibility : `capture:${path}`;
  };
  for (const name of Object.keys(manifest.captures)) manifest.captures[name] = sha256(`capture:output/playwright/customer-defect-triage/${name}`);
  group[1] = JSON.stringify(manifest);
  evidence.A5.artifacts[1].sha256 = sha256(group[1]);
  const verifyBrowserAuthority = async ({ candidateCommit, candidateTree, artifacts, captureHashes }) =>
    candidateCommit === oid && candidateTree === tree && artifacts.playwright.bytes === group[0] &&
    artifacts.accessibilityManifest.bytes === group[1] && canonicalJson(captureHashes) === canonicalJson(manifest.captures);
  const validate = (authority) => validateEvidenceProfiles(evidence, contract, { ...profileDeps({}), hashText: sha256, readRepositoryBound,
    verifyBrowserAuthority: authority }, oid, tree);
  await expect(validate(verifyBrowserAuthority)).resolves.toEqual(expect.any(Object));
  await expect(validate(undefined)).rejects.toThrow("BROWSER_AUTHORITY_INVALID");
  await expect(validate(async () => false)).rejects.toThrow("BROWSER_AUTHORITY_INVALID");
  const mutations = [[scans.map((scan, index) => index ? scan : { ...scan, violations: [{ id: "critical", impact: "critical", nodes: 1 }] }), null],
    [[{ ...scans[0], body: "customer text" }, ...scans.slice(1)], null], [scans, "a".repeat(64)], [scans.slice(1), null]];
  for (const [audit, manifestHash] of mutations) {
    accessibility = JSON.stringify({ schemaVersion: "customer-defect-triage/playwright-axe-scans/v1", scans: audit });
    manifest.accessibilitySha256 = manifestHash ?? sha256(accessibility);
    await expect(verifyStage6CaptureHashes(JSON.stringify(manifest), { hashText: sha256, readRepositoryBound })).resolves.toBe(false);
  }
  manifest.playwrightReportSha256 = "a".repeat(64);
  const driftedManifest = JSON.stringify(manifest);
  expect(validEvidenceProfile("stage6-playwright", driftedManifest, oid, tree, 1, [group[0], driftedManifest], root)).toBe(false);
});
