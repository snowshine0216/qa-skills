import { constants, lstat, open, readdir, realpath } from "node:fs/promises";
import { closeSync, constants as syncConstants, fstatSync, lstatSync as lstatSystem, openSync,
  readFileSync, realpathSync as realpathSystem } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, relative, resolve, sep } from "node:path";
import { sha256 } from "../sha256.mjs";
import { text } from "./contract.mjs";
import { fail } from "./registry.mjs";
export { trustedGitEnvironment, verifyExternalAuthority } from "./authority.mjs";
export { validAxeScan, validRealArtifact, validStage6Specs } from "./stage6.mjs";
import { trustedGitEnvironment } from "./authority.mjs";
const SYSTEM_GIT = "/usr/bin/git", SYSTEM_PYTHON = "/usr/bin/python3";
const PUBLISHER_PATH = "skills/customer-defect-triage/scripts/lib/stageTrust/publisher.py";
const trustedBinary = (path) => {
  const info = lstatSystem(path);
  const invalid = realpathSystem(path) !== path || !info.isFile() || info.isSymbolicLink()
    || info.uid !== 0 || !(info.mode & 0o111) || info.mode & 0o022;
  for (let parent = dirname(path); !invalid; parent = dirname(parent)) {
    const ancestor = lstatSystem(parent);
    if (!ancestor.isDirectory() || ancestor.isSymbolicLink() || ancestor.uid !== 0 || ancestor.mode & 0o022) fail("UNTRUSTED_SYSTEM_BINARY");
    if (parent === dirname(parent)) break;
  }
  if (invalid) fail("UNTRUSTED_SYSTEM_BINARY");
  return path;
};
export const runTrustedGit = (root, args, trim = true) => {
  const output = execFileSync(trustedBinary(SYSTEM_GIT), ["--no-replace-objects", ...args], {
    cwd: root, env: trustedGitEnvironment(), encoding: "utf8", timeout: 10_000,
  });
  return trim ? output.trim() : output;
};
const owner = (info) => typeof process.getuid !== "function" || info.uid === process.getuid();
const privateFile = (info, mode = 0o400) => info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && owner(info) && (info.mode & 0o777) === mode;
const sameInode = (left, right) => left.dev === right.dev && left.ino === right.ino;
const safeDirectory = (info) => info.isDirectory() && !info.isSymbolicLink() && owner(info) && !(info.mode & 0o022);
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
const mutableAncestors = async (root) => {
  const paths = [];
  for (let current = root; ; current = dirname(current)) {
    if (!owner(await lstat(current))) return paths.length ? paths : [root];
    paths.unshift(current);
    if (current === dirname(current)) return paths;
  }
};
const safeComponents = async (root, target) => {
  if (!inside(root, target)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  if ((await lstat(root)).isSymbolicLink() || (await rootHasSymlink(root))) fail("SYMLINKED_BOUND_PATH");
  const canonicalRoot = await realpath(root);
  const paths = await mutableAncestors(canonicalRoot);
  for (const part of relative(resolve(root), resolve(target)).split(sep).filter(Boolean)) paths.push(join(paths.at(-1), part));
  const snapshot = await Promise.all(paths.map(async (path) => ({ path, info: await lstat(path),
    ambient: /^\/(?:private\/)?var\/folders\/[^/]+\/[^/]+\/T$/.test(path) })));
  if (snapshot.some(({ info }) => info.isSymbolicLink())) fail("SYMLINKED_BOUND_PATH");
  if (snapshot.filter(({ info }) => info.isDirectory()).some(({ info }) => !safeDirectory(info))) fail("UNPROTECTED_BOUND_ANCESTOR");
  return snapshot;
};
const sameSafe = (current, previous, ambient) => sameInode(current, previous) && !current.isSymbolicLink()
  && (previous.isDirectory() ? safeDirectory(current) && current.mode === previous.mode && current.uid === previous.uid
    && current.nlink === previous.nlink && (ambient || current.size === previous.size
      && current.mtimeMs === previous.mtimeMs && current.ctimeMs === previous.ctimeMs)
    : stableFile(current, previous));
const stableComponents = async (prior) => {
  if ((await Promise.all(prior.map(async ({ path }) => lstat(path))))
    .some((info, index) => !sameSafe(info, prior[index].info, prior[index].ambient))) fail("BOUND_ANCESTOR_RACED");
};
const stableFile = (left, right) => sameInode(left, right) && left.isFile() === right.isFile()
  && left.isSymbolicLink() === right.isSymbolicLink() && left.nlink === right.nlink && left.mode === right.mode
  && left.uid === right.uid && left.gid === right.gid && left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs;
const metadata = (info, type) => ({ [type]: info[type](), isSymbolicLink: info.isSymbolicLink(), nlink: info.nlink, mode: info.mode, uid: info.uid });
const publisherSource = (repositoryRoot, selectedCommit) => {
  const descriptor = openSync(join(repositoryRoot, PUBLISHER_PATH), syncConstants.O_RDONLY | syncConstants.O_NOFOLLOW);
  try {
    const before = fstatSync(descriptor), source = readFileSync(descriptor, "utf8"), after = fstatSync(descriptor);
    const committed = runTrustedGit(repositoryRoot, ["show", `${selectedCommit}:${PUBLISHER_PATH}`], false);
    if (!stableFile(before, after) || !privateFile(after, 0o644) || source !== committed) fail("UNTRUSTED_PUBLISHER");
    return source;
  } finally { closeSync(descriptor); }
};
const safePackage = async (directory, documents, prior, final, safeRoot, repositoryRoot, selectedCommit) => {
  if (!inside(safeRoot, directory)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const snapshot = await safeComponents(safeRoot, safeRoot), root = snapshot.at(-1).info;
  const payload = { root: resolve(safeRoot), rootIdentity: [root.dev, root.ino], parts: relative(resolve(safeRoot), resolve(directory)).split(sep)
    .filter(Boolean), documents: Object.entries(documents).map(([name, value]) => [name, text(value)]), prior, final };
  try {
    execFileSync(trustedBinary(SYSTEM_PYTHON), ["-I", "-S", "-c", publisherSource(repositoryRoot, selectedCommit)], {
      input: JSON.stringify(payload), encoding: "utf8",
      env: { LANG: "C", LC_ALL: "C", PATH: "/usr/bin:/bin" }, stdio: ["pipe", "pipe", "pipe"], timeout: 10_000 });
  } catch { fail("TRANSITION_WRITE_UNSAFE"); }
};
const writePackage = (directory, documents, prior, final, safeRoot, repositoryRoot, selectedCommit) =>
  safePackage(directory, documents, prior, final, safeRoot ?? directory, repositoryRoot, selectedCommit);
const readNoFollow = async (path, afterRead) => {
  const before = await lstat(path);
  if (before.isSymbolicLink()) fail("SYMLINKED_BOUND_PATH");
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const pinned = await handle.stat();
    if (!stableFile(before, pinned)) fail("BOUND_ARTIFACT_RACED");
    const bytes = await handle.readFile({ encoding: "utf8" });
    await afterRead?.();
    const info = await handle.stat();
    if (!stableFile(pinned, info)) fail("BOUND_ARTIFACT_RACED");
    return { bytes, info };
  } finally {
    await handle.close();
  }
};
const readDocument = async (directory, name) => {
  const snapshot = await safeComponents(directory, join(directory, name));
  const { bytes, info } = await readNoFollow(join(directory, name));
  await stableComponents(snapshot);
  if (!privateFile(info)) fail("TRANSITION_FILE_UNPROTECTED");
  return { text: bytes, value: JSON.parse(bytes) };
};
const assertProtectedFile = async (directory, name, mode = 0o400) =>
  privateFile(await lstat(join(directory, name)), mode) ? undefined : fail("TRANSITION_FILE_UNPROTECTED");
const readBound = async (root, path, afterRead) => {
  const snapshot = await safeComponents(root, path);
  const { bytes, info } = await readNoFollow(path, afterRead);
  await stableComponents(snapshot);
  if (!privateFile(info)) fail("BOUND_ARTIFACT_UNPROTECTED");
  return bytes;
};
const readRepositoryBound = (repositoryRoot, afterRead, modes = [0o644]) => async (path) => {
  const target = join(repositoryRoot, path);
  const snapshot = await safeComponents(repositoryRoot, target);
  const { bytes, info } = await readNoFollow(target, afterRead);
  await stableComponents(snapshot);
  if (!modes.some((mode) => privateFile(info, mode))) fail("REPOSITORY_ARTIFACT_UNPROTECTED");
  return bytes;
};
const readStage1Source = async (root, path, afterRead) => {
  const snapshot = await safeComponents(root, path), { bytes, info } = await readNoFollow(path, afterRead);
  await stableComponents(snapshot);
  if (!privateFile(info) && !privateFile(info, 0o644)) fail("STAGE1_SOURCE_UNPROTECTED");
  return bytes;
};
const manifestFiles = async (root, directory = root) => {
  const snapshot = await safeComponents(root, directory);
  const children = await Promise.all((await readdir(directory, { withFileTypes: true })).map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) fail("RELOCATED_ARTIFACT_TREE_INVALID");
    if (entry.isDirectory()) return manifestFiles(root, path);
    if (!entry.isFile()) fail("RELOCATED_ARTIFACT_TREE_INVALID");
    return { files: [relative(root, path)], snapshot: [{ path, info: await lstat(path) }] };
  }));
  const result = { files: children.flatMap((child) => child.files), snapshot: [...snapshot, ...children.flatMap((child) => child.snapshot)] };
  await stableComponents(result.snapshot);
  return result;
};
export const createStageTrustFs = (repositoryRoot = process.cwd(), { afterReadNoFollow } = {}) => ({
  listFiles: (directory) => readdir(directory),
  readDocument,
  assertSafePath: safeComponents,
  assertProtectedFile,
  fileMetadata: async (directory, name) => metadata(await lstat(join(directory, name)), "isFile"),
  directoryMetadata: async (directory) => metadata(await lstat(directory), "isDirectory"),
  commitParent: async (commit) => runTrustedGit(repositoryRoot, ["rev-parse", `${commit}^`]),
  commitParents: async (commit) => runTrustedGit(repositoryRoot, ["rev-list", "--parents", "-n", "1", commit]).split(" ").slice(1),
  commitTree: async (commit) => runTrustedGit(repositoryRoot, ["rev-parse", `${commit}^{tree}`]),
  currentHead: async () => runTrustedGit(repositoryRoot, ["rev-parse", "HEAD"]),
  commitMessage: async (commit) => runTrustedGit(repositoryRoot, ["log", "-1", "--format=%B", commit]),
  changedPaths: async (commit) => runTrustedGit(repositoryRoot,
    ["diff-tree", "--no-commit-id", "--name-only", "-r", `${commit}^`, commit]).split("\n").filter(Boolean),
  changedPathsRange: async (baseline, successor) => runTrustedGit(repositoryRoot,
    ["diff", "--name-only", baseline, successor]).split("\n").filter(Boolean),
  entryAtCommit: async (commit, path) => {
    const match = /^(\d+) (\w+) ([a-f0-9]{40})\t/.exec(runTrustedGit(repositoryRoot, ["ls-tree", commit, "--", path]));
    return match ? { mode: match[1], type: match[2], oid: match[3] } : null;
  },
  textAtCommit: async (commit, path) => runTrustedGit(repositoryRoot, ["show", `${commit}:${path}`], false),
  isFirstParentAncestor: async (ancestor, head) => runTrustedGit(repositoryRoot, ["rev-list", "--first-parent", head]).split("\n").includes(ancestor),
  worktreeStatus: async () => runTrustedGit(repositoryRoot, ["status", "--porcelain"]),
  hashText: sha256, readRepositoryBound: readRepositoryBound(repositoryRoot, afterReadNoFollow),
  verifyRepositoryFiles: async (commit, paths) => {
    for (const path of paths)
      if ((await readRepositoryBound(repositoryRoot, afterReadNoFollow, [0o644, 0o755])(path))
        !== await runTrustedGit(repositoryRoot, ["show", `${commit}:${path}`], false))
        fail("WORKTREE_BLOB_MISMATCH");
  },
  writePackage: (directory, documents, prior = [], final = false, safeRoot = null, selectedCommit = null) =>
    writePackage(directory, documents, prior, final, safeRoot, repositoryRoot, selectedCommit),
  readStage1Source: (root, path) => readStage1Source(root, path, afterReadNoFollow),
  listBoundFiles: (root) => manifestFiles(root),
  validateBoundSnapshot: stableComponents,
  readBound: (root, path) => readBound(root, path, afterReadNoFollow),
  canonicalDirectory: (actual, expected) => resolve(actual) === resolve(expected), dirname,
});
