import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const loadSubject = async () => import('../lib/usage.mjs').catch(() => ({ writeUsageSidecar: () => ({ document: null, classification: { tokens: { measurable: false } } }) }))

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'qpo-v5-usage-'))
  const promptPath = join(dir, 'draft.prompt.md')
  const outputPath = join(dir, 'draft.md')
  await writeFile(promptPath, 'Plan a detailed Snapshot test with evidence.', 'utf8')
  await writeFile(outputPath, 'Feature QA Plan (BCIN-8194)\n\nA generated scenario and observable outcome.', 'utf8')
  return { promptPath, outputPath }
}

describe('writeUsageSidecar', () => {
  it('preserves exact runtime counters when supplied', async () => {
    const { writeUsageSidecar } = await loadSubject()
    const paths = await fixture()
    const result = await writeUsageSidecar({ ...paths, runtimeUsage: { input_tokens: 10, output_tokens: 20, cache_read_tokens: 3, cache_creation_tokens: 1 } })

    expect(result.document).toEqual({ schema_version: 1, source: 'exact', input_tokens: 10, output_tokens: 20, cache_read_tokens: 3, cache_creation_tokens: 1 })
    expect(JSON.parse(await readFile(`${paths.outputPath}.usage.json`, 'utf8'))).toEqual(result.document)
  })

  it('estimates persisted prompt and output when runtime usage is absent', async () => {
    const { writeUsageSidecar } = await loadSubject()
    const paths = await fixture()
    const result = await writeUsageSidecar(paths)

    expect(result.document.source).toBe('estimated')
    expect(result.document.input_tokens).toBeGreaterThan(0)
    expect(result.document.output_tokens).toBeGreaterThan(0)
  })

  it('does not treat all-zero runtime counters as an exact zero-cost call', async () => {
    const { writeUsageSidecar } = await loadSubject()
    const paths = await fixture()
    const result = await writeUsageSidecar({ ...paths, runtimeUsage: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0 } })

    expect(result.document.source).toBe('estimated')
    expect(result.document.input_tokens + result.document.output_tokens).toBeGreaterThan(0)
  })

  it('returns an unmeasurable classification when the output never landed', async () => {
    const { writeUsageSidecar } = await loadSubject()
    const dir = await mkdtemp(join(tmpdir(), 'qpo-v5-missing-'))
    const result = await writeUsageSidecar({ promptPath: join(dir, 'prompt.md'), outputPath: join(dir, 'missing.md') })

    expect(result.document).toBeNull()
    expect(result.classification.tokens.measurable).toBe(false)
  })
})
