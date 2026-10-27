import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { inspectOperatorFile } from './readOperatorFile.mjs'
import { qaPlanPathErrors } from './qaPlanPath.mjs'
import { planEnrichment } from './planEnrichment.mjs'

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const DOCUMENTS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt'])
const EXTRACTION = 'Read the attachment with the appropriate document reader; supply materialized UTF-8 text via --plan-text (see references/plan-input.md)'

function textBytes(bytes, path) {
  if (DOCUMENTS.has(extname(path).toLowerCase()) || bytes.includes(0)
    || bytes.subarray(0, 4).equals(Buffer.from('%PDF'))
    || bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) throw new Error(EXTRACTION)
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
  catch { throw new Error(EXTRACTION) }
}

async function readBounded(path) {
  const inspected = await inspectOperatorFile(path)
  if (!inspected.ok) throw new Error(`plan source ${path} is unreadable or exceeds the size limit`)
  const bytes = await readFile(path)
  if (bytes.length > inspected.maxBytes) throw new Error('plan source exceeds the size limit')
  return bytes
}

async function frozenSource(input) {
  const [original, text] = await Promise.all([readBounded(input.original_snapshot), readBounded(input.text_path)])
  if (sha256(original) !== input.original_sha256 || sha256(text) !== input.text_sha256) {
    throw new Error('frozen plan source changed; restore the snapshot or start a new run')
  }
  return { input, text: textBytes(text, input.text_path), errors: [] }
}

function manifestIdentityMatches(input, path, runDir) {
  if (!input || input.kind !== 'plan' || typeof input.original_path !== 'string') return false
  return input.original_path === resolve(path)
    && input.original_snapshot === join(runDir, 'source', `plan-original${extname(path)}`)
    && input.text_path === join(runDir, 'source', 'plan.txt')
    && /^[a-f0-9]{64}$/.test(input.original_sha256)
    && /^[a-f0-9]{64}$/.test(input.text_sha256)
    && ['utf8', 'extracted'].includes(input.reader)
    && ['wdio-author-contract/v2', 'wdio-author-contract/v3'].includes(input.contract_schema_version)
}

async function committedSource({ task, path, runDir }) {
  if (!runDir) return null
  const missing = Symbol('missing manifest')
  const input = await readJson(join(runDir, 'context', 'plan_source.json'), missing)
  if (input === missing) return null
  if (!manifestIdentityMatches(input, path, runDir)
    || (task.plan_input && !isDeepStrictEqual(task.plan_input, input))) {
    throw new Error('frozen plan source manifest identity changed; restore the manifest or start a new run')
  }
  return frozenSource(input)
}

async function materialize({ path, planTextPath, runDir }) {
  const errors = await qaPlanPathErrors(path)
  if (errors.length) return { errors, text: '' }
  const original = await readBounded(path)
  const text = planTextPath ? textBytes(await readBounded(planTextPath), planTextPath) : textBytes(original, path)
  if (!text.trim()) throw new Error('plan source text is empty; supply readable plan content')
  const enrichment = await planEnrichment(path, text, { originalMatchesText: original.equals(Buffer.from(text)) })
  const input = {
    kind: 'plan', original_path: resolve(path), original_sha256: sha256(original),
    original_snapshot: runDir ? join(runDir, 'source', `plan-original${extname(path)}`) : '',
    text_path: runDir ? join(runDir, 'source', 'plan.txt') : path,
    text_sha256: sha256(Buffer.from(text)), reader: planTextPath ? 'extracted' : 'utf8',
    ...enrichment,
  }
  if (runDir) {
    await writeFileAtomic(input.original_snapshot, original)
    await writeFileAtomic(input.text_path, text)
    await writeJsonAtomic(join(runDir, 'context', 'plan_source.json'), input)
  }
  return { input, text, errors: [] }
}

/** I/O boundary: freeze the original attachment and its independently read text. */
export async function consumePlanSource({ task, path, planTextPath, runDir }) {
  try {
    const committed = await committedSource({ task, path, runDir })
    if (committed) return committed
    if (task.plan_input?.original_snapshot) return await frozenSource(task.plan_input)
    return await materialize({ path, planTextPath, runDir })
  } catch (error) { return { errors: [error.message], text: '' } }
}
