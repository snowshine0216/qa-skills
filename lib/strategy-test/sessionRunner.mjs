// lib/strategy-test/sessionRunner.mjs
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateRunId, resolveRunDir } from './runnerPaths.mjs'
import { seedRunState } from './runStateStore.mjs'
import { seedRunUsageFile, USAGE_INSTRUCTION } from './usageCapture.mjs'
import { runStrategyTestCostCli, writeTextAtomic } from './costRecordingCli.mjs'

const SILENT = { write() {} }
const STAGE_SESSION = 'strategy-test session'
const INBOX_PATH_REL = 'skills/strategy-test/drafts/inbox.md'
const USAGE_INSTRUCTION_FILE = 'usage_instruction.txt'

const EXIT_FOR_CODE = {
  INVALID_RUN_ID: 1,
  INPUT_FILE_UNREADABLE: 1,
  MALFORMED_JSON: 1,
  MISSING_REQUIRED_FIELD: 1,
  INVALID_DESTINATION: 1,
  MISSING_USAGE_KEY: 1,
  INVALID_USAGE_KEY: 1,
  RUN_DIR_EXISTS: 2,
  LEFTOVER_INBOX: 2,
  RUN_NOT_ACTIVE: 2,
  RUN_ALREADY_FINALIZED: 2,
  RUN_FINALIZE_FAILED: 2,
  DOC_CONFLICT: 2,
  TOPIC_GROWTH_CONFLICT: 2,
  RUN_STATE_CORRUPT: 3,
  FINALIZE_INCOMPLETE: 3,
}

export function exitCodeFor(code) {
  if (!code) return 0
  return EXIT_FOR_CODE[code] ?? 1
}

function runnerError(code, message, extra = {}) {
  const err = new Error(message)
  err.code = code
  Object.assign(err, extra)
  return err
}

async function dirIsNonEmpty(path) {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return true
    const { readdir } = await import('node:fs/promises')
    const entries = await readdir(path)
    return entries.length > 0
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

async function inboxHasContent(repoRoot) {
  try {
    const raw = await readFile(join(repoRoot, INBOX_PATH_REL), 'utf8')
    return raw.trim().length > 0
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function beginRun({ runId, runsRoot, repoRoot, now = () => new Date().toISOString() }) {
  const validId = validateRunId(runId)
  if (await inboxHasContent(repoRoot)) {
    throw runnerError('LEFTOVER_INBOX', `${INBOX_PATH_REL} is not empty`)
  }
  const runDir = resolveRunDir({ runId: validId, runsRoot })
  if (await dirIsNonEmpty(runDir)) {
    throw runnerError('RUN_DIR_EXISTS', `${runDir} already exists and is not empty`)
  }

  let createdRunDir = false
  try {
    await mkdir(runDir, { recursive: true })
    createdRunDir = true
    await seedRunState(runDir, { runId: validId })
    await seedRunUsageFile(runDir)
    await runStrategyTestCostCli(['init', runDir], { stdout: SILENT, stderr: SILENT })
    await runStrategyTestCostCli(['start', runDir, STAGE_SESSION], { stdout: SILENT, stderr: SILENT, now })
    await writeTextAtomic(join(runDir, USAGE_INSTRUCTION_FILE), USAGE_INSTRUCTION)
    return {
      runId: validId,
      runDir,
      usageInstruction: USAGE_INSTRUCTION,
      usageInstructionPath: join(runDir, USAGE_INSTRUCTION_FILE),
      usageRequested: true,
    }
  } catch (error) {
    if (createdRunDir) {
      try { await rm(runDir, { recursive: true, force: true }) }
      catch { error.cleanup_failed = true }
    }
    throw error
  }
}
