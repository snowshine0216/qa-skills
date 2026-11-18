// Job-level NOT ASSESSED case (`<job>#job`): the console is unreadable, yields no
// TC, or a spec failed with no TC list (worker crash). The reasons go into the
// unresolved Fields; the decision is left to the rule engine (T6). Pure.
import { jobLevelTcId, resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { assembleCase, specFields } from './caseBase.mjs'
import { excerptOf, redactConsoleText } from './excerpt.mjs'
import { signatureOf } from './signature.mjs'
import { consoleSource } from './parse/lines.mjs'

const CRASH_CONTEXT_LINES = 30
const TAIL_LINES = 40
const REASON_MAX = 300

// Reasons are produced text: no angle brackets (placeholder rule), no secrets.
const cleanReason = (text) => redactConsoleText(String(text)).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, REASON_MAX)

export const unreadableReason = (error) => cleanReason(`console unreadable: ${error ?? 'empty console'}`)
export const NO_TC_REASON = 'console has no failed TC list'
export const crashReason = (spec) => cleanReason(`spec ${spec} FAILED in chrome with no TC list (worker crash?)`)
export const multijobReason = ({ children, triggerFailures }) =>
  cleanReason([
    `MultiJob parent: failed children ${children.map((c) => `${c.job} #${c.number}`).join(', ') || 'none'}`,
    ...triggerFailures.map((t) => `trigger failure at console:L${t.line}`),
  ].join('; '))
export const unexpandedReason = (tokens) => cleanReason(`TC tokens not expandable to full ids: ${tokens.join(', ')}`)

const specField = (crashed, reason) =>
  crashed.length === 1 ? resolved(crashed[0].spec, consoleSource(crashed[0].line)) : unresolved(reason)

const excerptFor = (text, crashed) => {
  if (typeof text !== 'string') return ''
  if (crashed.length > 0) return excerptOf(text, Math.max(1, crashed[0].line - CRASH_CONTEXT_LINES), crashed[0].line)
  const total = text.split(/\r?\n/).length
  return excerptOf(text, Math.max(1, total - TAIL_LINES + 1), total)
}

/** @param {{ raw, context, build, env, reasons: string[], crashed: { spec, line }[] }} input */
export const jobLevelCase = ({ raw, context, build, env, reasons, crashed = [] }) => {
  const reason = reasons.join('; ')
  return assembleCase({
    raw,
    context,
    tcId: jobLevelTcId(raw.job),
    build,
    env,
    spec: specFields(reason),
    title: unresolved(reason),
    specPath: specField(crashed, reason),
    excerpt: excerptFor(raw.consoleText, crashed),
    attempts: [],
    signature: signatureOf(reason),
  })
}
