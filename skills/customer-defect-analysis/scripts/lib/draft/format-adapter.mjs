import { inlineClaimText } from './inline-claim-text.mjs'

// Pure presentation adapter. Evidence and mode decisions remain in their sidecars.
const LEGACY = Object.freeze({
  summary: 'Investigation result', environment: 'Environment and fixture',
  steps: 'Detailed reproduction steps', decision: 'In-house reproduction decision',
  code: 'Code-path findings', assessment: 'Regression assessment',
  ownership: 'Recommended ownership', next: 'Recommended next engineering checks',
  deployment: 'Deployment lineage',
})
const COMPACT = Object.freeze({
  environment: 'Environment', steps: 'Steps to reproduce', decision: 'In-house reproduction decision',
  results: 'Actual vs. expected result', code: 'Code-path finding',
  assessment: 'Assessment and next action', ownership: 'Assessment and next action',
  next: 'Assessment and next action', deployment: 'Environment',
})
export const COMPACT_REPRODUCED_HEADINGS = Object.freeze([
  COMPACT.environment, COMPACT.steps, COMPACT.results, COMPACT.code, COMPACT.assessment,
])
export const COMPACT_ARTIFACT_HEADINGS = Object.freeze([
  COMPACT.environment, COMPACT.decision, COMPACT.results, COMPACT.assessment,
])
export function visibleProse(value) {
  return String(value ?? '').replace(/<!--[\s\S]*?-->/g, '').trim()
}
function blocks(markdown) {
  const lines = String(markdown ?? '').trim().split(/\r?\n/)
  const starts = lines.flatMap((line, index) => {
    const match = line.match(/^(#{1,3}) (.+)$/)
    return match ? [{ level: match[1].length, title: match[2].trim(), index }] : []
  })
  return starts.map((start, index) => ({ ...start,
    body: lines.slice(start.index + 1, starts[index + 1]?.index ?? lines.length).join('\n').trim(),
  }))
}
export function commentFormat(markdown) {
  const parsed = blocks(markdown)
  const legacy = parsed.length === 0 || parsed.some(({ title }) => Object.values(LEGACY)
    .filter((name) => name !== LEGACY.decision).includes(title))
  const format = legacy ? 'legacy' : 'compact'
  const names = format === 'compact' ? COMPACT : LEGACY
  const body = (name) => {
    const matches = parsed.filter(({ title }) => title === names[name])
    if (matches.length !== 1) return ''
    if (format === 'compact') return visibleProse(matches[0].body)
    const lines = String(markdown ?? '').split(/\r?\n/)
    const start = lines.findIndex((line) => line.trim() === `${'#'.repeat(matches[0].level)} ${names[name]}`)
    const relativeEnd = lines.slice(start + 1).findIndex((line) => /^#{2,3} /.test(line))
    return lines.slice(start + 1, relativeEnd < 0 ? lines.length : start + 1 + relativeEnd).join('\n').trim()
  }
  return { format, blocks: parsed, body,
    summary: format === 'compact' ? visibleProse(parsed[0]?.body) : body('summary'),
    mode: body('decision') ? 'artifact-only' : 'reproduce-and-diagnose',
  }
}
function substantive(body) {
  return visibleProse(body).replace(/[*_`\s]/g, '').length >= 16
}
function labeledResult(body, label) {
  return new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:\\*\\*)?${label}:(?:\\*\\*)?\\s*\\S[^\\n]{8,}`, 'i').test(body)
}
function artifactReproductionConsistent(view) {
  const decision = view.body('decision').replace(/[*_`]/g, '')
  const reason = /\bskipped\s+(?:because(?:\s+of)?|due\s+to|for|since|as)\s+([^.!?;\n]+)/i.exec(decision)?.[1]
  if (!reason || reason.trim().split(/\s+/).length < 2 || reason.replace(/\W/g, '').length < 8) return false
  const prose = [view.summary, ...view.blocks.slice(1).map(({ body }) => visibleProse(body))].join('\n')
  const qualified = prose.replace(/[*_`]/g, '')
    .replace(/\b(?:not|never)\s+(?:yet\s+)?reproduced\b/gi, '')
    .replace(/\b(?:previously\s+)?customer[- ]reported\s+(?:as\s+)?reproduced\b/gi, '')
    .replace(/\breproduced\s+by\s+(?:the\s+)?customer\b/gi, '')
  return !/\breproduced\b/i.test(qualified)
}
export function compactMeetsContract(markdown, mode) {
  const view = commentFormat(markdown)
  if (view.format !== 'compact' || view.mode !== mode) return false
  const [title, ...sections] = view.blocks
  if (!title || title.level > 2 || !substantive(title.body)) return false
  if (sections.some(({ level, body }) => level !== 3 || !substantive(body))) return false
  const names = sections.map(({ title }) => title)
  const required = mode === 'artifact-only' ? COMPACT_ARTIFACT_HEADINGS : COMPACT_REPRODUCED_HEADINGS
  const expected = names.includes(COMPACT.code)
    ? [...required.filter((name) => name !== COMPACT.code).slice(0, 3), COMPACT.code, COMPACT.assessment]
    : required.filter((name) => name !== COMPACT.code)
  const actual = names.at(-1) === 'Screenshots' ? names.slice(0, -1) : names
  if (JSON.stringify(actual) !== JSON.stringify(expected)) return false
  const result = view.body('results'), assessment = view.body('assessment')
  return labeledResult(result, 'Actual') && labeledResult(result, 'Expected')
    && /\b(?:not a proven regression|suspected regression|proven regression)\b/i.test(inlineClaimText(view.summary))
    && /\b(?:unverified|not (?:yet )?(?:verified|established|checked)|unknown|no equivalent|limited|remain\w*|needs? confirmation)\b/i.test(assessment)
    && /(?:^|\n)\s*1\.\s+\S.{8,}/.test(assessment)
    && (mode === 'artifact-only'
      ? artifactReproductionConsistent(view)
      : /(?:^|\n)\s*1\.\s+\S.{8,}/.test(view.body('steps')))
}
export function credentialCommentErrors(markdown) {
  const fields = /\b(?:password|passwd|pwd|(?:access[_ -]?|auth[_ -]?|api[_ -]?)?token|(?:api|private|secret)[_ -]?key|(?:client[_ -]?)?secret|authorization|cookies?)\b[\s*`"']*[:=|]/i
  const urls = /https?:\/\/[^\s/]+:[^\s/@]+@|[?&](?:token|password|api_key|secret)=/i
  return fields.test(String(markdown)) || urls.test(String(markdown))
    ? ['Jira comment must not contain credential-bearing fields or URLs'] : []
}
