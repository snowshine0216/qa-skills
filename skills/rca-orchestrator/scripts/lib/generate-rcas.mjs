import { readFile, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { mkdirSync } from 'fs'
import { dirname } from 'path'
import { callBridge } from '../../../../lib/spawn-bridge.mjs'
import { buildRcaPrompt } from '../../../rca/scripts/lib/build-rca-prompt.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// Pure: check if reuse is applicable for this output file
export function shouldReuse(outputFile, reuse) {
  return reuse === true && existsSync(outputFile)
}

// Pure: build normalized result object
export function normalizeResult(issueKey, outputFile, status, error) {
  return { issueKey, outputFile, status, error }
}

// I/O: generate RCA for one issue
async function generateOne(issueKey, inputFile, outputFile, opts) {
  if (shouldReuse(outputFile, opts.reuse)) {
    return normalizeResult(issueKey, outputFile, 'reused', null)
  }

  try {
    const issueData = JSON.parse(await readFile(inputFile, 'utf8'))
    const prompt = buildRcaPrompt(issueData)
    const rca = await callBridge(prompt)
    mkdirSync(dirname(outputFile), { recursive: true })
    await writeFile(outputFile, rca, 'utf8')
    return normalizeResult(issueKey, outputFile, 'completed', null)
  } catch (err) {
    return normalizeResult(issueKey, outputFile, 'failed', err.message)
  }
}

// I/O: generate RCAs for all issues listed in a manifest JSON file
// Manifest: { issues: [{ issue_key, rca_input_file, rca_output_file }] }
// Writes results to outputFile as JSON.
export async function generateRcas(manifestFile, outputFile, opts = {}) {
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  const issues = manifest.issues ?? []

  const results = []
  for (const issue of issues) {
    const result = await generateOne(
      issue.issue_key,
      issue.rca_input_file,
      issue.rca_output_file,
      opts,
    )
    results.push(result)
  }

  const output = {
    generated_at: new Date().toISOString(),
    total_issues: results.length,
    results,
  }

  mkdirSync(dirname(outputFile), { recursive: true })
  await writeFile(outputFile, JSON.stringify(output, null, 2) + '\n', 'utf8')
}

if (isMainModule(import.meta.url)) {
  const [manifestFile, outputFile, ...flags] = process.argv.slice(2)
  const reuse = flags.includes('--reuse')
  if (!manifestFile || !outputFile) {
    console.error('Usage: generate-rcas.mjs <manifest.json> <output.json> [--reuse]')
    process.exit(1)
  }
  generateRcas(manifestFile, outputFile, { reuse })
    .then(() => process.exit(0))
    .catch(err => { console.error(err.message); process.exit(1) })
}
