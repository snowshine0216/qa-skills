import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { driveAuthor } from '../../../lib/author/driveAuthor.mjs'
import { defaultTask } from '../../../lib/pipeline/runState.mjs'

export const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'

export function envFor(fixture) {
  return Object.freeze({
    VITEST: 'true',
    WEB_DOSSIER_ROOT: fixture.originRoot,
    QA_WDIO_WORKTREE: fixture.worktreePath,
  })
}

function listFiles(dir, prefix) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = `${prefix}/${entry.name}`
    return entry.isDirectory() ? listFiles(join(dir, entry.name), rel) : [rel]
  })
}

export function listWdioFiles(worktreePath) {
  return listFiles(join(worktreePath, 'tests/wdio'), 'tests/wdio')
}

export function isTempCheckout(path) {
  return path !== LIVE_WEB_DOSSIER && !String(path).startsWith(`${LIVE_WEB_DOSSIER}/`)
}

export function makeAuthorRun({ fixture, runDir, feature, runId }) {
  let task = defaultTask(feature, {}, { runId })
  const save = async (next) => {
    task = next
  }
  return {
    get task() { return task },
    save,
    drive: (current = task) => driveAuthor({
      runDir,
      runId,
      parsed: { feature },
      task: current,
      save,
      env: envFor(fixture),
    }),
  }
}
