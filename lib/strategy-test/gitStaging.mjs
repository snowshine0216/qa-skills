// lib/strategy-test/gitStaging.mjs
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)

function gitError(code, { stderr = '', status, command }) {
  const err = new Error(`${command}: ${stderr}`)
  err.code = code
  err.stderr = stderr
  err.status = status
  err.command = command
  return err
}

async function runGit({ cwd, args }) {
  try {
    const { stdout } = await execFileP('git', args, { cwd, maxBuffer: 10 * 1024 * 1024 })
    return stdout
  } catch (error) {
    throw gitError('GIT_COMMAND_FAILED', {
      stderr: error.stderr?.toString() ?? '',
      status: error.code,
      command: `git ${args.join(' ')}`,
    })
  }
}

function parsePorcelainLine(line) {
  if (!line || line.length < 4) return null
  const xy = line.slice(0, 2)
  const rest = line.slice(3).trim()
  // Rename lines: "R  old -> new" — return the destination path for conflict detection.
  // Slashes are already blocked by validateRunId, so ' -> ' only appears in rename output.
  const arrowIdx = rest.indexOf(' -> ')
  const path = arrowIdx !== -1 ? rest.slice(arrowIdx + 4).trim() : rest
  return { xy, path }
}

export async function preexistingModifiedFiles({ cwd }) {
  const stdout = await runGit({
    cwd,
    args: ['status', '--porcelain', '--untracked-files=all', '--', 'skills/strategy-test'],
  })
  const paths = []
  for (const line of stdout.split('\n')) {
    const parsed = parsePorcelainLine(line)
    if (parsed?.path) paths.push(parsed.path)
  }
  return paths.sort()
}

export async function stageFile({ cwd, path }) {
  await runGit({ cwd, args: ['add', '--', path] })
}

export async function stageDeletion({ cwd, path }) {
  await runGit({ cwd, args: ['rm', '--', path] })
}
