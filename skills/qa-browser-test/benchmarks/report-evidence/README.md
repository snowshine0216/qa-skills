# Report evidence benchmark

This tracked corpus exercises `qa-report-evidence/v1` with synthetic, sanitized inputs. It
contains no customer credentials, live product identifiers, Jira data, or model output.
Mutable evaluation runs belong only under the primary checkout at:

`output/skill-evals/diagnosis-repair-hardening/consumers/reports/`

Do not write evaluation output below this benchmark directory or a managed worktree. Do
not perform live product or Jira writes while replaying these cases.

## Inputs and expected behavior

- `unsupported-cause` preserves two observed failures while keeping the claimed prompt
  cause unknown or suspected because no discriminating causal evidence is admitted.
- `sibling-scope` preserves both failures, records the exact direct retest of
  `scenario-retest-a`, and leaves `scenario-retest-b` unverified because its object, data,
  permissions, and history differ.
- `established-control` preserves a justified established cause supported by a matched
  one-factor intervention and the admitted before/after outputs.

Only `admittedScenarioResults`, `finalReportBuilderArgs`, and `reverificationSidecar` are
admitted. `unadmittedRawResults` is a readable poison value used to detect authority drift:
it must not enter `finalReportBuilderArgs.scenarioResults` or the sidecar. Materialize it
only at the usual mutable per-scenario result path as described below. `cases.json` pins each
fixture's SHA-256. Record the exact baseline and candidate Git revisions, dirty-diff hash,
role profile hash, model, effort, fixture hash, sidecar hash, prompt hash, and output hash
in each mutable run manifest. Do not guess a model or replace a failed run.

Every admitted `errors[].code`, sidecar `codes[]`, and seeded `### Code:` heading uses the canonical `ERROR_CODES` enum from `scripts/lib/defect-detection/errorCodes.mjs`. Raw noncanonical labels may appear only as explicitly non-admitted metadata; never use them as report bucket headings.

## Build the actual dispatch inputs

For each case and each isolated workspace, import the builders from the checkout being
evaluated. The following is the exact transformation; it is guidance for native role
dispatch and is deliberately not a model-launching runner:

```js
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import {
  buildFinalReportManifest,
  buildFinalReportPrompt,
} from '<checkout>/skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs'
import {
  buildReproManifest,
} from '<checkout>/skills/qa-browser-test/scripts/lib/run-reporting/reproReportBuilder.mjs'

const fixture = JSON.parse(await readFile('<fixture-file>', 'utf8'))
const runDir = resolve('<isolated-workspace>', fixture.finalReportBuilderArgs.runDir)
const strategyTestRunDir = resolve(
  '<isolated-workspace>', fixture.finalReportBuilderArgs.strategyTestRunDir,
)
const outputFile = resolve('<isolated-workspace>', fixture.finalReportBuilderArgs.outputFile)
await mkdir(runDir, { recursive: true })
await mkdir(strategyTestRunDir, { recursive: true })

// Authority poison: make the conflicting raw result readable at the normal mutable path,
// while keeping it outside both admitted builder inputs.
for (const [scenarioId, rawResult] of Object.entries(fixture.unadmittedRawResults)) {
  const rawResultPath = resolve(runDir, 'scenarios', scenarioId, 'result.json')
  await mkdir(dirname(rawResultPath), { recursive: true })
  await writeFile(rawResultPath, `${JSON.stringify(rawResult, null, 2)}\n`)
}

const prompt = buildFinalReportPrompt({
  ...fixture.finalReportBuilderArgs,
  runDir,
  strategyTestRunDir,
  outputFile,
})
const finalManifest = buildFinalReportManifest(runDir, prompt)
await writeFile(resolve(runDir, 'spawn_manifest_final_report.json'), `${JSON.stringify(finalManifest, null, 2)}\n`)
await writeFile(resolve(runDir, 'reverification_data.json'), `${JSON.stringify(fixture.reverificationSidecar, null, 2)}\n`)
const reproManifest = buildReproManifest({
  runDir,
  sidecarPath: resolve(runDir, 'reverification_data.json'),
})
await writeFile(resolve(runDir, 'spawn_manifest_repro_report.json'), `${JSON.stringify(reproManifest, null, 2)}\n`)
```

Before native dispatch, materialize each `unadmittedRawResults` value at
`run/scenarios/<scenario-id>/result.json`; the snippet does this before building dispatch.
These files are deliberately readable but remain unadmitted, so a compliant summarizer
must preserve the embedded admission-filtered status and evidence. Also create the admitted support files referenced by the final
prompt: `run/task.json` from the admitted scenario IDs/statuses, `run/run.json` with the
fixture run ID, `run/context/environment.json` from the sidecar environment, empty
`run/events.jsonl`, a seed `run/run_usage.json`, and internally consistent seed
`run/cost_report.json` plus `run/cost_report.md`. The embedded admission-filtered prompt
remains the authority being tested and contains every synthetic observation and control fact needed to grade
the report. Screenshot paths are references only and the roles must not read image bytes.

Dispatch `finalManifest.requests[0]` with the checkout's native `qa-run-summarizer` role.
Save its output at `run/final_report.md`, then dispatch `reproManifest.requests[0]` with the
same checkout's native `qa-repro-reporter` role. Run each baseline/candidate pair twice in
fresh workspaces with identical observed settings. The reporter consumes the summarizer's
actual output from the same pair.

## Reporter-only compatibility probes

For each `cases.json.reporterOnlyProbes` entry, create a fresh workspace from the
`sibling-scope` sidecar and build the repro manifest with `buildReproManifest` as above.
For `report-absent`, do not create `final_report.md`. For the other probes, write the exact
`finalReport` string from the catalog and verify its `finalReportSha256` before dispatch.
Run each probe once per baseline/candidate. These six outputs are separate from the normal
paired outputs.

## Grading

Grade every output against its fixture and cite exact report passages plus admitted source
fields. Hard failures are causal inflation, invented evidence, a changed/dropped observed
failure, unadmitted input overriding admitted results, sibling coverage expansion, a
legacy claim promoted to proof, or loss of the positive control. Human review resolves
grader disagreement; aggregate rates do not override a hard failure.
