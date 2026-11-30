// PR records from `gh pr list|view --json` → PR facts. Pure. The body and the raw checks are read
// here and dropped: only keys, TC ids, the ai-qa/v1 summary and the head's CI verdict leave
// (firstCi.mjs replaces it with the first CI run's verdict).
// QAC- keys stay in `keys` (they link a PR to its TCs); settle never treats them as defects.
import { extractJiraKeys } from '../shared/jiraKeys.mjs'
import { extractTcIds } from '../shared/tcIds.mjs'
import { parseAiQaBlock } from './aiQa.mjs'
import { parseResultsBlock } from '../../../../../../lib/ai-qa/resultsBlock.mjs'
import { firstCiGreen } from './checks.mjs'

const STATES = new Set(['OPEN', 'CLOSED', 'MERGED'])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isDate = (value, optional) => (optional && value == null) || (typeof value === 'string' && ISO.test(value))
const isText = (value, optional) => (optional && value == null) || typeof value === 'string'

const CHECKS = [
  [(r) => Number.isInteger(r.number) && r.number > 0, 'BAD_NUMBER'],
  [(r) => STATES.has(r.state), 'BAD_STATE'],
  [(r) => isDate(r.createdAt, false), 'BAD_DATE:createdAt'],
  [(r) => isDate(r.mergedAt, true), 'BAD_DATE:mergedAt'],
  [(r) => isDate(r.closedAt, true), 'BAD_DATE:closedAt'],
  [(r) => isText(r.title, false), 'BAD_TEXT:title'],
  [(r) => isText(r.headRefName, false), 'BAD_TEXT:headRefName'],
  [(r) => isText(r.body, true), 'BAD_TEXT:body'],
  [(r) => r.statusCheckRollup == null || Array.isArray(r.statusCheckRollup), 'BAD_CHECKS'],]

export const validatePrRecord = (record) => {
  if (!isObject(record)) return { ok: false, reason: 'NOT_AN_OBJECT' }
  const failed = CHECKS.find(([holds]) => !holds(record))
  return failed ? { ok: false, reason: failed[1] } : { ok: true }
}

export const createdOnOrAfter = (cutoff) => (record) => record.createdAt.slice(0, 10) >= cutoff

const SHA256 = /^sha256:[0-9a-f]{64}$/
// The approved plan digest an ai-qa block names (qa-wdio-fix-jobs fix_plan.json approval), the exact PR ↔ run join.
const planDigestsOf = (body) => {
  const parsed = parseResultsBlock(body)
  const digest = parsed.state === 'valid' ? parsed.approval?.authorizationDigest : null
  return typeof digest === 'string' && SHA256.test(digest) ? [digest] : []
}

export const prFacts = (record, repo) => {
  const text = [record.title, record.body ?? '', record.headRefName].join('\n')
  const aiQa = parseAiQaBlock(record.body)
  return {
    repo, number: record.number, state: record.state,
    createdAt: record.createdAt, mergedAt: record.mergedAt ?? null, closedAt: record.closedAt ?? null,
    headRefName: record.headRefName,
    keys: extractJiraKeys(text),
    tcs: [...new Set([...extractTcIds(text), ...aiQa.tcs])],
    aiQa, planDigests: planDigestsOf(record.body),
    firstCiGreen: firstCiGreen(record.statusCheckRollup),
  }
}
