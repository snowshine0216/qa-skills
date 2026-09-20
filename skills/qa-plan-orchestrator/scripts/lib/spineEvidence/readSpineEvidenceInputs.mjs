import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

async function readOptionalJson(path) {
  try {
    return { status: 'ok', value: JSON.parse(await readFile(path, 'utf8')), path }
  } catch (error) {
    if (error?.code === 'ENOENT') return { status: 'absent', value: null, path }
    return { status: 'error', value: null, path, error: error?.message ?? String(error) }
  }
}

export async function readSpineEvidenceInputs(runDir) {
  const context = join(runDir, 'context')
  const [obligations, bindings, sourceReview, spineReview, receipt] = await Promise.all([
    readOptionalJson(join(context, 'spine_source_obligations.json')),
    readOptionalJson(join(context, 'spine_obligation_bindings.json')),
    readOptionalJson(join(context, 'spine_source_review.json')),
    readOptionalJson(join(context, 'spine_obligation_review.json')),
    readOptionalJson(join(context, 'spine_coverage_receipt.json')),
  ])
  return { obligations, bindings, sourceReview, spineReview, receipt }
}
