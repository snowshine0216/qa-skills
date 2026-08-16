import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";
import { SUCCESSOR_CHANGED_PATHS, SUCCESSOR_PATHS, digest, text } from "../../lib/stageTrust/contract.mjs";
import { createStageTrustFs } from "../../lib/stageTrust/fs.mjs";
import { createStage1Fixture, COMMIT as STAGE1_FIXTURE_COMMIT } from "../stage1-evidence-fixture.mjs";
import { stage1ArtifactPaths, validateStage1Evidence } from "../../lib/stage1-evidence.mjs";
import { buildStage1PromotionClosure, STAGE1_PROMOTION, validateStage1Promotion } from "../../lib/stage-promotion.mjs";
import { sealStage1Promotion } from "../../lib/stage-promotion-seal.mjs";
import { hashSupportActorRegistry } from "../../lib/source-approvals.mjs";
import { sha256 } from "../../lib/sha256.mjs";
import { factArtifact, sourceRecordForFacts } from "./evidenceFixtures.mjs";
const sourceFacts = factArtifact("a".repeat(40), "b".repeat(40), "c".repeat(64), "2099-08-09T00:00:00.000Z");
const sourceRecordSha256 = sha256(text(sourceRecordForFacts(sourceFacts)));
const testDirectory = "skills/customer-defect-triage/scripts/test";
const legacyModules = "contract core fs profiles registry transition gates entry".split(" ");
const legacyTests = ("stage-gate-capsule.test stage-trust.test stage-trust-git-fixtures stage-trust-evidence-fixtures stage-trust-capsule-fixtures "
  + "stage-trust-transition.test stage-trust-entry.test stage-trust-profiles.test stage-trust-profile-fixtures").split(" ");
const legacySuccessorPaths = [...legacyModules.map((name) => `skills/customer-defect-triage/scripts/lib/stage-trust-${name}.mjs`),
  ...legacyTests.map((name) => `${testDirectory}/${name}.mjs`)];
export const FULL_WORKTREE_TIMEOUT_MS = 30_000;
export const git = (root, args, { timeout = SMALL_BINARY_TIMEOUT_MS } = {}) => {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", timeout });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
};
export const addFullWorktree = (repository, worktree, commit) => git(repository, ["worktree", "add", "--detach", worktree, commit],
  { timeout: FULL_WORKTREE_TIMEOUT_MS });
const writeLegacyFiles = (root) => Promise.all(Array.from({ length: 20 }, (_, index) => writeFile(join(root, `legacy-${index}`), `${index}\n`)));
const writeSuccessorFiles = (root) => Promise.all(SUCCESSOR_PATHS.map(async (path) => {
  const target = join(root, path);
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, `${path.endsWith("publisher.py") ? "#" : "//"} ${path}\n`);
}));
export const makeHistory = async () => {
  const root = await mkdtemp(join(tmpdir(), "stage-trust-git-"));
  git(root, ["init"]);
  git(root, ["config", "user.email", "test@example.com"]);
  git(root, ["config", "user.name", "test"]);
  await writeLegacyFiles(root);
  await writeSuccessorFiles(root);
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "predecessor"]);
  const predecessor = git(root, ["rev-parse", "HEAD"]);
  await Promise.all(SUCCESSOR_CHANGED_PATHS.map((path) => path.endsWith("publisher.py")
    ? copyFile(join(process.cwd(), path), join(root, path)) : writeFile(join(root, path), `// successor ${path}\n`)));
  git(root, ["add", "--", ...SUCCESSOR_CHANGED_PATHS]);
  git(root, ["commit", "-m", "successor"]);
  return { root, predecessor, successor: git(root, ["rev-parse", "HEAD"]) };
};
const protectedEntries = (root, commit) =>
  git(root, ["ls-tree", commit, "--", ...SUCCESSOR_PATHS])
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [metadata, path] = line.split("\t");
      const [mode, type, oid] = metadata.split(" ");
      return { mode, oid, path, type };
    });
const copyProtectedPaths = async (repository, worktree) =>
  Promise.all(
    SUCCESSOR_PATHS.map(async (path) => {
      const target = join(worktree, path);
      await mkdir(join(target, ".."), { recursive: true });
      await copyFile(join(repository, path), target);
      await chmod(target, 0o644);
    }),
  );
