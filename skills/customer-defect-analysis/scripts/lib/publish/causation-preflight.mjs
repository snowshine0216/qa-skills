import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { dirname } from 'node:path'
import { assertPublishableArtifacts } from '../causation/validate-artifacts.mjs'
import { assertEvidenceArtifacts } from './evidence-files.mjs'
import { deriveRunRoot, readCausationArtifacts } from './publish-artifacts.mjs'
import { assertWorkflowArtifacts } from './workflow-preflight.mjs'

export { assertEvidenceArtifacts } from './evidence-files.mjs'
export { deriveRunRoot, readCausationArtifacts } from './publish-artifacts.mjs'

export function preflightPaths({ findingsPath, causationPath, runRoot }) {
  const resolvedRunRoot = deriveRunRoot({ findingsPath, causationPath, runRoot })
  const artifacts = readCausationArtifacts({ findingsPath, causationPath })
  assertPublishableArtifacts(artifacts)
  assertWorkflowArtifacts({
    analysisDir: dirname(causationPath),
    ledger: artifacts.ledger,
    markdown: artifacts.markdown,
  })
  assertEvidenceArtifacts({
    causationPath,
    findingsPath,
    ledger: artifacts.ledger,
    runRoot: resolvedRunRoot,
  })
  return artifacts.findingsBytes
}

function main(argv) {
  const [findingsPath, causationPath, runRoot] = argv
  if (!findingsPath || !causationPath) throw new Error('findings and causation paths are required')
  const findingsBytes = preflightPaths({ findingsPath, causationPath, runRoot })
  process.stdout.write(findingsBytes)
}

if (isMainModule(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
