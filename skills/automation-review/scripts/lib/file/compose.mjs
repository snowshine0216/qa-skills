// What `run.sh file` sends and records (SPEC-actions F4), pure:
//   searchJql       an open ticket of the profile project labelled ai-discovered (one the bot could have filed; a
//                   person's ticket is never commented on, security L9) naming the TC id in its summary or description
//   pickExisting    the ticket a hit links to: the oldest (lowest number) of the keys found
//   reproSummary    the REPRO.md line a comment quotes: its "Actual" line, else its first line
//   commentBody     the one evidence comment on an existing ticket: the agent's note, the run date, the
//                   REPRO summary, the screenshot names and the run-folder evidence paths
//   descriptionBody a new ticket's description (markdown; jira-cli converts it): the ticket sections and an
//                   evidence section that names the TC id, so a later search finds this ticket
//   jiraLinkedEvent the jira-linked Outcome: settles the case acted on, the key in value.jira (Clarified in F3)
//   sessionRef      source.ref: the agent session that ran the verb, else 'run.sh file'
import { basename } from 'node:path'
import { API_VERSION } from '../../../../../lib/qa-review/index.mjs'
import { runtimeOf } from '../../../../../lib/run-receipt/session.mjs'
import { AI_LABEL } from '../handoff/policy.mjs'
import { JIRA_BROWSE } from '../render/actions.mjs'

const quoted = (text) => `"${String(text).replace(/[\\"]/g, (c) => `\\${c}`)}"`

export const searchJql = ({ project, tcId }) => {
  const phrase = quoted(quoted(tcId))
  return `project = ${quoted(project)} AND statusCategory != Done AND labels = ${quoted(AI_LABEL)} AND (summary ~ ${phrase} OR description ~ ${phrase})`
}

const keyNumber = (key) => Number(key.slice(key.lastIndexOf('-') + 1))

export const pickExisting = (keys) => keys.toSorted((a, b) => keyNumber(a) - keyNumber(b))[0] ?? null

const lineText = (line) => line.replace(/^[#>*\s-]+/, '').trim()

export const reproSummary = (text) => {
  const lines = String(text ?? '').split('\n').map(lineText).filter((l) => l !== '')
  return lines.find((l) => /^actual\b/i.test(l)) ?? lines[0] ?? null
}

const shotNames = (shots) => (shots.length > 0 ? shots.map((s) => basename(s)).join(', ') : 'none')
const evidencePaths = (evidence) => [evidence.repro, ...evidence.shots]

const runLine = ({ kase, where }) =>
  `automation-review ${where.reviewDate} (run ${where.runId}): hand check of ${kase.tcId} (${kase.job}) ended FAIL PRODUCT.`

const reproLine = (evidence) => (evidence.summary ? [`Repro: ${evidence.summary}`] : [])

export const commentBody = ({ ticket, kase, where, evidence }) => [
  ticket.comment.trim(),
  '',
  runLine({ kase, where }),
  ...reproLine(evidence),
  `Screenshots: ${shotNames(evidence.shots)}`,
  `Run folder evidence: ${evidencePaths(evidence).join(', ')}`,
].join('\n')

const section = (title, text) => ['', `## ${title}`, text.trim()]

export const descriptionBody = ({ ticket, kase, where, evidence }) => [
  ticket.description.trim(),
  ...section('Steps to reproduce', ticket.steps),
  ...section('Expected', ticket.expected),
  ...section('Actual', ticket.actual),
  ...section('Environment', ticket.environment),
  '',
  '## Evidence',
  `Test case: ${kase.tcId} (${kase.job})`,
  runLine({ kase, where }),
  ...reproLine(evidence),
  `Screenshots (attached): ${shotNames(evidence.shots)}`,
  `Run folder evidence: ${evidencePaths(evidence).join(', ')}`,
].join('\n')

export const jiraLinkedEvent = ({ kase, key, mode, commented, approval, evidence, observedAt, ref }) => ({
  apiVersion: API_VERSION, kind: 'Outcome', caseKey: kase.caseKey, settles: kase.caseId, event: 'jira-linked',
  value: { jira: key, url: `${JIRA_BROWSE}${key}`, mode, commented, approval, evidence: evidencePaths(evidence) },
  observedAt, source: { kind: 'areview-file', ref },
})

export const sessionRef = (env) => {
  const { runtime, sessionId } = runtimeOf(env)
  return sessionId ? `${runtime}:${sessionId}` : 'run.sh file'
}