export const synthesizeSuccessor = async (repository, worktree, predecessor) => {
  await copyProtectedPaths(repository, worktree);
  const launcher = join(worktree, "skills/customer-defect-triage/scripts/stage-trust.mjs");
  await writeFile(launcher, (await readFile(launcher, "utf8")).replace("49768d58dd926f9f2dfa3115c0c13a05db6c8817ce29402128a8549c21dc2283", sourceRecordSha256));
  git(worktree, ["rm", "--ignore-unmatch", "--", ...legacySuccessorPaths]);
  git(worktree, ["add", "--", ...SUCCESSOR_PATHS]);
  git(worktree, ["-c", "user.name=fixture", "-c", "user.email=fixture@example.com", "commit", "--amend", "--no-edit"]);
  const commit = git(worktree, ["rev-parse", "HEAD"]);
  const parent = git(worktree, ["rev-parse", "HEAD^"]);
  const entries = protectedEntries(worktree, commit);
  expect(parent).toBe(predecessor);
  expect(entries).toHaveLength(SUCCESSOR_PATHS.length);
  expect(entries).toEqual(expect.arrayContaining(SUCCESSOR_PATHS.map((path) => expect.objectContaining({ path, mode: "100644", type: "blob" }))));
  return commit;
};
export const adapter = async (history) => {
  const fs = createStageTrustFs(history.root);
  const entries = await Promise.all(Array.from({ length: 20 }, async (_, index) => [`legacy-${index}`, await fs.entryAtCommit(history.predecessor,
    `legacy-${index}`)]));
  const closure = { boundRepositoryBlobs: Object.fromEntries(entries) };
  const promote = async () => ({ closure, closureSha256: digest(text(closure)), sealSha256: "a".repeat(64) });
  return { fs, promote };
};
export const trustDeps = (fs, promote, directory) => ({ ...fs, validatePromotion: promote, listFiles: () => fs.listFiles(directory),
  readDocument: (name) => fs.readDocument(directory, name), fileMetadata: (name) => fs.fileMetadata(directory, name),
  directoryMetadata: () => fs.directoryMetadata(directory), approveSuccessor: (approvedBy) => approvedBy === "reviewer",
  writePackage: (path, documents, prior, final, selectedCommit) =>
    fs.writePackage(path, documents, prior, final, null, selectedCommit) });
