// The "Ready cases" block of the session C prompt (scheduled/prompts/session-c.md, SPEC-actions F4), pure:
// per ready case (schedule due fileReady) the files the agent reads, the ticket file it writes and the
// exact run.sh file command it runs (quoted only when a path or id needs it).
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'

const RUN_SH = 'bash skills/automation-review/scripts/run.sh'
const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

export const fileCommandLine = (e) => `${RUN_SH} file --run ${shellQuote(e.runDir)} --case ${shellQuote(e.caseId)}`

const evidenceLine = (e) => (e.evidence
  ? `   - hand evidence: \`${join(e.runDir, e.evidence)}\` and the \`attempt-<n>.png\` screenshots in the same folder`
  : '   - hand evidence: none in this run (run.sh file records the case as failed)')

const item = (slugOf) => (e, i) => [
  `${i + 1}. \`${e.caseId}\` (${e.tcId}), run folder \`${e.runDir}\``,
  `   - jira packet: \`${join(e.runDir, 'handoff', 'jira', `${slugOf(e.caseId)}.json`)}\``,
  evidenceLine(e),
  `   - ticket file to write: \`${join(e.runDir, 'handoff', 'jira', `${slugOf(e.caseId)}.ticket.json`)}\``,
  `   - then run: \`${fileCommandLine(e)}\``,
].join('\n')

/** entries: schedule due fileReady, newest run first. */
export const readyBlock = (entries, slugOf = slug) =>
  (entries.length === 0 ? 'Ready cases: none.' : entries.map(item(slugOf)).join('\n'))
