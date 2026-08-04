import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const testId = title => title.match(/PW-[A-Z0-9-]+/)?.[0] ?? null

export default class KnowledgeOpsReporter {
  constructor(options = {}) {
    this.outputRoot = options.outputRoot
    this.results = []
  }

  onTestEnd(test, result) {
    this.results = [...this.results, {
      id: testId(test.title),
      project: test.parent.project()?.name ?? 'unknown',
      status: result.status,
      retry: result.retry,
      duration_ms: result.duration,
    }]
  }

  async onEnd(run) {
    if (!this.outputRoot) return
    await mkdir(this.outputRoot, { recursive: true })
    const body = { schema_version: 1, status: run.status, results: this.results }
    await writeFile(join(this.outputRoot, 'results.json'), `${JSON.stringify(body, null, 2)}\n`)
  }
}
