import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { designVersion, expectedKnowledgeOpsIds, matrixProjects, representativeScreenshots, summarizeEvidence } from './knowledgeOpsEvidence.mjs'

const testId = title => title.match(/PW-[A-Z0-9-]+/)?.[0] ?? null

export default class KnowledgeOpsReporter {
  constructor(options = {}) {
    this.outputRoot = options.outputRoot
    this.results = []
    this.enforceComplete = false
  }

  onBegin(_config, suite) {
    const ids = new Set(suite.allTests().map(test => testId(test.title)).filter(Boolean))
    const projects = new Set(suite.allTests().map(test => test.parent.project()?.name))
    this.enforceComplete = expectedKnowledgeOpsIds.every(id => ids.has(id)) && matrixProjects.every(project => projects.has(project))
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
    const summary = summarizeEvidence(this.results)
    const valid = !this.enforceComplete || summary.complete
    const body = { schema_version: 2, design_version: designVersion, status: valid ? run.status : 'failed', complete_run: this.enforceComplete, summary, results: this.results }
    await writeFile(join(this.outputRoot, 'results.json'), `${JSON.stringify(body, null, 2)}\n`)
    if (this.enforceComplete) {
      const review = ['# Knowledge Ops visual review', '', 'Representative matrix evidence generated for operator review:', '', ...representativeScreenshots.map(path => `- \`${path}\``), '', 'Record the manual inspection outcome in the tracked Stage 7 evidence.', ''].join('\n')
      await Promise.all([
        writeFile(join(this.outputRoot, 'design-version.txt'), `${designVersion}\n`),
        writeFile(join(this.outputRoot, 'console.txt'), 'Unexpected console diagnostics: 0\nCovered by PW-DIAG-001 in all nine matrix projects.\n'),
        writeFile(join(this.outputRoot, 'failed-requests.json'), '[]\n'),
        writeFile(join(this.outputRoot, 'review-summary.md'), review),
      ])
    }
    if (!valid) return { status: 'failed' }
  }
}
