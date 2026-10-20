// The `rca` collect source (T13-07, spec (e) step 6, ADR-0047). Only an approved RCA that Jira Bot has
// posted as a comment is collected: output/rca/<KEY>/rca.md plus its meta.json
// {issueKey, jiraCommentId, approvalRef, approvedAt} go to raw/rca/<KEY>/<jiraCommentId>/.
// One comment id is one immutable revision: the same bytes again are a no-op, different bytes are refused.
// Content safety is the existing customer-defect secret scan; customer names are not altered.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { redactRecord, redactText } from '../../../../customer-defect-triage/scripts/lib/redact-sensitive.mjs'

export const RCA_SOURCE = 'rca'
const FILES = ['rca.md', 'meta.json']
const COMMENT_ID = /^\d{1,20}$/
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/

class Refusal extends Error {}
const refuse = reason => { throw new Refusal(reason) }
const isText = value => typeof value === 'string' && value.trim() !== ''

function readMeta(runDir) {
  const path = join(runDir, 'meta.json')
  if (!existsSync(path)) refuse('meta.json is missing (only posted, approved RCAs are collected)')
  let meta
  try { meta = JSON.parse(readFileSync(path, 'utf8')) } catch { refuse('meta.json is not parseable JSON') }
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) refuse('meta.json must be a JSON object')
  return meta
}

function checkMeta(meta, runKey) {
  if (meta.issueKey !== runKey) refuse(`meta.json issueKey must be ${runKey}`)
  if (typeof meta.jiraCommentId !== 'string' || !COMMENT_ID.test(meta.jiraCommentId)) {
    refuse('meta.json jiraCommentId must be the posted Jira comment id (digits, as a string)')
  }
  if (!isText(meta.approvalRef)) refuse('meta.json approvalRef is required (the owner approval reference)')
  if (typeof meta.approvedAt !== 'string' || !INSTANT.test(meta.approvedAt) || !Number.isFinite(Date.parse(meta.approvedAt))) {
    refuse('meta.json approvedAt must be an ISO instant with a zone')
  }
}

function readRca(runDir) {
  const path = join(runDir, 'rca.md')
  if (!existsSync(path)) refuse('rca.md is missing')
  const text = readFileSync(path, 'utf8')
  if (!isText(text)) refuse('rca.md is empty')
  return text
}

function checkSecrets(text, meta) {
  if (redactText(text).findings.length > 0 || redactRecord(meta).quarantine.required) refuse('secret-scan-failed')
}

const sameBytes = (left, right) => readFileSync(left).equals(readFileSync(right))

// Files land in a sibling temp dir that is renamed into place, so a crash never leaves half a revision.
function writeRevision(runDir, destDir) {
  const staging = `${destDir}.collecting-${process.pid}`
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })
  for (const name of FILES) copyFileSync(join(runDir, name), join(staging, name))
  renameSync(staging, destDir)
  return FILES.map(name => join(destDir, name))
}

export function collectRca({ runDir, runKey, rawDir }) {
  const label = `${RCA_SOURCE}/${runKey}`
  try {
    const meta = readMeta(runDir)
    checkMeta(meta, runKey)
    checkSecrets(readRca(runDir), meta)
    const destDir = join(rawDir, RCA_SOURCE, runKey, meta.jiraCommentId)
    if (existsSync(destDir)) {
      if (FILES.every(name => existsSync(join(destDir, name)) && sameBytes(join(runDir, name), join(destDir, name)))) {
        return { collected: [], warnings: [`Already collected ${label}/${meta.jiraCommentId}; nothing changed`], refused: false }
      }
      refuse(`comment ${meta.jiraCommentId} was already collected with different content; it is never overwritten`)
    }
    mkdirSync(join(rawDir, RCA_SOURCE, runKey), { recursive: true })
    return { collected: writeRevision(runDir, destDir), warnings: [], refused: false }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return { collected: [], warnings: [`Refused ${label}: ${error.message}`], refused: true }
  }
}
