#!/usr/bin/env node
// MANUAL fixture-refresh tool for the frozen coverage-contract plan snapshots
// and the seedNormalizer seed (drift-remediation plan §2.4).
//
// This is operator tooling. It is NEVER invoked by a test, and it never
// overwrites a committed expectation as a side effect of a test run: writing
// into the committed fixture directory requires an explicit `--apply`.
//
// Modes
// -----
//   --check                 (default) Recompute each committed fixture's SHA-256
//                           and pins and compare them with its provenance.json.
//                           Read-only. Exit 1 on any divergence.
//
//   --from KEY=<path> ...   Stage candidate fixture bytes from reviewed source
//                           artifacts. Without --apply the candidates and their
//                           recomputed pins are written to a review directory
//                           and NOTHING under the fixture dir is touched.
//
//   --apply                 With --from, write the reviewed candidates and their
//                           regenerated provenance into the committed fixture
//                           directory. Diff-review the result before committing.
//
// Refresh procedure (grill decision 14 — manual, diff-reviewed, checksum-updated):
//   1. Identify the LAST HUMAN-REVIEWED artifact for the feature. Never grab
//      arbitrary local output/ bytes.
//   2. Run with --from to stage candidates; read the printed pin delta.
//   3. Scan the candidate for secrets/internal data before going further.
//   4. Re-run with --apply, then `git diff` the fixture and provenance.
//
// Pins are recomputed MECHANICALLY by scripts/test/support/coverageContractPins.mjs
// — the same module the smoke test asserts with. Never edit a pin by hand to
// preserve an old number, and never weaken parser or coverage semantics to keep
// one; a changed pin means the reviewed bytes changed.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computePins } from './test/support/coverageContractPins.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CODE_ROOT = resolve(SCRIPT_DIR, '../../..')
const FIXTURE_ROOT = join(SCRIPT_DIR, 'test', 'fixtures', 'coverage-contract-real-plans')
const DEFAULT_REVIEW_DIR = join(resolveMainRepoRoot({ env: process.env }), 'output', 'fixture-refresh', 'coverage-contract-real-plans')

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

// ---- pure helpers -------------------------------------------------------

function parseArgs(argv) {
  const from = new Map()
  let apply = false
  let check = false
  let reviewDir = DEFAULT_REVIEW_DIR

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--apply') { apply = true; continue }
    if (arg === '--check') { check = true; continue }
    if (arg === '--review-dir') {
      const dir = argv[i += 1]
      // Without this, a trailing `--review-dir` resolves to '' -> cwd, and
      // staging would scatter <KEY>/qa_plan_final.md into the repository root.
      if (!dir || dir.startsWith('--')) throw new Error('--review-dir requires a directory')
      reviewDir = resolve(dir)
      continue
    }
    if (arg === '--from') {
      const spec = argv[i += 1] ?? ''
      const eq = spec.indexOf('=')
      if (eq < 1) throw new Error(`--from expects KEY=<path>, got "${spec}"`)
      from.set(spec.slice(0, eq), resolve(spec.slice(eq + 1)))
      continue
    }
    throw new Error(`Unknown option: ${arg}`)
  }
  // --check is the default when no source is staged. It is also HONOURED
  // alongside --from: an operator who asks to verify must get a verification,
  // never a silent write with a green exit.
  return { from, apply, check: check || from.size === 0, checkRequested: check, reviewDir }
}

function pinLines(pins) {
  return Object.entries(pins).map(([k, v]) => `    ${k}: ${v}`).join('\n')
}

function diffPins(before, after) {
  if (!before) return Object.keys(after).map((k) => `    ${k}: (new) -> ${after[k]}`)
  return Object.keys(after)
    .filter((k) => before[k] !== after[k])
    .map((k) => `    ${k}: ${before[k]} -> ${after[k]}`)
}

// ---- I/O edges ----------------------------------------------------------

function fixtureDirs() {
  if (!existsSync(FIXTURE_ROOT)) return []
  return readdirSync(FIXTURE_ROOT)
    .filter((name) => statSync(join(FIXTURE_ROOT, name)).isDirectory())
    .sort()
}

