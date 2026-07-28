#!/usr/bin/env node
// Export the cross-run phase workbook, over BOTH skills.
//
// Reads the durable records at <main-root>/runs/<skill>/<feature>/<run-id>.json
// — which a run directory being cleaned up does not touch — and writes one .xlsx
// with six sheets. Nothing here reads a live run directory, and nothing here
// reaches an LLM (plan decision 9).
//
// Contract:
//   exit 0  a workbook was written
//   exit 2  usage error
//   exit 3  no durable records matched
import { readDurableRecords } from '../workbook/durableIndex.mjs'
import { buildWorkbook } from '../workbook/rows.mjs'
import { writeWorkbookFile } from '../workbook/writer.mjs'
import { resolveMainRepoRoot } from '../paths.mjs'
import { isMainModule } from '../../isMainModule.mjs'

const USAGE = `Usage: exportWorkbook.mjs --out <file.xlsx> [options]

  --out <file>        Where to write the workbook (required)
  --main-root <dir>   Override the resolved main repo root
  --skill <name>      Only this skill (default: every skill with durable records)
  --feature <KEY>     Only this feature
  --created-at <iso>  Pin the workbook's created/modified stamp (reproducible output)
`

export function parseArgs(argv = []) {
  const options = { out: '', mainRoot: '', skill: '', feature: '', createdAt: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--out') options.out = argv[++index] || ''
    else if (arg === '--main-root') options.mainRoot = argv[++index] || ''
    else if (arg === '--skill') options.skill = argv[++index] || ''
    else if (arg === '--feature') options.feature = argv[++index] || ''
    else if (arg === '--created-at') options.createdAt = argv[++index] || ''
    else return { error: `Unknown option: ${arg}` }
  }
  if (!options.out) return { error: '--out is required' }
  return options
}

// Named counts, not a total: "1 workbook written" tells an operator nothing
// about whether the run they were looking for is in it.
function describe(workbook) {
  return workbook.sheets.map((sheet) => `${sheet.name}=${sheet.rows.length}`).join('  ')
}

export async function exportWorkbookCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.error) {
    io.error(`${options.error}\n\n${USAGE}`)
    return 2
  }

  const records = readDurableRecords({
    mainRoot: options.mainRoot || resolveMainRepoRoot(),
    skill: options.skill || null,
    feature: options.feature || null,
  })

  // Counted from the BUILT workbook, not from the files read. `<main-root>/runs/`
  // is a directory an operator can put things in, and a JSON file there that is
  // not a run report is dropped by the row builder — reporting the file count
  // would claim runs the workbook does not contain.
  const workbook = buildWorkbook(records)
  const runs = workbook.sheets.find((sheet) => sheet.name === 'Runs').rows.length
  if (runs === 0) {
    io.error('NO_DURABLE_RECORDS: nothing under <main-root>/runs/ matched. '
      + 'Run each skill\'s runReportCli first — a run with no durable record is absent from the workbook, never half-present.')
    return 3
  }

  await writeWorkbookFile(workbook, options.out, { created: options.createdAt || null })
  io.log(`${options.out}  ${runs} run(s)  ${describe(workbook)}`)
  return 0
}

if (isMainModule(import.meta.url)) {
  exportWorkbookCli().then((code) => process.exit(code))
}
