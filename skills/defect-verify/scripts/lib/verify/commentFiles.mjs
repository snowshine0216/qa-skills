// Shared by both comment modes (comment.mjs posts, commentRecord.mjs records an MCP post): the receipt
// shape and the best-effort writes into the run folder. Writes return warning text and never throw.
import { join, resolve } from 'node:path'

export const COMMENT_FILE = 'comment.json'
export const RECEIPT_FILE = 'comment-receipt.json'

export const warning = (text) => (text ? `defect-verify warning: ${text}\n` : '')
export const describe = (e) => (e instanceof Error ? e.message : String(e))

const commentUrl = (baseUrl, key, id) => `${String(baseUrl).replace(/\/+$/, '')}/browse/${key}?focusedCommentId=${id}`

/** Pure: the non-secret comment-receipt.json (the BCFR-6572 shape). A given url wins over one built from
 *  baseUrl; payload null leaves the payload key out; edited (an in-place edit, P4.3) adds edited: true. */
export const buildCommentReceipt = ({ key, id, baseUrl, at, url, format = 'adf', payload = COMMENT_FILE, edited = false }) => {
  const link = url ?? (baseUrl ? commentUrl(baseUrl, key, id) : null)
  return {
    issue: key, commentId: id, ...(link ? { url: link } : {}), format,
    ...(payload ? { payload } : {}), createdAt: at, ...(edited ? { edited: true } : {}),
  }
}

export const tryWrite = (label, write) => {
  try {
    write()
    return ''
  } catch (e) {
    return warning(`${label} not written: ${describe(e)}`)
  }
}

/** Copies the payload text to <RUN_DIR>/comment.json unless the payload already is that file. */
export const copyPayload = ({ runDir, payload, text }, deps) => {
  const target = join(runDir, COMMENT_FILE)
  if (resolve(payload) === target) return ''
  return tryWrite(COMMENT_FILE, () => deps.writeFile(target, text))
}

export const writeReceipt = (runDir, receipt, deps) =>
  tryWrite(RECEIPT_FILE, () => deps.writeJson(join(runDir, RECEIPT_FILE), receipt))

export const commentStep = (runDir, action, status = 'ok', note = null) => ({ runDir, name: 'comment', action, status, note })
