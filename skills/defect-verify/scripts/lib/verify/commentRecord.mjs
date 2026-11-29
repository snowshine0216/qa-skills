// Record-only `comment --posted <id>`: the agent already posted through the Atlassian MCP HTML path inside
// an open `comment` step (opened with the gated `step <RUN_DIR> comment open`). No Jira call: write
// comment-receipt.json, keep a copy of the payload, close the step ok. Refused (exit 2) unless the
// comment step is open. deps: env, now, readTrace, isFile, readJson?, appendTrace, writeFile, writeJson.
import { join } from 'node:path'
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { recordStep } from './runVerbs.mjs'
import { EDIT_FILE } from './dailyCommentGate.mjs'
import { COMMENT_FILE, buildCommentReceipt, commentStep, copyPayload, describe, warning, writeReceipt } from './commentFiles.mjs'

const NOT_OPEN = 'defect-verify: refused: comment --posted needs an open comment step (run `step <RUN_DIR> comment open` before posting)\n'
const refused = (stderr) => ({ code: 2, stdout: '', stderr })

const commentOpen = (trace) => stepsFromTrace(trace).filter((s) => s.name === 'comment').at(-1)?.status === 'open'

const openRefusal = async (runDir, deps) => {
  try {
    return commentOpen(await deps.readTrace(runDir)) ? null : refused(NOT_OPEN)
  } catch (e) {
    return refused(`defect-verify: refused: comment --posted could not read trace.jsonl: ${describe(e)}\n`)
  }
}

const payloadNamed = (req, deps) => (req.payload !== undefined || deps.isFile(join(req.runDir, COMMENT_FILE)) ? COMMENT_FILE : null)

// comment-edit.json (written by `step ... comment open --edit <id>`) naming this id: the post edited it in place.
const isEdit = (req, deps) => {
  try {
    return String(deps.readJson(join(req.runDir, EDIT_FILE))?.commentId) === req.posted
  } catch {
    return false
  }
}

const record = async (req, deps) => {
  const copied = req.payload === undefined ? '' : copyPayload(req, deps)
  const receipt = buildCommentReceipt({
    key: req.key, id: req.posted, url: req.url, baseUrl: deps.env?.JIRA_BASE_URL, at: deps.now().toISOString(),
    format: 'html-mcp', payload: payloadNamed(req, deps), edited: isEdit(req, deps),
  })
  const saved = writeReceipt(req.runDir, receipt, deps)
  const closed = warning(await recordStep(commentStep(req.runDir, 'close'), deps))
  return { code: 0, stdout: `Recorded comment ${req.posted} on ${req.key}\n`, stderr: copied + saved + closed }
}

const dryRun = (req) => ({
  code: 0, stderr: '',
  stdout: `Dry run: would record comment ${req.posted} on ${req.key}${req.payload ? ` with ${req.payload}` : ''}; nothing written.\n`,
})

/** req: { key, runDir, posted, url?, payload?, text?, dryRun } (validated by comment.mjs). */
export const runCommentRecord = async (req, deps) => {
  const refusal = await openRefusal(req.runDir, deps)
  if (refusal) return refusal
  return req.dryRun ? dryRun(req) : record(req, deps)
}
