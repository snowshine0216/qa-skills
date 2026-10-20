// The `rca` collect source (T13-07, spec (e) step 6, ADR-0047, amendment R4). Only an approved RCA that
// Jira Bot has posted as a comment is collected: output/rca/<KEY>/rca.md plus its meta.json
// {issueKey, jiraCommentId, approvalRef, approvedAt} go to raw/rca/<KEY>/<jiraCommentId>/.
// One comment id is one immutable revision: the same bytes again are a no-op, different bytes are refused.
// Content safety is the customer-defect secret scan plus the secret shapes it misses; customer names are
// not altered (R4 G2). Symlinks are refused and the bytes written are the bytes that were checked.
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { redactRecord, redactText } from '../../../../customer-defect-triage/scripts/lib/redact-sensitive.mjs'

export const RCA_SOURCE = 'rca'
const META_KEYS = ['issueKey', 'jiraCommentId', 'approvalRef', 'approvedAt']
const COMMENT_ID = /^[1-9]\d{0,19}$/
const INSTANT = /^(\d{4})-(\d\d)-(\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/
const MISSING = {
  'meta.json': 'meta.json is missing (only posted, approved RCAs are collected)',
  'rca.md': 'rca.md is missing',
}

// Secret shapes the customer-defect scan misses (review N1). Checked over the raw text of both files, so
// meta.json values are covered too.
const PASSWORD_KEY = 'password|passwd|pwd'
const SECRET_SHAPES = [
  /(?:^|[^A-Za-z0-9])(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|xox[abprs]-)[A-Za-z0-9_-]{12,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/,
  /[a-z][a-z0-9+.-]*:\/\/[^/\s?#@:]+:[^/\s?#@]+@/i,
  new RegExp(`(?:${PASSWORD_KEY})["']?\\s*[:=]\\s*\\S+`, 'i'),
  new RegExp(`--[\\w.-]*(?:${PASSWORD_KEY})\\s+\\S+`, 'i'),
]

class Refusal extends Error {}
const refuse = reason => { throw new Refusal(reason) }
const isText = value => typeof value === 'string' && value.trim() !== ''
const isSymlink = path => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true

// Reads one contract file through a descriptor that refuses a symlink, so the bytes checked are the bytes kept.
function readContractFile(runDir, name) {
  let fd
  try {
    fd = openSync(join(runDir, name), constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch (error) {
    if (error.code === 'ENOENT') refuse(MISSING[name])
    if (error.code === 'ELOOP') refuse(`${name} is a symlink; only regular files are collected`)
    throw error
  }
  try {
    if (!fstatSync(fd).isFile()) refuse(`${name} is not a regular file`)
    return readFileSync(fd)
  } finally {
    closeSync(fd)
  }
}

function parseMeta(bytes) {
  let meta
  try { meta = JSON.parse(bytes.toString('utf8')) } catch { refuse('meta.json is not parseable JSON') }
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) refuse('meta.json must be a JSON object')
  return meta
}

const isCalendarDate = ([year, month, day]) => {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
const isInstant = value => {
  const match = typeof value === 'string' ? INSTANT.exec(value) : null
  return match !== null && isCalendarDate(match.slice(1, 4).map(Number)) && Number.isFinite(Date.parse(value))
}

function checkMeta(meta, runKey) {
  if (Object.keys(meta).some(key => !META_KEYS.includes(key))) refuse(`meta.json allows only ${META_KEYS.join(', ')}`)
  if (meta.issueKey !== runKey) refuse(`meta.json issueKey must be ${runKey}`)
  if (typeof meta.jiraCommentId !== 'string' || !COMMENT_ID.test(meta.jiraCommentId)) {
    refuse('meta.json jiraCommentId must be the posted Jira comment id (digits, as a string)')
  }
  if (!isText(meta.approvalRef)) refuse('meta.json approvalRef is required (the owner approval reference)')
  if (!isInstant(meta.approvedAt)) refuse('meta.json approvedAt must be an ISO instant with a zone')
}

function checkSecrets(rcaText, metaText, meta) {
  if (redactText(rcaText).findings.length > 0 || redactRecord(meta).quarantine.required ||
    [rcaText, metaText].some(text => SECRET_SHAPES.some(shape => shape.test(text)))) refuse('secret-scan-failed')
}

function readCheckedRun(runDir, runKey) {
  if (isSymlink(runDir)) refuse(`output/${RCA_SOURCE}/${runKey} is a symlink; only a real run dir is collected`)
  if (!existsSync(runDir)) refuse(`output/${RCA_SOURCE}/${runKey} not found (nothing approved to collect)`)
  const metaBytes = readContractFile(runDir, 'meta.json')
  const meta = parseMeta(metaBytes)
  checkMeta(meta, runKey)
  const rcaBytes = readContractFile(runDir, 'rca.md')
  const rcaText = rcaBytes.toString('utf8')
  if (!isText(rcaText)) refuse('rca.md is empty')
  checkSecrets(rcaText, metaBytes.toString('utf8'), meta)
  return { meta, files: { 'rca.md': rcaBytes, 'meta.json': metaBytes } }
}

function refuseSymlinkedDestination(rawDir, runKey) {
  for (const path of [join(rawDir, RCA_SOURCE), join(rawDir, RCA_SOURCE, runKey)]) {
    if (isSymlink(path)) refuse(`raw/${RCA_SOURCE}/${runKey} must not pass through a symlink`)
  }
}

const sameBytes = (files, destDir) => Object.entries(files)
  .every(([name, bytes]) => existsSync(join(destDir, name)) && readFileSync(join(destDir, name)).equals(bytes))

const removeIfEmpty = dir => { if (existsSync(dir) && readdirSync(dir).length === 0) rmSync(dir, { recursive: true }) }

// Files land in a sibling staging dir that is renamed into place, so a crash never leaves half a revision.
// Stale staging dirs of this revision (from a dead process) are cleared first; on an I/O error the staging
// dir and an empty key dir are removed and the error is raised, never reported as a refusal.
function writeRevision(files, destDir) {
  const keyDir = dirname(destDir)
  mkdirSync(keyDir, { recursive: true })
  const stagingPrefix = `${destDir.slice(keyDir.length + 1)}.collecting-`
  for (const name of readdirSync(keyDir).filter(entry => entry.startsWith(stagingPrefix))) {
    rmSync(join(keyDir, name), { recursive: true, force: true })
  }
  const staging = join(keyDir, `${stagingPrefix}${process.pid}`)
  try {
    mkdirSync(staging)
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(staging, name), bytes)
    renameSync(staging, destDir)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    removeIfEmpty(keyDir)
    throw error
  }
  return Object.keys(files).map(name => join(destDir, name))
}

export function collectRca({ runDir, runKey, rawDir }) {
  const label = `${RCA_SOURCE}/${runKey}`
  try {
    const { meta, files } = readCheckedRun(runDir, runKey)
    refuseSymlinkedDestination(rawDir, runKey)
    const destDir = join(rawDir, RCA_SOURCE, runKey, meta.jiraCommentId)
    const compileRun = `${runKey}/${meta.jiraCommentId}`
    if (existsSync(destDir)) {
      if (sameBytes(files, destDir)) {
        return { collected: [], warnings: [`Already collected ${label}/${meta.jiraCommentId}; nothing changed`], refused: false, compileRun }
      }
      refuse(`comment ${meta.jiraCommentId} was already collected with different content; it is never overwritten`)
    }
    return { collected: writeRevision(files, destDir), warnings: [], refused: false, compileRun }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return { collected: [], warnings: [`Refused ${label}: ${error.message}`], refused: true }
  }
}
