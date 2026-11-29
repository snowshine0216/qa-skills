// The `comment` verb (SPEC-verify-metrics V4), two exclusive modes:
//   --posted <id> [--url <https url>] [--payload <file>]  record-only (commentRecord.mjs): the agent posted
//       through the Atlassian MCP HTML path inside an open comment step; no Jira call, the payload is never sent.
//   --payload <{"body": ADF} file>  post through jira-cli comment-jira.sh inside its own comment step,
//       behind the approve-verdict gate; in auto mode refused while today's defect-verify comment exists (P4.3).
// All I/O arrives through deps:
//   env   now()   isDir(path)   isFile(path)   readTrace(runDir)   readText(path)   appendTrace(runDir, record)
//   writeFile(path, text)   writeJson(path, value)   postComment(key, payloadPath) -> { key, id }
// Exit: 0 done (or dry run), 1 usage, 2 refused (gate / step not open), 3 Jira failure (step failed, no receipt).
import { isIssueKey, isVerifyRunDir } from './runDir.mjs'
import { gateRefusal, recordStep } from './runVerbs.mjs'
import { runCommentRecord } from './commentRecord.mjs'
import { dailyCommentRefusal } from './dailyCommentGate.mjs'
import { buildCommentReceipt, commentStep, copyPayload, describe, warning, writeReceipt } from './commentFiles.mjs'

export { buildCommentReceipt }

const VALUE_FLAGS = Object.freeze(['--run-dir', '--payload', '--posted', '--url'])
const COMMENT_ID = /^\d+$/

const result = (code, stdout, stderr) => ({ code, stdout, stderr })
const usage = (message) => result(1, '', `comment: ${message}\n`)

const flagValue = (args, flag) => {
  const i = args.indexOf(flag)
  return i < 0 ? undefined : args[i + 1]
}

const positionals = (args) => args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]))

const parseJson = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** comment-jira.sh stdout ({"key","id"}) → { key, id }; throws when Jira returned no id. */
export const parseCommentResponse = (stdout) => {
  const parsed = parseJson(String(stdout).trim())
  if (typeof parsed?.id !== 'string' || parsed.id === '') throw new Error('Jira returned no comment id')
  return { key: parsed.key, id: parsed.id }
}

const isAdfPayload = (text) => {
  const body = parseJson(text)?.body
  return body !== null && typeof body === 'object' && !Array.isArray(body)
}

// REST mode sends the file, so it must be {"body": {...}}; record mode only keeps it, so any JSON will do.
const readPayload = (path, mode, deps) => {
  try {
    const text = deps.readText(path)
    if (mode === 'post' && !isAdfPayload(text)) return { error: `${path} is not a comment payload ({"body": {...}})` }
    if (mode === 'record' && parseJson(text) === null) return { error: `${path} is not JSON` }
    return { text }
  } catch (e) {
    return { error: `cannot read --payload ${path}: ${describe(e)}` }
  }
}

const isHttps = (url) => {
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}

const modeError = (req, args) => {
  if (!args.includes('--posted')) return args.includes('--url') ? '--url is only for --posted (record-only mode)' : null
  if (!COMMENT_ID.test(req.posted ?? '')) return `--posted needs a numeric Jira comment id, got ${JSON.stringify(req.posted ?? '')}`
  if (args.includes('--url') && !isHttps(req.url)) return `--url must be an https URL, got ${JSON.stringify(req.url ?? '')}`
  return null
}

const readRequest = (args) => ({
  key: positionals(args)[0], runDir: flagValue(args, '--run-dir'), payload: flagValue(args, '--payload'),
  posted: flagValue(args, '--posted'), url: flagValue(args, '--url'), dryRun: args.includes('--dry-run'),
  mode: args.includes('--posted') ? 'record' : 'post',
})

const parseRequest = (args, deps) => {
  const req = readRequest(args)
  if (!isIssueKey(req.key)) return { error: `needs an issue key like BCIN-123, got ${JSON.stringify(req.key ?? '')}` }
  if (!isVerifyRunDir(req.runDir) || !deps.isDir(req.runDir)) return { error: '--run-dir needs an existing RUN_DIR below output/defect-verify/' }
  const bad = modeError(req, args)
  if (bad) return { error: bad }
  if (req.payload === undefined) return req.mode === 'record' ? { req } : { error: '--payload <file> is required (or --posted <commentId>)' }
  const { text, error } = readPayload(req.payload, req.mode, deps)
  return error ? { error } : { req: { ...req, text } }
}

const post = async (req, deps) => {
  const opened = warning(await recordStep(commentStep(req.runDir, 'open'), deps)) + copyPayload(req, deps)
  try {
    const { id } = await deps.postComment(req.key, req.payload)
    const receipt = buildCommentReceipt({ key: req.key, id, baseUrl: deps.env?.JIRA_BASE_URL, at: deps.now().toISOString() })
    const saved = writeReceipt(req.runDir, receipt, deps)
    const closed = warning(await recordStep(commentStep(req.runDir, 'close'), deps))
    return result(0, `Commented on ${req.key}: comment ${id}\n`, opened + saved + closed)
  } catch (e) {
    const closed = warning(await recordStep(commentStep(req.runDir, 'close', 'failed', describe(e)), deps))
    return result(3, '', `comment failed: Jira error: ${describe(e)}\n` + opened + closed)
  }
}

const dryRun = (req) => result(0, `Dry run: would post ${req.payload} (${Buffer.byteLength(req.text)} bytes) as a comment on ${req.key}; nothing written.\n`, '')

const runCommentPost = async (req, deps) => {
  const refusal = (await gateRefusal(req.runDir, 'comment', deps)) ?? (await dailyCommentRefusal({ runDir: req.runDir, use: 'post' }, deps))
  if (refusal) return refusal
  return req.dryRun ? dryRun(req) : post(req, deps)
}

export const runComment = async (args, deps) => {
  const { req, error } = parseRequest(args, deps)
  if (error) return usage(error)
  return req.mode === 'record' ? runCommentRecord(req, deps) : runCommentPost(req, deps)
}
