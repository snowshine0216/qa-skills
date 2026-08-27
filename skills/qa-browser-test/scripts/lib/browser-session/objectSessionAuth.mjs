import { deriveSessionName, objectSessionName, objectSessionNames } from './sessionName.mjs'
import { join } from 'node:path'
import { requireConfig } from '../../../../../lib/env.mjs'
import { closeAndVerifyGone } from './laneRecovery.mjs'
import { SESSION_OWNER_DIR } from './sessionOwnerDir.mjs'

export function buildObjectAuthPlan(runDir, laneCount, envInfo, laneNumbers) {
  const explicitLanes = Array.isArray(laneNumbers) && laneNumbers.length > 0 ? laneNumbers : null
  const targets = explicitLanes
    ? explicitLanes.map((lane) => ({ lane, session: objectSessionName(runDir, lane) }))
    : (laneCount === 1
        ? [{ lane: 1, session: deriveSessionName(runDir) }]
        : objectSessionNames(runDir, laneCount).map((session, index) => ({ lane: index + 1, session })))
  return targets.map(({ lane, session }) => ({
    lane,
    session,
    user: envInfo?.QA_LIBRARY_DEFAULT_USER,
    passVar: 'QA_LIBRARY_DEFAULT_PASS',
  }))
}

export async function authenticateObjectSessions({
  runDir, laneCount, laneNumbers, envInfo, authenticateSession, runCli,
  sessionOwnerDir = SESSION_OWNER_DIR,
}) {
  const authenticate = authenticateSession ?? (async (target) => {
    const { authenticateOneSession } = await import('./ensureLanesAuthed.mjs')
    return authenticateOneSession({
      target, appUrl: requireConfig(envInfo, 'QA_APP_URL'), envInfo,
      headless: envInfo.QA_BROWSER_HEADLESS !== 'false',
      configPath: envInfo.QA_BROWSER_PLAYWRIGHT_CONFIG || join(runDir, 'context', 'playwright.config.json'),
      sessionOwnerDir,
      ...(runCli ? { runCli } : {}),
    })
  })
  const results = []
  for (const target of buildObjectAuthPlan(runDir, laneCount, envInfo, laneNumbers)) {
    results.push(await authenticate(target))
  }
  const failed = results.filter((entry) => entry.status !== 'authed')
  if (failed.length > 0) {
    const error = new Error(`OBJECT_SESSION_AUTH_FAILED: ${failed.map((entry) => entry.session).join(', ')}`)
    error.code = 'OBJECT_SESSION_AUTH_FAILED'
    throw error
  }
  return results
}

export async function closeObjectSessions({
  runDir, laneCount, sessions: openedSessions, close = closeAndVerifyGone,
  sessionOwnerDir = SESSION_OWNER_DIR,
}) {
  const results = []
  const sessions = openedSessions ?? (laneCount === 1 ? [deriveSessionName(runDir)] : objectSessionNames(runDir, laneCount))
  for (const session of sessions) {
    const result = await close({ session, sessionOwnerDir })
    if (!result.ok || !result.gone) {
      const error = new Error(`SESSION_NOT_GONE: ${session} must be verified gone at Stage 5 completion`)
      error.code = 'SESSION_NOT_GONE'
      error.session = session
      throw error
    }
    results.push(result)
  }
  return results
}

export async function closeObjectSessionBeforeRetry({
  runDir, laneNumber, laneCount = 1, session: priorSession, close = closeAndVerifyGone,
  sessionOwnerDir = SESSION_OWNER_DIR,
}) {
  const session = priorSession ?? (laneCount === 1 ? deriveSessionName(runDir) : objectSessionName(runDir, laneNumber))
  const result = await close({ session, sessionOwnerDir })
  if (result.ok && result.gone) return result
  const error = new Error(`SESSION_NOT_GONE: ${session} must be verified gone before retry`)
  error.code = 'SESSION_NOT_GONE'
  error.session = session
  throw error
}
