#!/usr/bin/env node
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { previewCheckpointMigration, applyCheckpointMigration, recoverCheckpointMigration } from './lib/run-artifacts/checkpointMigration.mjs'

export async function migrationCli(argv) {
  const [command, runDir, ...flags] = argv
  const allowed = { preview: ['presentation', 'review-artifact', 'output', 'historical-originals', 'config-root'], apply: ['candidate'], recover: ['config-root'] }
  if (!allowed[command] || !runDir || flags.length % 2) throw Object.assign(new Error('CHECKPOINT_MIGRATION_USAGE'), { code: 'CHECKPOINT_MIGRATION_USAGE' })
  const options = {}
  for (let i = 0; i < flags.length; i += 2) {
    const flag = flags[i].replace(/^--/, ''), key = flag.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
    if (flags[i] !== `--${flag}` || !allowed[command].includes(flag) || options[key] || !flags[i + 1] || flags[i + 1].startsWith('--')) throw Object.assign(new Error('CHECKPOINT_MIGRATION_USAGE'), { code: 'CHECKPOINT_MIGRATION_USAGE' })
    options[key] = flags[i + 1]
  }
  const required = { preview: ['presentation', 'reviewArtifact', 'output'], apply: ['candidate'], recover: [] }
  if (required[command].some((key) => !options[key])) throw Object.assign(new Error('CHECKPOINT_MIGRATION_USAGE'), { code: 'CHECKPOINT_MIGRATION_USAGE' })
  if (command === 'apply') return applyCheckpointMigration(runDir, options)
  if (command === 'recover') return recoverCheckpointMigration(runDir, options)
  const receipt = await previewCheckpointMigration(runDir, options)
  return { schema: receipt.schema, receipt: resolve(options.output, 'checkpoint-migration.json'), apply_ready: receipt.apply_ready,
    publication_state: receipt.publication_state, counts: receipt.counts, adoption_blockers: receipt.adoption_blockers,
    readiness_blockers: receipt.readiness_blockers.length, executable_ready: false }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  migrationCli(process.argv.slice(2)).then((result) => process.stdout.write(`${JSON.stringify(result)}\n`)).catch((error) => {
    process.stderr.write(`${JSON.stringify({ ok: false, code: /^[A-Z][A-Z0-9_]+$/.test(error.code ?? '') ? error.code : 'CHECKPOINT_MIGRATION_FAILED' })}\n`)
    process.exitCode = error.code === 'CHECKPOINT_MIGRATION_USAGE' ? 1 : 3
  })
}
