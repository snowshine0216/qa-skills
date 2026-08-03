#!/usr/bin/env node
import { ingestLocalFrameEvidence } from './localFrameEvidence.mjs'

const [featureId, sourceDir, runDir] = process.argv.slice(2)

try {
  const result = await ingestLocalFrameEvidence({ featureId, sourceDir, runDir, declaredBy: 'cli' })
  console.log(`LOCAL_FIGMA_FRAMES_READY: ${result.manifestPath} (${result.manifest.frames.length} PNGs)`)
} catch (error) {
  console.error(`LOCAL_FIGMA_FRAMES_INVALID: ${error?.message || error}`)
  process.exitCode = 1
}
