import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { optionalSourceReceipt } from '../source/receipts.mjs'

const previousByName = (receipts) => new Map(
  (Array.isArray(receipts) ? receipts : []).map((row) => [row.name, row]),
)

export async function collectOptionalReceipts({ optionalSources = [], previousRoot } = {}) {
  const previous = previousByName(
    await readJson(join(previousRoot, 'receipts', 'optional.json'), []),
  )
  const receipts = []
  for (const source of optionalSources) {
    receipts.push(await receiptFor(source, previous.get(source.name)))
  }
  return receipts
}

async function receiptFor(source, previous) {
  const previousEvidence = previous?.current ?? previous?.evidence ?? null
  try {
    const result = await source.fetch()
    if (result?.ok === false) {
      return failedReceipt(source.name, result.failure ?? { status: 'failed' }, previousEvidence)
    }
    return optionalSourceReceipt({ name: source.name, ok: true, previousEvidence })
  } catch (error) {
    return failedReceipt(source.name, { message: error.message }, previousEvidence)
  }
}

function failedReceipt(name, failure, previousEvidence) {
  return optionalSourceReceipt({ name, ok: false, failure, previousEvidence })
}