function readProvenance(dir) {
  const path = join(dir, 'provenance.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}

function runCheck() {
  const dirs = fixtureDirs()
  if (dirs.length === 0) {
    console.error(`No fixtures found under ${relative(CODE_ROOT, FIXTURE_ROOT)}`)
    return 1
  }

  let failures = 0
  for (const key of dirs) {
    const dir = join(FIXTURE_ROOT, key)
    const provenance = readProvenance(dir)
    if (!provenance) {
      console.error(`✗ ${key}: provenance.json is missing`)
      failures += 1
      continue
    }

    const fixturePath = join(dir, provenance.fixture_file)
    if (!existsSync(fixturePath)) {
      console.error(`✗ ${key}: fixture file ${provenance.fixture_file} is missing`)
      failures += 1
      continue
    }

    const bytes = readFileSync(fixturePath)
    const actualSha = sha256(bytes)
    if (actualSha !== provenance.fixture_sha256) {
      console.error(`✗ ${key}: fixture SHA-256 diverged from provenance`)
      console.error(`    provenance: ${provenance.fixture_sha256}`)
      console.error(`    actual:     ${actualSha}`)
      failures += 1
      continue
    }

    const pins = computePins(bytes.toString('utf8'))
    const drift = diffPins(provenance.pins, pins)
    if (drift.length > 0) {
      console.error(`✗ ${key}: recomputed pins diverged from provenance`)
      drift.forEach((line) => console.error(line))
      failures += 1
      continue
    }

    console.log(`✓ ${key}: sha256 ${actualSha.slice(0, 16)}… and ${Object.keys(pins).length} pins match provenance`)
  }
  return failures === 0 ? 0 : 1
}

function runStage({ from, apply, reviewDir }) {
  const outRoot = apply ? FIXTURE_ROOT : reviewDir
  mkdirSync(outRoot, { recursive: true })

  for (const [key, sourcePath] of from) {
    if (!existsSync(sourcePath)) throw new Error(`${key}: source not found at ${sourcePath}`)

    const bytes = readFileSync(sourcePath)
    const pins = computePins(bytes.toString('utf8'))
    const existing = readProvenance(join(FIXTURE_ROOT, key))

    const outDir = join(outRoot, key)
    mkdirSync(outDir, { recursive: true })
    const fixtureFile = existing?.fixture_file ?? 'qa_plan_final.md'
    writeFileSync(join(outDir, fixtureFile), bytes)

    const provenance = {
      feature_key: key,
      fixture_file: fixtureFile,
      fixture_sha256: sha256(bytes),
      contract_purpose: existing?.contract_purpose
        ?? 'Frozen real-plan snapshot for the coverage-contract v2 smoke test.',
      source: {
        // The ACTUAL source these bytes came from. Carrying forward the previous
        // record's run_path would emit provenance that names one artifact while
        // hashing another — a provenance record that lies is worse than none,
        // and both --check and fixtureProvenance.test.mjs would still pass.
        run_path: relative(CODE_ROOT, sourcePath),
        generated_at: statSync(sourcePath).mtime.toISOString(),
        sha256: sha256(bytes),
        // The human-review narrative cannot be regenerated. It is preserved when
        // the bytes are unchanged, and REPLACED WITH A REVIEW MARKER when they
        // are not, so a refresh can never silently inherit the previous
        // artifact's rationale.
        ...(existing?.source?.sha256 === sha256(bytes)
          ? {
            ...(existing.source.source_checkout ? { source_checkout: existing.source.source_checkout } : {}),
            ...(existing.source.selection_rationale ? { selection_rationale: existing.source.selection_rationale } : {}),
            redaction: existing.source.redaction,
          }
          : {
            source_checkout: 'TODO(review): record which checkout these bytes came from',
            selection_rationale: 'TODO(review): state why THESE bytes are the last human-reviewed artifact',
            redaction: 'TODO(review): re-run the secret/internal-data scan and record the outcome',
          }),
      },
      recompute_command:
        'node skills/qa-browser-test/scripts/refreshCoverageContractFixtures.mjs --check',
      pins,
    }
    writeFileSync(join(outDir, 'provenance.json'), `${JSON.stringify(provenance, null, 2)}\n`)

    const bytesChanged = existing != null && existing.fixture_sha256 !== sha256(bytes)
    const drift = diffPins(existing?.pins, pins)
    console.log(`${apply ? 'APPLIED' : 'STAGED '} ${key} -> ${relative(CODE_ROOT, outDir)}`)
    console.log(`  sha256: ${provenance.fixture_sha256}`)
    console.log(`  pins:\n${pinLines(pins)}`)
    console.log(drift.length > 0 ? `  PIN DELTA vs committed:\n${drift.join('\n')}` : '  pin delta vs committed: none')
    if (bytesChanged) {
      console.log('  NOTE: fixture BYTES changed. Identical pins do not mean an identical artifact —')
      console.log('        diff the fixture and complete the TODO(review) provenance fields before committing.')
    }
  }

  if (!apply) {
    console.log('\nNothing under the committed fixture directory was modified.')
    console.log('Review the staged bytes and pin delta, scan for secrets, then re-run with --apply.')
  }
  return 0
}

function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(err.message)
    return 2
  }
  try {
    // --check wins over --from: verification is read-only and must not be
    // silently swallowed by a staging request on the same command line.
    if (opts.checkRequested) {
      if (opts.from.size > 0) {
        console.error('--check is read-only and cannot be combined with --from; refusing to stage.')
        return 2
      }
      return runCheck()
    }
    return opts.from.size > 0 ? runStage(opts) : runCheck()
  } catch (err) {
    console.error(err.message)
    return 2
  }
}

process.exit(main())
