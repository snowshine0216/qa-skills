import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);
const git = async (cwd, args) =>
  (
    await execFile("git", args, {
      cwd,
      encoding: "buffer",
      maxBuffer: 16 * 1024 * 1024,
    })
  ).stdout;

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

async function resolvedRevision(worktreePath, sourceRevision) {
  const bytes = await git(worktreePath, [
    "rev-parse",
    "--verify",
    `${sourceRevision}^{commit}`,
  ]);
  return bytes.toString("utf8").trim();
}

async function trackedChanges(worktreePath, sourceRevision) {
  const bytes = await git(worktreePath, [
    "diff",
    "--name-status",
    "-z",
    "--no-renames",
    sourceRevision,
    "--",
  ]);
  return parseNameStatus(bytes);
}

async function untrackedChanges(worktreePath) {
  const bytes = await git(worktreePath, [
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
  ]);
  return bytes
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((path) => ({ path, action: "create" }));
}

export async function readChangedPaths({ worktreePath, sourceRevision } = {}) {
  try {
    if (
      (await resolvedRevision(worktreePath, sourceRevision)) !== sourceRevision
    ) {
      return {
        ok: false,
        errors: ["source_revision is not the resolved commit"],
        changes: [],
      };
    }
    const rows = [
      ...(await trackedChanges(worktreePath, sourceRevision)),
      ...(await untrackedChanges(worktreePath)),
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
