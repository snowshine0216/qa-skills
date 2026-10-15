import { runWeeklyAlignment, continueWeeklyAlignment, readWeeklyAlignment, reviewWeeklyAlignment,
  correctWeeklyAlignment, importWeeklyAlignment } from '../../../../../lib/q4-workflow/reporting/weekly/workflow.mjs'
import { reviewFailure } from '../../../../../lib/q4-workflow/review/failure.mjs'
import { parseArguments } from './arguments.mjs'
import { readInput, cliDependencies, publishArtifacts, loadAuthoredFiles, retainPendingManifest } from './io.mjs'
import { authoringManifest } from '../../../../../lib/q4-workflow/reporting/shared/authoring.mjs'

const operations = { start: runWeeklyAlignment, resume: continueWeeklyAlignment, read: readWeeklyAlignment,
  review: reviewWeeklyAlignment, correct: correctWeeklyAlignment, import: importWeeklyAlignment }
export async function runCli(argv, injected) {
  let result
  try {
    const options = parseArguments(argv)
    const dependencies = injected ?? cliDependencies(options)
    const supplied = options.mode === 'read' ? options.read : await readInput(options.inputPath)
    const request = supplied.authored ? { ...supplied, authored: await loadAuthoredFiles(supplied.authored, dependencies.artifactRoot) } : supplied
    result = await operations[options.mode](request, dependencies)
    if (result.exitCode !== 0) return result
    const complete = result.snapshot?.phase === 'awaiting-authoring' && !result.manifest ?
      { ...result, manifest: authoringManifest(result.snapshot) } : result
    const publication = await retainPendingManifest(complete, dependencies.artifactRoot)
    const artifacts = await publishArtifacts(publication, dependencies.artifactRoot)
    if (artifacts.manifest) (dependencies.emit ?? (line => process.stdout.write(line + '\n')))(`SPAWN_MANIFEST: ${artifacts.manifest}`)
    return { ...publication, artifacts }
  } catch (error) {
    return { ...reviewFailure(error), ...(result?.save ? { save: result.save, outputStatus: 'failed' } : {}) }
  }
}
