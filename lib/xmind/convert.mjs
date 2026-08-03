import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { inspectXMindArchive } from './archive.mjs'
import { DEFAULT_XMIND_TIMEOUT_MS, effectiveXMindLimits } from './limits.mjs'
import { runXMindWorker } from './worker.mjs'

const DEFAULT_WORKER_PATH = new URL('./worker-entry.mjs', import.meta.url)
const failure = (code, message) => ({ status: 'failed', error: { code, message } })
const normalizeMarkdown = value => value.split(/\r?\n/).map(line => line.trimEnd()).join('\n')

export async function convertXMindToMarkdown({
  inputPath, outputPath, limits, timeoutMs = DEFAULT_XMIND_TIMEOUT_MS, workerPathOverride,
}) {
  const effectiveLimits = effectiveXMindLimits(limits)
  try {
    const bytes = await readFile(inputPath)
    const inspection = await inspectXMindArchive({ bytes, limits: effectiveLimits })
    if (!inspection.ok) return { status: 'failed', error: inspection.errors[0] }
    const converted = await runXMindWorker({
      bytes,
      representation: inspection.representation,
      timeoutMs,
      workerPath: workerPathOverride ?? DEFAULT_WORKER_PATH,
    })
    if (converted.status === 'timeout') return failure('timeout', `conversion exceeded ${timeoutMs}ms deadline`)
    if (converted.status === 'error') return failure('conversion-error', converted.message)
    const text = normalizeMarkdown(converted.text)
    const bytesWritten = Buffer.byteLength(text, 'utf8')
    if (bytesWritten > effectiveLimits.maxConvertedBytes) {
      return failure('converted-too-large', `converted output ${bytesWritten} exceeds limit ${effectiveLimits.maxConvertedBytes}`)
    }
    await mkdir(dirname(outputPath), { recursive: true })
    await writeFile(outputPath, text, 'utf8')
    return {
      status: 'usable',
      outputPath,
      bytes: bytesWritten,
      sha256: createHash('sha256').update(text).digest('hex'),
      parser: converted.parser,
      text,
    }
  } catch (error) {
    return failure('unexpected', error?.message ?? String(error))
  }
}
