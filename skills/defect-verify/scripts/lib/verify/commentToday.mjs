// P4.2: today's defect-verify comments on a key: the comment-receipt.json of every run of the key, plus the
// current Jira user's comments of today whose text names defect-verify. "Today" is the calendar day in
// DEFECT_VERIFY_TZ, else the machine time zone (deps.machineTz, read at the edge).
// deps: env  now()  mainRoot()  listDir(path)  readJson(path)  fetchComments(key)  fetchMyself()  machineTz?
import { dirname, join } from 'node:path'
import { isIssueKey, parseRunDir, VERIFY_OUTPUT } from './runDir.mjs'
import { RECEIPT_FILE } from './commentFiles.mjs'

const MARK = /defect-verify/i
const USAGE = 'comment-today <KEY> [--json] [--run-dir <RUN_DIR>]'

// Jira writes offsets as +0000; Date wants +00:00.
const parseTime = (value) => (typeof value === 'string' && value !== '' ? new Date(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : null)

/** Pure: the YYYY-MM-DD calendar day of an ISO time in `tz`, or null when it is not a date. */
export const dayOf = (value, tz) => {
  const d = parseTime(value)
  if (d === null || Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

const isTimeZone = (tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Pure: { tz } from DEFECT_VERIFY_TZ, else machineTz; { error } for a name that is not an IANA zone. */
export const resolveTz = (env, machineTz) => {
  const tz = String(env?.DEFECT_VERIFY_TZ ?? '').trim() || machineTz
  return isTimeZone(tz) ? { tz } : { error: `DEFECT_VERIFY_TZ is not an IANA time zone: ${JSON.stringify(tz)}` }
}

/** Pure: every text node of an ADF tree, joined. */
export const adfText = (node) => {
  if (node === null || typeof node !== 'object') return ''
  const own = typeof node.text === 'string' ? node.text : ''
  return own + (Array.isArray(node.content) ? node.content.map(adfText).join('') : '')
}

const commentText = (c) => [typeof c?.body === 'string' ? c.body : adfText(c?.body), String(c?.renderedBody ?? '')].join('\n')

/** Pure: the current user's Jira comments of `day` that name defect-verify. */
export const jiraTodayComments = ({ comments, accountId, day, tz }) =>
  (comments ?? [])
    .filter((c) => c?.author?.accountId === accountId && dayOf(c.created, tz) === day && MARK.test(commentText(c)))
    .map((c) => ({ commentId: String(c.id), createdAt: c.created, source: 'jira' }))

/** Pure: receipts ({ runDir, receipt }) with a comment id, created on `day`. */
export const receiptTodayComments = ({ receipts, day, tz }) =>
  receipts
    .filter(({ receipt }) => receipt?.commentId && dayOf(receipt.createdAt, tz) === day)
    .map(({ runDir, receipt }) => ({ commentId: String(receipt.commentId), createdAt: receipt.createdAt, source: 'receipt', runDir }))

const timeOf = (c) => parseTime(c.createdAt)?.getTime() ?? 0

/** Pure: one entry per comment id (the receipt wins), oldest first. */
export const mergeComments = (local, jira) => {
  const seen = new Set(local.map((c) => c.commentId))
  return [...local, ...jira.filter((c) => !seen.has(c.commentId))].sort((a, b) => timeOf(a) - timeOf(b))
}

const readReceipt = (runDir, deps) => {
  try {
    return [{ runDir, receipt: deps.readJson(join(runDir, RECEIPT_FILE)) }]
  } catch {
    return []
  }
}

const localReceipts = (keyDir, deps) =>
  deps.listDir(keyDir).map((name) => join(keyDir, name)).filter((p) => parseRunDir(p) !== null).flatMap((p) => readReceipt(p, deps))

const jiraComments = async (key, deps, { day, tz }) => {
  const [me, comments] = await Promise.all([deps.fetchMyself(), deps.fetchComments(key)])
  return jiraTodayComments({ comments, accountId: me?.accountId, day, tz })
}

const keyDirOf = (key, deps) => join(deps.mainRoot(), ...VERIFY_OUTPUT, key)

/** { key, day, tz, comments }. opts.keyDir: the key folder (default <main>/output/defect-verify/<KEY>);
 *  opts.jira false: local receipts only. Throws on a bad time zone or a Jira failure. */
export const collectToday = async (key, deps, { keyDir, jira = true } = {}) => {
  const { tz, error } = resolveTz(deps.env, deps.machineTz ?? 'UTC')
  if (error) throw new Error(error)
  const day = dayOf(deps.now().toISOString(), tz)
  const local = receiptTodayComments({ receipts: localReceipts(keyDir ?? keyDirOf(key, deps), deps), day, tz })
  const remote = jira ? await jiraComments(key, deps, { day, tz }) : []
  return { key, day, tz, comments: mergeComments(local, remote) }
}

const usageError = (message) => ({ code: 1, stdout: '', stderr: `comment-today: ${message}\nUsage: ${USAGE}\n` })

const parseArgs = (args) => {
  const i = args.indexOf('--run-dir')
  const runDir = i < 0 ? undefined : args[i + 1]
  const key = args.filter((a, j) => !a.startsWith('--') && args[j - 1] !== '--run-dir')[0]
  return { key, runDir, json: args.includes('--json') }
}

const requestError = ({ key, runDir }, deps) => {
  if (!isIssueKey(key)) return `needs an issue key like BCIN-123, got ${JSON.stringify(key ?? '')}`
  if (runDir !== undefined && parseRunDir(runDir)?.key !== key) return `--run-dir must be a run folder of ${key}`
  return resolveTz(deps.env, deps.machineTz ?? 'UTC').error ?? null
}

const renderLine = (c) => [c.commentId, c.createdAt, c.source, c.runDir ?? '-'].join('\t')

const render = (res, json) => {
  if (json) return JSON.stringify(res, null, 2) + '\n'
  return res.comments.length ? res.comments.map(renderLine).join('\n') + '\n' : 'none\n'
}

/** The comment-today verb. A Jira failure throws (cli.mjs reports it, exit 3). */
export const runCommentToday = async (args, deps) => {
  const req = parseArgs(args)
  const bad = requestError(req, deps)
  if (bad) return usageError(bad)
  const res = await collectToday(req.key, deps, { keyDir: req.runDir ? dirname(req.runDir) : undefined })
  return { code: 0, stdout: render(res, req.json), stderr: '' }
}
