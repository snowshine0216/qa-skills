import { chmod, constants, lstat, mkdir, open, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { lstatSync as lstatSystem, realpathSync as realpathSystem } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, relative, resolve, sep } from "node:path";
import { sha256 } from "../sha256.mjs";
import { text } from "./contract.mjs";
import { fail, REAL_ARTIFACT_NAMES } from "./registry.mjs";
import { promptEvidenceMatchesStage1Facts } from "./observation.mjs";
import { validRealApproval, validRealArtifact, validRealVerification } from "./stage6.mjs";
export { trustedGitEnvironment, verifyExternalAuthority } from "./authority.mjs";
import { trustedGitEnvironment } from "./authority.mjs";
export { validAxeScan, validStage6Specs } from "./stage6.mjs";
const SYSTEM_GIT = "/usr/bin/git";
const trustedGit = () => {
  const info = lstatSystem(SYSTEM_GIT);
  const invalid = realpathSystem(SYSTEM_GIT) !== SYSTEM_GIT
    || !info.isFile()
    || info.isSymbolicLink()
    || info.uid !== 0
    || !(info.mode & 0o111)
    || info.mode & 0o022;
  if (invalid) fail("UNTRUSTED_GIT_BINARY");
  return SYSTEM_GIT;
};
export const runTrustedGit = (root, args, trim = true) => {
  const output = execFileSync(trustedGit(), ["--no-replace-objects", ...args], {
    cwd: root, env: trustedGitEnvironment(), encoding: "utf8", timeout: 10_000,
  });
  return trim ? output.trim() : output;
};
const git = (root, args) => runTrustedGit(root, args);
const lines = (value) => (value ? value.split("\n").filter(Boolean) : []);
const owner = (info) => typeof process.getuid !== "function" || info.uid === process.getuid();
const privateDir = (info, mode) => info.isDirectory() && !info.isSymbolicLink() && info.nlink >= 2 && owner(info) && (info.mode & 0o777) === mode;
const privateFile = (info, mode = 0o400) => info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && owner(info) && (info.mode & 0o777) === mode;
const sameInode = (left, right) => left.dev === right.dev && left.ino === right.ino;
const safeDirectory = (info) => info.isDirectory() && !info.isSymbolicLink() && owner(info) && !(info.mode & 0o022);
const sync = async (path) => {
  const handle = await open(path, "r");
  await handle.sync();
  return handle.close();
};
const inside = (root, target) => {
  const path = relative(resolve(root), resolve(target));
  return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !path.includes(`${sep}..${sep}`));
};
const rootHasSymlink = async (root) => {
  const parts = resolve(root).split(sep).filter(Boolean);
  let current = sep;
  for (const part of parts) {
    current = join(current, part);
    if (!["/var", "/tmp"].includes(current) && (await lstat(current)).isSymbolicLink()) return true;
  }
  return false;
};
const safeComponents = async (root, target) => {
  if (!inside(root, target)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  if ((await lstat(root)).isSymbolicLink() || (await rootHasSymlink(root))) fail("SYMLINKED_BOUND_PATH");
  const canonicalRoot = await realpath(root);
  const paths = [canonicalRoot];
  for (const part of relative(resolve(root), resolve(target)).split(sep).filter(Boolean)) paths.push(join(paths.at(-1), part));
  const snapshot = await Promise.all(paths.map(async (path) => ({ path, info: await lstat(path) })));
  if (snapshot.some(({ info }) => info.isSymbolicLink())) fail("SYMLINKED_BOUND_PATH");
  if (snapshot.filter(({ info }) => info.isDirectory()).some(({ info }) => !safeDirectory(info))) fail("UNPROTECTED_BOUND_ANCESTOR");
  return snapshot;
};
const unchangedSafeComponent = (current, previous) =>
  sameInode(current, previous) && !current.isSymbolicLink()
  && (!previous.isDirectory() || safeDirectory(current));
const stableComponents = async (snapshot) => {
  const current = await Promise.all(snapshot.map(async ({ path }) => lstat(path)));
  if (current.some((info, index) => !unchangedSafeComponent(info, snapshot[index].info))) fail("BOUND_ANCESTOR_RACED");
};
const metadata = (info, type) => ({ [type]: info[type](), isSymbolicLink: info.isSymbolicLink(), nlink: info.nlink, mode: info.mode, uid: info.uid });
const writePackage = async (directory, documents, prior, final, safeRoot) => {
  if (safeRoot) {
    let ancestor = directory;
    while (true) {
      try {
        await lstat(ancestor);
        break;
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
        ancestor = dirname(ancestor);
      }
    }
    var ancestorSnapshot = await safeComponents(safeRoot, ancestor);
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  if (ancestorSnapshot) await stableComponents(ancestorSnapshot);
  const directorySnapshot = safeRoot ? await safeComponents(safeRoot, directory) : null;
  if (safeRoot && !privateDir(await lstat(directory), 0o700)) fail("TRANSITION_DIRECTORY_UNPROTECTED");
  if (JSON.stringify((await readdir(directory)).sort()) !== JSON.stringify([...prior].sort())) fail("TRANSITION_CARDINALITY");
  for (const [name, value] of Object.entries(documents)) {
    const path = join(directory, name);
    await writeFile(path, text(value), { encoding: "utf8", flag: "wx", mode: 0o400 });
    await sync(path);
    await chmod(path, 0o400);
    if (directorySnapshot) await stableComponents(directorySnapshot);
  }
  await sync(directory);
  if (final) await chmod(directory, 0o500);
  if (directorySnapshot) await stableComponents(directorySnapshot);
};
export { validRealArtifact } from "./stage6.mjs";
const readNoFollow = async (path) => {
  const before = await lstat(path);
  if (before.isSymbolicLink()) fail("SYMLINKED_BOUND_PATH");
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const pinned = await handle.stat();
    if (!sameInode(before, pinned)) fail("BOUND_ARTIFACT_RACED");
    return { bytes: await handle.readFile({ encoding: "utf8" }), info: pinned };
  } finally {
    await handle.close();
  }
};
const readDocument = async (directory, name) => {
  const snapshot = await safeComponents(directory, join(directory, name));
  const { bytes } = await readNoFollow(join(directory, name));
  await stableComponents(snapshot);
  return { text: bytes, value: JSON.parse(bytes) };
};
const assertProtectedFile = async (directory, name, mode = 0o400) =>
  privateFile(await lstat(join(directory, name)), mode)
    ? undefined : fail("TRANSITION_FILE_UNPROTECTED");
const readBound = async (root, path) => {
  const snapshot = await safeComponents(root, path);
  const { bytes, info } = await readNoFollow(path);
  await stableComponents(snapshot);
  if (!privateFile(info)) fail("BOUND_ARTIFACT_UNPROTECTED");
  return bytes;
};
const readRepositoryBound = (repositoryRoot) => async (path) => {
  const target = join(repositoryRoot, path);
  const snapshot = await safeComponents(repositoryRoot, target);
  const { bytes, info } = await readNoFollow(target);
  await stableComponents(snapshot);
  if (!privateFile(info, 0o644)) {
    fail("REPOSITORY_ARTIFACT_UNPROTECTED");
  }
  return bytes;
};
export const createStageTrustFs = (repositoryRoot = process.cwd()) => ({
  repositoryRoot: resolve(repositoryRoot),
  listFiles: (directory) => readdir(directory),
  readDocument,
  assertSafePath: safeComponents,
  assertProtectedFile,
  fileMetadata: async (directory, name) => metadata(
    await lstat(join(directory, name)), "isFile",
  ),
  directoryMetadata: async (directory) => metadata(
    await lstat(directory), "isDirectory",
  ),
  commitParent: async (commit) => git(repositoryRoot, ["rev-parse", `${commit}^`]),
  commitParents: async (commit) => lines(git(repositoryRoot, ["rev-list", "--parents", "-n", "1", commit])).at(0).split(" ").slice(1),
  commitTree: async (commit) => git(repositoryRoot, ["rev-parse", `${commit}^{tree}`]),
  currentHead: async () => git(repositoryRoot, ["rev-parse", "HEAD"]),
  commitMessage: async (commit) => git(repositoryRoot, ["log", "-1", "--format=%B", commit]),
  changedPaths: async (commit) => lines(git(repositoryRoot, ["diff-tree", "--no-commit-id", "--name-only", "-r", `${commit}^`, commit])),
  entryAtCommit: async (commit, path) => {
    const match = /^(\d+) (\w+) ([a-f0-9]{40})\t/.exec(git(repositoryRoot, ["ls-tree", commit, "--", path]));
    return match ? { mode: match[1], type: match[2], oid: match[3] } : null;
  },
  textAtCommit: async (commit, path) => runTrustedGit(repositoryRoot, ["show", `${commit}:${path}`], false),
  isFirstParentAncestor: async (ancestor, head) => lines(git(repositoryRoot, ["rev-list", "--first-parent", head])).includes(ancestor),
  worktreeStatus: async () => git(repositoryRoot, ["status", "--porcelain"]),
  hashText: sha256,
  readRepositoryBound: readRepositoryBound(repositoryRoot),
  writePackage: (directory, documents, prior = [], final = false, safeRoot = null) => writePackage(directory, documents, prior, final, safeRoot),
  readBound,
  readStage1Source: async (root, path) => {
    const snapshot = await safeComponents(root, path);
    const { bytes, info } = await readNoFollow(path);
    await stableComponents(snapshot);
    if (!privateFile(info) && !privateFile(info, 0o644)) fail("STAGE1_SOURCE_UNPROTECTED");
    return bytes;
  },
  canonicalDirectory: (actual, expected) => resolve(actual) === resolve(expected),
  dirname,
});
export const verifyBoundRealArtifacts = async (directory, verification, deps) => {
  const artifacts = await Promise.all(REAL_ARTIFACT_NAMES.map((name) => deps.readBound(deps.safeRoot, `${directory}/${name}`)));
  const hashes = artifacts.map((bytes, index) => validRealArtifact(bytes, verification, index, artifacts, directory)
    ? deps.hashText(bytes) : fail("REAL_E2_INVALID"));
  if (JSON.stringify(hashes) !== JSON.stringify(verification.artifactHashes)) fail("REAL_E2_INVALID");
  const manifest = JSON.parse(artifacts[0]);
  const [source, digest] = manifest.sanitizedInputRef?.split("#sha256=") ?? [];
  const stage1 = `${directory.replace("/stage-2/real/E2", "/stage-1")}/eyeball/E1/reconciliation.json`;
  if (source !== stage1 || !digest || deps.hashText(await (deps.readStage1Source ?? deps.readBound)(deps.safeRoot, source)) !== digest) fail("REAL_E2_INVALID");
  const stage2 = directory.replace("/real/E2", "/automated/A2/comment-author-facts.json");
  const sourceRecord = `${stage1.slice(0, -"reconciliation.json".length)}source-records/${manifest.issueKey}.json`;
  const readSource = deps.readStage1Source ?? deps.readBound;
  const factsMatch = await promptEvidenceMatchesStage1Facts(manifest, await deps.readBound(deps.safeRoot, stage2),
    await readSource(deps.safeRoot, sourceRecord), await readSource(deps.safeRoot, stage1));
  if (!factsMatch) fail("REAL_E2_INVALID");
};
