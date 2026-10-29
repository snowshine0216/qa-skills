import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { applyEvaluationPromotion } from '../../lib/evaluationPromotionApply.mjs'

const [stateRoot, promotionId, repoRoot] = process.argv.slice(2)
const pauseBoundary = process.env.APPLY_TEST_PAUSE_BOUNDARY
const readyPath = process.env.APPLY_TEST_READY_PATH
const releasePath = process.env.APPLY_TEST_RELEASE_PATH
const startReadyPath = process.env.APPLY_TEST_START_READY_PATH
const startReleasePath = process.env.APPLY_TEST_START_RELEASE_PATH
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

const waitForRelease = async (path, label) => {
  const deadline = Date.now() + 8_000
  while (!existsSync(path) && Date.now() < deadline) await delay(10)
  if (!existsSync(path)) throw new Error(`Timed out waiting ${label}`)
}

if (startReadyPath && startReleasePath) {
  await writeFile(startReadyPath, `${process.pid}\n`)
  await waitForRelease(startReleasePath, 'at the shared apply start barrier')
}

const afterBoundary = async boundary => {
  if (boundary !== pauseBoundary) return
  await writeFile(readyPath, `${process.pid}\n`)
  await waitForRelease(releasePath, `after ${boundary}`)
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
