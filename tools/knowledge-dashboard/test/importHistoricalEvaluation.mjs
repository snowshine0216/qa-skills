#!/usr/bin/env node
import { resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { importHistoricalEvaluations } from '../lib/evaluationImporter.mjs'

const args = process.argv.slice(2)
const valueAfter = flag => args[args.indexOf(flag) + 1]
const evidence = valueAfter('--require-empty-evidence')
if (!evidence || evidence.startsWith('-')) {
  process.stderr.write('Usage: node tools/knowledge-dashboard/test/importHistoricalEvaluation.mjs --require-empty-evidence <verification-relative-path>\n')
  process.exit(1)
}

const codeRoot = resolve(import.meta.dirname, '..', '..', '..')
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const manifest = await importHistoricalEvaluations({
  sourceRoot: resolve(codeRoot, 'output', 'verification', 'confluence-corpus', 's6'),
  destinationRoot: resolveAuthoritativeOutputPath(mainRoot, 'knowledge-corpus'),
  emptyEvidencePath: resolveAuthoritativeOutputPath(mainRoot, 'verification', evidence),
})
process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`)
