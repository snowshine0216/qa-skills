// `migrate [--apply]`: one-off move of today's verify output into <main>/output/defect-verify/.
import { join } from 'node:path'
import { MIGRATION_KEYS, planMigration } from './plan.mjs'
import { defaultWorktreeRoots, executeMigration, snapshotTrees } from './execute.mjs'

export const MIGRATE_USAGE = [
  'Usage: verify.mjs migrate [--apply]',
  '  Dry-run by default: prints every move and writes nothing. --apply copies, verifies sha256, removes sources.',
  'Exit: 0 ok, 1 usage, 2 conflict or copy error.',
].join('\n')

const FAILED = new Set(['conflict', 'error'])

const rttRoot = (root) => join(root, 'output', 'rtt-verify')

export const sourceRoots = ({ mainRoot, worktreeRoots, qaRunsRoot }) => [
  rttRoot(mainRoot),
  ...worktreeRoots.map(rttRoot),
  ...MIGRATION_KEYS.map((key) => join(qaRunsRoot, key)),
]

const row = (cells, widths) => cells.map((c, i) => String(c).padEnd(widths[i] ?? 0)).join('  ')

export const renderReport = (report) => {
  const lines = report.apply ? [] : ['DRY RUN (nothing written). Re-run with --apply to migrate.']
  const ignored = report.ignored.map((i) => `ignored  ${i.path} (${i.reason})`)
  if (report.items.length === 0) return [...lines, 'Nothing to migrate.', ...ignored].join('\n') + '\n'
  const header = ['STATUS', 'ID', 'FILES', 'BYTES', 'FROM -> TO']
  const cells = report.items.map((i) => [i.status, i.id, i.files, i.bytes, `${i.from} -> ${i.to}${i.error ? ` (${i.error})` : ''}`])
  const widths = header.slice(0, -1).map((h, col) => Math.max(h.length, ...cells.map((c) => String(c[col]).length)))
  const totals = report.items.reduce((t, i) => ({ files: t.files + i.files, bytes: t.bytes + i.bytes }), { files: 0, bytes: 0 })
  const manifest = report.manifestPath ? [`Manifest: ${report.manifestPath}`] : []
  return [
    ...lines,
    row(header, widths),
    ...cells.map((c) => row(c, widths)),
    `Total: ${report.items.length} moves, ${totals.files} files, ${totals.bytes} bytes`,
    ...ignored,
    ...manifest,
  ].join('\n') + '\n'
}

const usage = (message) => ({ code: 1, stdout: '', stderr: (message ? message + '\n' : '') + MIGRATE_USAGE + '\n' })

export const runMigrate = (argv, deps) => {
  const unknown = argv.filter((a) => a !== '--apply')
  if (unknown.length > 0) return usage(`unknown argument: ${unknown[0]}`)
  const { mainRoot, now = new Date(), listWorktreeRoots = defaultWorktreeRoots } = deps
  const home = deps.home ?? deps.env?.HOME
  if (!mainRoot || !home) return usage('migrate needs the main checkout root and HOME')
  const qaRunsRoot = join(home, 'Work', 'qa-runs')
  const worktreeRoots = listWorktreeRoots(mainRoot).filter((wt) => wt !== mainRoot)
  const { trees, skipped } = snapshotTrees(sourceRoots({ mainRoot, worktreeRoots, qaRunsRoot }))
  const plan = planMigration({ mainRoot, worktreeRoots, qaRunsRoot, trees })
  const report = executeMigration({ ...plan, ignored: [...plan.ignored, ...skipped] }, { apply: argv.includes('--apply'), now })
  const code = report.items.some((i) => FAILED.has(i.status)) ? 2 : 0
  return { code, stdout: renderReport(report), stderr: '' }
}
