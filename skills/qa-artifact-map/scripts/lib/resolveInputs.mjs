// skills/qa-artifact-map/scripts/lib/resolveInputs.mjs
//
// Parses + validates runPhase.mjs's CLI args into
// {outputFolderAbsPath, target, noSummary, issueKey}, throwing a FatalError
// (message + exitCode) on the first problem found — a missing/nonexistent
// output folder, a path that isn't a directory, an unrecognized --target
// value, or a target that can't be auto-detected.
//
// Unlike qa-plan-gap-miner's split resolveInputs.mjs (pure) / validateInputs.mjs
// (fs-checking, returns {ok, error}), this task's brief asks for ONE module that
// both parses and validates and THROWS — so both live here. `fs` and `cwd` are
// injected (default to real node:fs / process.cwd()) so this stays unit-testable
// without touching the real filesystem or importing the real target modules.
import { existsSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { detectTarget, getTarget } from '../../targets/registry.mjs'

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/
const MAX_FILENAME_BYTES = 255

export class FatalError extends Error {
  constructor(message, exitCode = 1) {
    super(message)
    this.exitCode = exitCode
  }
}

function fatal(message) {
  throw new FatalError(message)
}

function parseArgs(argv) {
  let outputFolder = null
  let targetName = null
  let noSummary = false

  let i = 0
  while (i < argv.length) {
    const arg = argv[i]
    if (arg === '--target') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        fatal('Error: --target requires a value')
      }
      targetName = argv[i + 1]
      i += 2
    } else if (arg === '--no-summary') {
      noSummary = true
      i++
    } else if (!arg.startsWith('--')) {
      outputFolder = arg
      i++
    } else {
      fatal(`Error: unknown flag '${arg}'`)
    }
  }

  if (!outputFolder) {
    fatal('Error: provide an <OUTPUT_FOLDER>. Run with --help for usage.')
  }

  return { outputFolder, targetName, noSummary }
}

export function resolveInputs(argv, { targets, cwd = process.cwd(), fs = { existsSync, statSync } } = {}) {
  const { outputFolder, targetName, noSummary } = parseArgs(Array.isArray(argv) ? argv : [])

  const outputFolderAbsPath = resolve(cwd, outputFolder)
  if (!fs.existsSync(outputFolderAbsPath)) {
    fatal(`Error: output folder not found at ${outputFolderAbsPath}`)
  }
  if (!fs.statSync(outputFolderAbsPath).isDirectory()) {
    fatal(`Error: output folder path is not a directory: ${outputFolderAbsPath}`)
  }

  const target = targetName
    ? getTarget(targetName, targets)
    : detectTarget(outputFolderAbsPath, targets)
  if (!target) {
    fatal(`Error: could not auto-detect target for ${outputFolderAbsPath}; specify --target <name>`)
  }

  const issueKey = basename(outputFolderAbsPath)
  if (CONTROL_CHARS_RE.test(issueKey)) {
    fatal('Error: output-folder basename must not contain control characters')
  }
  if (Buffer.byteLength(`artifact_map_${issueKey}.xlsx`, 'utf8') > MAX_FILENAME_BYTES) {
    fatal(`Error: output-folder basename exceeds the generated workbook filename limit (${MAX_FILENAME_BYTES} bytes)`)
  }

  return {
    outputFolderAbsPath,
    target,
    noSummary,
    issueKey,
  }
}
