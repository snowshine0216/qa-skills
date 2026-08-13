import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

/**
 * Build the QA review prompt for the testing plan draft.
 * output_file must be inside dispatch.args for spawn-stub.mjs compatibility
 * (spawn-stub reads req.dispatch.args.output_file and skips if falsy).
 */
export function buildPrompt(draftContent, runDir, issueKey) {
  const outputFile = join(runDir, 'context', 'plan_review_notes.md')
  return `Review this testing plan draft:

<draft-content>
${draftContent}
</draft-content>

Evaluate against these criteria. For each criterion, write PASS or list specific issues with line references.

1. **Coverage** — All functionality mentioned in the issue description is represented in FC or Exploratory steps. Repro steps from the issue are present.
2. **No Duplication** — No test step appears more than once. No duplicate section headings. Similar scenarios from multiple PRs are merged into a single step.
3. **Clarity** — Each FC step specifies an action AND expected outcome. Steps are unambiguous — a new tester can follow without asking questions.
4. **Reproducibility** — If the issue description contains numbered reproduction steps, they appear verbatim in the "Reproduction Steps" section.
5. **Risk Proportionality** — Step count matches risk level (critical: 6+, high: 4+, medium: 2+, low: 1+).

Output:
- A summary score 1–10 in the format "Score: N/10"
- A "## Reviewer Notes" block listing only failing criteria with specific line references

Write ONLY to the output file \`${outputFile}\` — do not edit the draft.
`
}

/**
 * Build the review spawn manifest.
 * Deviates from build_report_spawn_manifest.mjs reference intentionally:
 * output_file is in dispatch.args so spawn-stub.mjs processes the request.
 */
export function buildManifest(task, runDir, issueKey) {
  const outputFile = join(runDir, 'context', 'plan_review_notes.md')
  return {
    version: 1,
    source_kind: 'single-defects-analysis-review',
    count: 1,
    requests: [
      buildDispatchRequest({
        agentName: 'qa-reviewer',
        args: {
          label: `${issueKey}-review`,
          task,
          output_file: outputFile,
          mode: 'run',
          runtime: 'subagent',
        },
      }),
    ],
  }
}

async function main() {
  const [issueKey, runDir] = process.argv.slice(2)
  if (!issueKey || !runDir) {
    process.stderr.write('Usage: build_review_spawn_manifest.mjs <issue_key> <run_dir>\n')
    process.exit(1)
  }

  const draftPath = join(runDir, 'drafts', `${issueKey}_TESTING_PLAN_DRAFT.md`)
  const draftContent = await readFile(draftPath, 'utf8')
  const task = buildPrompt(draftContent, runDir, issueKey)
  const manifest = buildManifest(task, runDir, issueKey)

  const manifestPath = join(runDir, 'context', 'phase5_spawn_manifest.json')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`)
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`)
    process.exit(1)
  })
}
