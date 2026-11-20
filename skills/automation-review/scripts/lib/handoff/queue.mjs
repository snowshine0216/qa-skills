// handoff/QUEUE.md (SPEC-handoff "Packets"), pure: every packet of a run with its target, file,
// caseIds and gate state (ready, or what it waits for), in target order. `handoff status` prints it.
import { TARGETS } from './gate.mjs'

export const QUEUE_FILE = 'QUEUE.md'

const WAITING_TEXT = Object.freeze({
  'hand-product': () => 'a hand-confirmed FAIL PRODUCT verdict',
  'owner-approval': (target) => `Approval for ${target}`,
})

/** `ready` or `waiting for <what>`. */
export const gateStateText = (entry) => (entry.ready || entry.waitingFor.length === 0
  ? 'ready'
  : `waiting for ${entry.waitingFor.map((g) => WAITING_TEXT[g]?.(entry.target) ?? g).join(', ')}`)

const cell = (text) => String(text).replaceAll('|', '\\|')

const row = (e) => `| ${e.target} | ${e.target}/${e.slug}.md | ${e.caseIds.map((id) => `\`${cell(id)}\``).join(', ')} | ${gateStateText(e)} |`

const byTarget = (a, b) => TARGETS.indexOf(a.target) - TARGETS.indexOf(b.target)

const tableLines = (entries) => {
  if (entries.length === 0) return ['No packets: no case is eligible for a handoff.']
  const ready = entries.filter((e) => gateStateText(e) === 'ready').length
  return [
    `${entries.length} packets: ${ready} ready, ${entries.length - ready} waiting.`, '',
    '| Target | Packet | Cases | Gate |', '|---|---|---|---|',
    ...entries.toSorted(byTarget).map(row),
  ]
}

/** @param {string} runId @param {{ target, slug, caseIds, ready, waitingFor }[]} entries */
export const queueMarkdown = (runId, entries) => [
  `# Handoff queue — ${runId}`, '',
  'V1 writes packets only: nothing is sent, filed or fixed. qa-test packets feed hand-check; diagnose, fix and jira',
  'packets wait for the owner. An owner approval: run.sh approve --run <run folder> --case <caseId> --for diagnose|jira|hand-action|fix --note "<owner words>".',
  '',
  ...tableLines(entries),
].join('\n').concat('\n')
