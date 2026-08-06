import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { applyEvaluationPromotion } from '../../lib/evaluationPromotionApply.mjs'

const [stateRoot, promotionId, repoRoot] = process.argv.slice(2)
const pauseBoundary = process.env.APPLY_TEST_PAUSE_BOUNDARY
const readyPath = process.env.APPLY_TEST_READY_PATH
const releasePath = process.env.APPLY_TEST_RELEASE_PATH
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

const afterBoundary = async boundary => {
  if (boundary !== pauseBoundary) return
  await writeFile(readyPath, `${process.pid}\n`)
  const deadline = Date.now() + 8_000
  while (!existsSync(releasePath) && Date.now() < deadline) await delay(10)
  if (!existsSync(releasePath)) throw new Error(`Timed out waiting after ${boundary}`)
}

try {
  const result = await applyEvaluationPromotion({ stateRoot, promotionId, repoRoot }, { afterBoundary })
  process.stdout.write(`${JSON.stringify({ ok: true, result })}\n`)
} catch (error) {
  process.stdout.write(`${JSON.stringify({
    ok: false,
    error: { code: error.code ?? null, message: error.message, retryable: error.retryable ?? false, details: error.details ?? {} },
  })}\n`)
}