export const writeProtected = async (path, bytes) => {
  await mkdir(join(path, ".."), { recursive: true, mode: 0o700 });
  await writeFile(path, bytes, { flag: "wx", mode: 0o400 });
  await chmod(path, 0o400);
};
const rewriteFixtureValue = (value, commit) => {
  if (Array.isArray(value)) return value.map((item) => rewriteFixtureValue(item, commit));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
      key === "startTime" ? Date.parse("2099-01-01T00:00:00.000Z") : rewriteFixtureValue(item, commit)]));
  }
  if (value === STAGE1_FIXTURE_COMMIT) return commit;
  return typeof value === "string" && value.startsWith("2026-") ? value.replace("2026-", "2099-") : value;
};
const rewriteStage1Fixtures = async (root, commit) => {
  const files = stage1ArtifactPaths().filter((path) => path.endsWith(".json"));
  for (const path of files) {
    const source = JSON.parse(await readFile(join(root, path), "utf8"));
    const rewritten = rewriteFixtureValue(source, commit);
    if (path.endsWith("candidate-customer-issues.json")) rewritten.candidates[0] = { ...rewritten.candidates[0], key: "BCDA-10700", commentCount: 16 };
    if (path.endsWith("reconciliation.json")) rewritten.records = [{ issueKey: "BCDA-10700", commentCount: 16, changelogCount: 45,
      assigneeAccountId: "account-1", assigneeDisplayName: null, updated: "2099-08-09T00:00:00.000Z", sourceRevision: "2099-08-09T00:00:00.000Z" }];
    await writeFile(join(root, path), `${JSON.stringify(rewritten, null, 2)}\n`);
  }
};
const writeStage1Approval = async (fixture, repository, commit) => {
  const registry = JSON.parse(await readFile(join(repository, "skills/customer-defect-triage/config/support-actors.json"), "utf8"));
  const registryHash = hashSupportActorRegistry(registry);
  const approval = { decision: "approved", registryHash, approvedBy: "xuyin", candidateCommit: commit, approvedAt: "2099-01-01T00:00:00.000Z",
    activeAccountIds: registry.supportActorAccountIds };
  await writeFile(join(fixture.root, "approvals/support-actor-allowlist.json"), `${JSON.stringify(approval, null, 2)}\n`);
  const resultPath = join(fixture.root, "automated/A5/result.json");
  const result = JSON.parse(await readFile(resultPath, "utf8"));
  await writeFile(resultPath, `${JSON.stringify({ ...result, registryHash }, null, 2)}\n`);
};
const writeStage1Reviews = async (root, commit) => {
  const candidate = await readFile(join(root, "eyeball/E1/candidate-customer-issues.json"), "utf8");
  const reconciliation = await readFile(join(root, "eyeball/E1/reconciliation.json"), "utf8");
  const review = `commit: ${commit}\ncandidateJsonSha256: ${sha256(candidate)}\nreconciliationJsonSha256: ${sha256(reconciliation)}\n`;
  await Promise.all(["eyeball/E1/candidate-customer-issues.md", "eyeball/E1/reconciliation.md"].map((path) => writeFile(join(root, path), review)));
};
const sealStage1Fixture = async (fixture, repository, bootstrapCommit) => {
  const evidence = await validateStage1Evidence(fixture.root, STAGE1_PROMOTION.gateCommit);
  const gateResult = { commit: STAGE1_PROMOTION.gateCommit, artifactHashes: evidence.artifactHashes, evidenceBindings: evidence.bindings };
  await writeFile(join(fixture.root, "gate-result.json"), `${JSON.stringify(gateResult)}\n`);
  const promotion = join(fixture.root, "promotion");
  await mkdir(promotion, { recursive: true, mode: 0o700 });
  const contract = { ...STAGE1_PROMOTION, gateRoot: fixture.root };
  const closure = await buildStage1PromotionClosure({ repositoryRoot: repository, ...contract, bootstrapCommit }, { testStage1Contract: contract,
    currentHead: async () => bootstrapCommit });
  const closureFile = join(promotion, "closure.json");
  const verificationFile = join(promotion, "verification.json");
  const sealFile = join(promotion, "seal.json");
  const approvalFile = join(promotion, "approval.json");
  await writeProtected(closureFile, `${JSON.stringify(closure)}\n`);
  const verification = await validateStage1Promotion({ repositoryRoot: repository, closureFile, currentHead: bootstrapCommit },
    { testStage1Contract: contract, testPromotionContract: { root: fixture.home, directory: promotion } });
  const verificationDocument = { schemaVersion: "customer-defect-triage/stage-promotion-verification/v1", status: "green", ...verification };
  await writeProtected(verificationFile, `${JSON.stringify(verificationDocument)}\n`);
  await sealStage1Promotion({ closureFile, verificationFile, sealDir: promotion, sealFile, approvalFile, approvedBy: "fixture-reviewer" },
    { allowTestDirectory: true, currentHead: async () => bootstrapCommit });
};
export const stage1PromotionFixture = async (repository, bootstrapCommit = "6445032d80df7a4d7bac9c7002c69fe1b2b3c0eb") => {
  const fixture = await createStage1Fixture();
  await rewriteStage1Fixtures(fixture.root, STAGE1_PROMOTION.gateCommit);
  await writeStage1Approval(fixture, repository, STAGE1_PROMOTION.gateCommit);
  await writeStage1Reviews(fixture.root, STAGE1_PROMOTION.gateCommit);
  await sealStage1Fixture(fixture, repository, bootstrapCommit);
  return fixture;
};
export const lockDirectories = async (directory) => {
  for (const name of await readdir(directory)) {
    const path = join(directory, name);
    if ((await lstat(path)).isDirectory()) await lockDirectories(path);
    else await chmod(path, 0o400);
  }
  await chmod(directory, 0o500);
};
export const unlockDirectories = async (directory) => {
  for (const name of await readdir(directory)) {
    const path = join(directory, name);
    if ((await lstat(path)).isDirectory()) await unlockDirectories(path);
  }
  await chmod(directory, 0o700);
};
export const assertLockedTree = async (directory) => {
  const info = await lstat(directory);
  expect(info.isDirectory()).toBe(true);
  expect(info.mode & 0o777).toBe(0o500);
  for (const name of await readdir(directory)) {
    const path = join(directory, name);
    const child = await lstat(path);
    if (child.isDirectory()) await assertLockedTree(path);
    else {
      expect(child.isFile(), path).toBe(true);
      expect(child.mode & 0o777, path).toBe(0o400);
    }
  }
};
