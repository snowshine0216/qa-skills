import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { dirname } from 'node:path'
import { assertPublishableArtifacts } from '../causation/validate-artifacts.mjs'
import { assertEvidenceArtifacts } from './evidence-files.mjs'
import { deriveRunRoot, readCausationArtifacts } from './publish-artifacts.mjs'
import { assertWorkflowArtifacts } from './workflow-preflight.mjs'

export { assertEvidenceArtifacts } from './evidence-files.mjs'
export { deriveRunRoot, readCausationArtifacts } from './publish-artifacts.mjs'

export function parsePreflightArgv(argv) {
  const publishFiles = []
  const rest = []
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--file') {
      publishFiles.push(argv[i + 1] ?? '')
      i += 1
      continue
    }
    rest.push(argv[i])
  }
  return { publishFiles, rest }
}

export function preflightPaths({ findingsPath, causationPath, runRoot, publishFiles = [] }) {
  const resolvedRunRoot = deriveRunRoot({ findingsPath, causationPath, runRoot })
  const artifacts = readCausationArtifacts({ findingsPath, causationPath })
  assertPublishableArtifacts(artifacts)
  assertWorkflowArtifacts({
    analysisDir: dirname(causationPath),
    ledger: artifacts.ledger,
    markdown: artifacts.markdown,
    publishFiles,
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
  const { publishFiles, rest } = parsePreflightArgv(argv)
  const [findingsPath, causationPath, runRoot] = rest
  if (!findingsPath || !causationPath) throw new Error('findings and causation paths are required')
  const findingsBytes = preflightPaths({ findingsPath, causationPath, runRoot, publishFiles })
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
