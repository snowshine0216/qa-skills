import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { isolatedGit } from "../approved/repoIsolation.mjs";

const execFile = promisify(execFileCallback);
// isolation (approved-draft, approved/repoIsolation.mjs): the recorded gitdir, no fsmonitor / hooks; none on the human path.
const git = async (cwd, args, isolation) => {
  const call = isolatedGit(isolation, args, process.env);
  return (
    await execFile("git", call.args, {
      cwd,
      env: call.env,
      encoding: "buffer",
      maxBuffer: 16 * 1024 * 1024,
    })
  ).stdout;
};

function parseNameStatus(bytes) {
  const fields = bytes.toString("utf8").split("\0");
  const changes = [];
  for (let index = 0; index < fields.length - 1;) {
    const status = fields[index++];
    const path = fields[index++];
    const action = status.startsWith("A")
      ? "create"
      : status.startsWith("D")
        ? "delete"
        : "modify";
    if (path) changes.push({ path, action });
  }
  return changes;
}

async function resolvedRevision(worktreePath, sourceRevision, isolation) {
  const bytes = await git(
    worktreePath,
    ["rev-parse", "--verify", `${sourceRevision}^{commit}`],
    isolation,
  );
  return bytes.toString("utf8").trim();
}

async function trackedChanges(worktreePath, sourceRevision, isolation) {
  const bytes = await git(
    worktreePath,
    ["diff", "--name-status", "-z", "--no-renames", sourceRevision, "--"],
    isolation,
  );
  return parseNameStatus(bytes);
}

async function untrackedChanges(worktreePath, isolation) {
  const bytes = await git(
    worktreePath,
    ["ls-files", "--others", "--exclude-standard", "-z", "--"],
    isolation,
  );
  return bytes
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((path) => ({ path, action: "create" }));
}

export async function readChangedPaths({
  worktreePath,
  sourceRevision,
  gitIsolation,
} = {}) {
  try {
    if (
      (await resolvedRevision(worktreePath, sourceRevision, gitIsolation)) !==
      sourceRevision
    ) {
      return {
        ok: false,
        errors: ["source_revision is not the resolved commit"],
        changes: [],
      };
    }
    const rows = [
      ...(await trackedChanges(worktreePath, sourceRevision, gitIsolation)),
      ...(await untrackedChanges(worktreePath, gitIsolation)),
    ];
    const changes = [
      ...new Map(rows.map((row) => [row.path, row])).values(),
    ].sort((a, b) => a.path.localeCompare(b.path));
    return { ok: true, errors: [], changes };
  } catch (error) {
    return {
      ok: false,
      errors: [`cannot inspect changed paths: ${error.message}`],
      changes: [],
    };
  }
}

export function changedOperationErrors(changes, declaredChanges) {
  const declared = new Map(
    declaredChanges.map((row) => [row.path, row.action]),
  );
  return changes.flatMap(({ path, action }) => {
    if (!declared.has(path))
      return [`changed path ${path} is not approved by fix_plan.json`];
    if (declared.get(path) !== action) {
      return [
        `changed path ${path} operation ${action} does not match approved ${declared.get(path)}`,
      ];
    }
    return [];
  });
}
