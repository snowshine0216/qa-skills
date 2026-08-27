import { scenarioOutputBlock } from './scenarioOutputContract.mjs'
import { unitRelativePaths } from '../unit-commit/unitContainer.mjs'
import { screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { ERROR_CODES } from '../defect-detection/errorCodes.mjs'

const escapeShellDoubleQuoted = (value) => String(value).replace(/[\\"$`]/g, '\\$&')

export function screenshotBlock({ writeDir, citationPrefix } = {}) {
  if (typeof writeDir !== 'string' || writeDir.length === 0) {
    throw new Error('screenshotLocation.screenshotBlock: writeDir is required')
  }
  if (typeof citationPrefix !== 'string' || citationPrefix.length === 0) {
    throw new Error('screenshotLocation.screenshotBlock: citationPrefix is required')
  }
  const safeWriteDir = escapeShellDoubleQuoted(writeDir)
  return `## Screenshot Location

Write every screenshot to the pinned Playwright staging directory with a 3-digit prefix and kebab-case slug:

\`\`\`bash
playwright-cli screenshot --filename="${safeWriteDir}/001-login.png"
\`\`\`

Use that absolute staging path on every capture. In result JSON cite the canonical run-relative path \`${citationPrefix}/001-login.png\`. The orchestrator copies the exact basename into canonical storage.`
}

export function outputAndScreenshotBlocks({ scenarioId, outputDir, sessionOwnerDir, c3Enabled = false }) {
  const prefix = unitRelativePaths('scenario', scenarioId).screenshotsDir
  const output = scenarioOutputBlock({
    scenarioId,
    outputDir,
    errorCodes: ERROR_CODES,
    screenshotPathPrefix: prefix,
    defectCandidates: c3Enabled,
  })
  if (!outputDir) return `${output}\n`
  const route = screenshotHopPaths({ sessionOwnerDir, runDir: outputDir, kind: 'scenario', unitId: scenarioId })
  return `${output}\n\n${screenshotBlock(route)}\n`
}
