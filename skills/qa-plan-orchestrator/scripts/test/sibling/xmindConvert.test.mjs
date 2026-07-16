import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, existsSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { convertXMindToMarkdown } from '../../lib/sibling/xmindConvert.mjs'

const tempDirs = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'xmind-convert-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

// Synthesizes a real, valid .xmind fixture via markxmind's own encoder
// (parseXMindMarkToXMindFile) rather than committing a precreated binary —
// this is the "synthesize valid .xmind test fixtures" use of that API.
async function writeValidXmindFixture(dir) {
  const xmindMark = 'Central Topic\n- Main Topic 1\n- Main Topic 2\n    - Subtopic 2.1\n    - Subtopic 2.2\n'
  const arrayBuffer = await parseXMindMarkToXMindFile(xmindMark)
  const inputPath = join(dir, 'ok.xmind')
  await writeFile(inputPath, Buffer.from(arrayBuffer))
  return inputPath
}

// A worker that never posts a message, simulating a hang so the parent's
// timeout branch is exercised deterministically (plan Task 10, test c).
function writeHangingWorkerFixture(dir) {
  const workerPath = join(dir, 'hang-worker.mjs')
  writeFileSync(workerPath, "await new Promise(() => {})\n")
  return workerPath
}

// C1 (adversarial review): reports the EFFECTIVE V8 resourceLimits the
// worker thread was actually constructed with, straight from Node's own
// `node:worker_threads` module (readable only from inside a worker -- it
// mirrors whatever `resourceLimits` option the parent's `new Worker(...)`
// call passed). This is a black-box, structural proof that
// runWorkerWithDeadline's Worker constructor call genuinely carries
// resourceLimits, without spying on/mocking the module under test.
function writeResourceLimitsProbeWorkerFixture(dir) {
  const workerPath = join(dir, 'resource-limits-probe-worker.mjs')
  writeFileSync(
    workerPath,
    "import { parentPort, resourceLimits } from 'node:worker_threads'\n" +
      'parentPort.postMessage({ ok: true, text: JSON.stringify(resourceLimits) })\n',
  )
  return workerPath
}

describe('convertXMindToMarkdown', () => {
  it('converts a real valid xmind fixture to usable markdown with recorded hash', async () => {
    const dir = makeTempDir()
    const inputPath = await writeValidXmindFixture(dir)
    const outputPath = join(dir, 'out', 'ok.xmind.md')

    const result = await convertXMindToMarkdown({ inputPath, outputPath })

    expect(result.status).toBe('usable')
    expect(result.outputPath).toBe(outputPath)
    expect(existsSync(outputPath)).toBe(true)
    expect(typeof result.bytes).toBe('number')
    expect(result.bytes).toBeGreaterThan(0)
    expect(result.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('returns a typed malformed failure for a non-xmind blob and writes no output', async () => {
    const dir = makeTempDir()
    const inputPath = join(dir, 'bad.xmind')
    writeFileSync(inputPath, 'not a zip at all')
    const outputPath = join(dir, 'out', 'bad.xmind.md')

    const result = await convertXMindToMarkdown({ inputPath, outputPath })

    expect(result.status).toBe('failed')
    expect(result.error.code).toBe('malformed')
    expect(existsSync(outputPath)).toBe(false)
  })

  it('terminates a hanging worker at the deadline and writes no output', async () => {
    const dir = makeTempDir()
    const inputPath = await writeValidXmindFixture(dir)
    const outputPath = join(dir, 'out', 'ok.xmind.md')
    const workerPathOverride = writeHangingWorkerFixture(dir)

    const result = await convertXMindToMarkdown({
      inputPath,
      outputPath,
      timeoutMs: 100,
      workerPathOverride,
    })

    expect(result.status).toBe('failed')
    expect(result.error.code).toBe('timeout')
    expect(existsSync(outputPath)).toBe(false)
  }, 10000)

  it('rejects converted output larger than a configured maxConvertedBytes limit', async () => {
    const dir = makeTempDir()
    const inputPath = await writeValidXmindFixture(dir)
    const outputPath = join(dir, 'out', 'ok.xmind.md')

    const result = await convertXMindToMarkdown({
      inputPath,
      outputPath,
      limits: { maxConvertedBytes: 10 },
    })

    expect(result.status).toBe('failed')
    expect(result.error.code).toBe('converted-too-large')
    expect(existsSync(outputPath)).toBe(false)
  })

  // C1 (adversarial review, decompression-bomb containment): a real
  // decompression bomb can exhaust the worker's heap before the 15s deadline
  // ever fires, so the fix is `resourceLimits` on the Worker constructor
  // (contains the OOM to the worker -> catchable 'error' event -> {status:
  // 'failed'}), not a timeout. A full real zip-bomb fixture is impractical to
  // commit/run deterministically in CI, so this proves the mechanism
  // structurally: the worker thread actually spun up under the caps this
  // module intends (maxOldGenerationSizeMb 256 / maxYoungGenerationSizeMb 64),
  // read back from inside the worker itself via node:worker_threads'
  // `resourceLimits` export -- not by mocking/spying on the Worker constructor.
  it('constructs the conversion worker with resourceLimits so an OOM is contained to the worker, not the parent process', async () => {
    const dir = makeTempDir()
    const inputPath = await writeValidXmindFixture(dir)
    const outputPath = join(dir, 'out', 'ok.xmind.md')
    const workerPathOverride = writeResourceLimitsProbeWorkerFixture(dir)

    const result = await convertXMindToMarkdown({ inputPath, outputPath, workerPathOverride })

    expect(result.status).toBe('usable')
    const observedLimits = JSON.parse(result.bytes > 0 ? readFileSync(outputPath, 'utf8') : '{}')
    expect(observedLimits.maxOldGenerationSizeMb).toBe(256)
    expect(observedLimits.maxYoungGenerationSizeMb).toBe(64)
  })
})
