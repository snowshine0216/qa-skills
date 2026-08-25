import { parseSessionList, sessionIsOpen } from '../../../../../lib/playwright-session/parseSessionList.mjs'
import { openArgsWithConfig } from './browserLaunchConfig.mjs'

const failed = (reason) => ({ ok: false, reason })

async function listedSessions(runCli) {
  const result = await runCli(['list'])
  if (result?.code !== 0) return failed('session list failed')
  return { ok: true, rows: parseSessionList(result.stdout) }
}

async function closeAndVerify(session, runCli) {
  const closed = await runCli([`-s=${session}`, 'close'])
  const listed = await listedSessions(runCli)
  if (closed?.code !== 0) return failed('session close failed')
  if (!listed.ok) return listed
  if (sessionIsOpen(listed.rows, session)) return failed('session remained open after close')
  return { ok: true }
}

export async function prepareSessionTransition({
  session, configPath, headed, requireCredentialLogin, runCli,
}) {
  const listed = await listedSessions(runCli)
  if (!listed.ok) return listed
  const wasOpen = sessionIsOpen(listed.rows, session)
  if (wasOpen && requireCredentialLogin) {
    const reset = await closeAndVerify(session, runCli)
    if (!reset.ok) return reset
  }
  if (!wasOpen || requireCredentialLogin) {
    const opened = await runCli(openArgsWithConfig({ session, configPath, headed }))
    if (opened?.code !== 0) return failed('session open failed')
  }
  return { ok: true }
}
