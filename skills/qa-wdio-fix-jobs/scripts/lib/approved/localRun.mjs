// The local headless run of an approved-draft candidate (ADR 0055), pure:
//   localRunCommand  `HEADLESS=1 npm run regression -- --baseUrl=… --params.credentials.username=…
//                    --params.credentials.password= --tcList=…` from <worktree>/tests/wdio (the skill's plan
//                    template; the regression script runs with RETRY=0, so a pass is a pass without retry)
//   localGreen       WDIO exit 0 and `👉✅ [<id>]` for every TC, none `👉❌` / `👉🚫` / skipped (the rule of
//                    qa-wdio-author's local-green, kept here: the two skills share no scripts)
import { join } from 'node:path'

/** `text` with every occurrence of the password replaced by [redacted] (a run log, an argv echo); '' or none: unchanged. */
export const redactPassword = (text, password) => (password ? String(text ?? '').split(password).join('[redacted]') : String(text ?? ''))

// The password (credential store, SPEC D7) goes to the child's argv only; callers never log the command.
export const localRunCommand = ({ worktree, baseUrl, tester, caseIds, password = '' }) => ({
  cwd: join(worktree, 'tests', 'wdio'),
  argv: ['run', 'regression', '--', `--baseUrl=${baseUrl}`, `--params.credentials.username=${tester}`,
    `--params.credentials.password=${password}`, `--tcList=${caseIds.join(',')}`],
  env: { HEADLESS: '1' },
})

const SKIP = /\b(pending|excluded|skipped)\b/i
const RED_MARKS = Object.freeze(['👉❌', '👉🚫'])

const issueOf = (output, id) => {
  const prefix = `[${id}]`
  const lines = String(output ?? '').split(/\r?\n/).filter((line) => line.includes(prefix))
  const mark = RED_MARKS.find((m) => lines.some((line) => line.includes(m)))
  if (mark) return `${prefix} is ${mark}`
  if (lines.some((line) => SKIP.test(line))) return `${prefix} is skipped`
  return lines.some((line) => line.includes('👉✅')) ? null : `missing 👉✅ for ${prefix}`
}

/** @returns {{ green: boolean, reason: string }} */
export const localGreen = ({ exitCode, output, caseIds }) => {
  if (exitCode !== 0) return { green: false, reason: `WDIO exited ${exitCode}` }
  if (caseIds.length === 0) return { green: false, reason: 'no selected case ids' }
  const issues = caseIds.map((id) => issueOf(output, id)).filter(Boolean)
  return issues.length === 0 ? { green: true, reason: 'local-green' } : { green: false, reason: issues.join('; ') }
}
