// Phase 3 RCA generation — a two-pass dispatch/resume protocol.
//
// Pass 1 decides which issues still need an RCA, clears any stale output so a
// later pass cannot mistake it for this run's work, and emits ONE spawn manifest
// naming the rca-writer subagent per issue. The orchestrating agent dispatches
// them and re-enters.
//
// Pass 2 finds the outputs on disk and writes spawn-results.json — completed for
// every landed file, failed for every one that never arrived.
//
// This module used to run the generation itself by piping each prompt to a local
// LLM CLI. That path is gone (CLAUDE.md "Spawn Bridge"), and the shell's own
// inline jq manifest went with it: the shell branch ignored --reuse entirely, so
// an operator asking to reuse yesterday's RCAs regenerated all of them.
import { readFile, writeFile } from 'fs/promises'
import { existsSync, mkdirSync, rmSync } from 'fs'
import { dirname, join } from 'path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

/** The manifest pass 1 writes; its presence is what makes pass 2 a resume. */
export const SPAWN_MANIFEST_BASENAME = '.orch-manifest.json'

// Pure: check if reuse is applicable for this output file
export function shouldReuse(outputFile, reuse) {
  return reuse === true && existsSync(outputFile)
}

// Pure: build normalized result object
export function normalizeResult(issueKey, outputFile, status, error) {
  return { issueKey, outputFile, status, error }
}

/**
 * Pure: the spawn manifest for a set of issues.
 *
 * An issue with no output file is DROPPED rather than emitted with an empty
 * `output_file`: the orchestrator treats a missing output as "not done yet" and
 * would re-spawn that request on every resume, forever.
 */
export function buildRcaSpawnManifest(issues) {
  const requests = (Array.isArray(issues) ? issues : [])
    .filter((issue) => issue && String(issue.rca_output_file || '').trim() !== '')
    .map((issue) => buildDispatchRequest({
      agentName: 'rca-writer',
      args: {
        task:
          `Generate an RCA for Jira issue ${issue.issue_key}. ` +
          `Read the issue context from ${issue.rca_input_file} and write the RCA to ${issue.rca_output_file}.`,
        label: issue.issue_key,
        mode: 'run',
        runtime: 'subagent',
        output_file: issue.rca_output_file,
      },
    }))
  return { requests }
}

// I/O: pass-2 verdict for one issue. An output that never landed is FAILED and
// named — the whole point of the resume pass is that a missing RCA is visible.
function resumeResult(issue) {
  return existsSync(issue.rca_output_file)
    ? normalizeResult(issue.issue_key, issue.rca_output_file, 'completed', null)
    : normalizeResult(issue.issue_key, issue.rca_output_file, 'failed',
      `no output at ${issue.rca_output_file} after dispatch`)
}

async function writeResults(outputFile, results) {
  mkdirSync(dirname(outputFile), { recursive: true })
  await writeFile(outputFile, `${JSON.stringify({
    generated_at: new Date().toISOString(),
    total_issues: results.length,
    results,
  }, null, 2)}\n`, 'utf8')
}

/**
 * I/O: generate RCAs for every issue in a generation manifest.
 * Manifest: { issues: [{ issue_key, rca_input_file, rca_output_file }] }
 *
 * @returns {Promise<{manifestPath: ?string, results: Array<object>}>} manifestPath
 *   is non-null exactly when the caller must dispatch and re-enter.
 */
export async function generateRcas(manifestFile, outputFile, opts = {}) {
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  const issues = manifest.issues ?? []
  const spawnManifestPath = join(dirname(outputFile), SPAWN_MANIFEST_BASENAME)

  if (existsSync(spawnManifestPath)) {
    const results = issues.map(resumeResult)
    await writeResults(outputFile, results)
    return { manifestPath: null, results }
  }

  const reused = issues.filter((issue) => shouldReuse(issue.rca_output_file, opts.reuse))
  const pending = issues.filter((issue) => !reused.includes(issue))

  // Without --reuse the intent is to regenerate, so a pre-existing output is
  // cleared HERE. Otherwise pass 2 would find it and report a stale document as
  // this run's freshly generated RCA.
  for (const issue of pending) {
    if (existsSync(issue.rca_output_file)) rmSync(issue.rca_output_file, { force: true })
  }

  const spawnManifest = buildRcaSpawnManifest(pending)
  if (spawnManifest.requests.length === 0) {
    const results = reused.map((issue) => normalizeResult(issue.issue_key, issue.rca_output_file, 'reused', null))
    await writeResults(outputFile, results)
    return { manifestPath: null, results }
  }

  mkdirSync(dirname(spawnManifestPath), { recursive: true })
  await writeFile(spawnManifestPath, `${JSON.stringify(spawnManifest, null, 2)}\n`, 'utf8')
  return { manifestPath: spawnManifestPath, results: [] }
}

if (isMainModule(import.meta.url)) {
  const [manifestFile, outputFile, ...flags] = process.argv.slice(2)
  const reuse = flags.includes('--reuse')
  if (!manifestFile || !outputFile) {
    console.error('Usage: generate-rcas.mjs <manifest.json> <output.json> [--reuse]')
    process.exit(1)
  }
  generateRcas(manifestFile, outputFile, { reuse })
    .then(({ manifestPath }) => {
      if (manifestPath) console.log(`SPAWN_MANIFEST: ${manifestPath}`)
      process.exit(0)
    })
    .catch(err => { console.error(err.message); process.exit(1) })
}
