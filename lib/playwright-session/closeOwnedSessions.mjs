// Close run-owned playwright-cli sessions by name. Never close-all / kill-all.
import { parseSessionList, sessionIsOpen } from './parseSessionList.mjs'

const BROWSERS_HEADING = /^### Browsers\b/m

export function ownedSessionNames(baseName, laneCount = 5) {
  const count = Number.isFinite(laneCount) ? Math.max(0, Math.floor(laneCount)) : 5
  const lanes = Array.from({ length: count }, (_, i) => `${baseName}-w${i + 1}`)
  return [baseName, ...lanes]
}

export function listIsUsable(listStatus, listStdout) {
  return (listStatus ?? 0) === 0 && BROWSERS_HEADING.test(String(listStdout ?? ''))
}

export function closeOwnedSessions({ baseName, listStdout, listStatus, exec, laneCount = 5 }) {
  const listed = resolveListed({ listStdout, listStatus, exec })
  const fallback = !listIsUsable(listed.status, listed.stdout)
  const toClose = fallback
    ? ownedSessionNames(baseName, laneCount)
    : ownedOpenNames(baseName, listed.stdout, laneCount)
  return closeEach(toClose, exec, fallback)
}

function resolveListed({ listStdout, listStatus, exec }) {
  if (listStdout !== undefined || listStatus !== undefined) {
    return { stdout: listStdout ?? '', status: listStatus ?? 0 }
  }
  const listed = exec('playwright-cli', ['list'])
  return { stdout: listed?.stdout ?? '', status: listed?.status ?? 0 }
}

function ownedOpenNames(baseName, stdout, laneCount) {
  const rows = parseSessionList(stdout)
  return ownedSessionNames(baseName, laneCount)
    .filter((name) => sessionIsOpen(rows, name))
}

function closeEach(names, exec, fallback) {
  for (const name of names) {
    exec('playwright-cli', [`-s=${name}`, 'close'])
  }
  return { closed: names, fallback }
}
