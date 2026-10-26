import { readFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { bundle, harness } from '../../biIntake/fixtures.mjs'

const h = await harness([bundle('BCFR-9150')], { baseline: false })
const { currentCommit: _unusedOverride, ...options } = h.options
const { refreshHour } = await import(pathToFileURL(process.argv[2]).href)
try {
  const result = await refreshHour({ ...options,
    jiraReads: { ...options.jiraReads, request: async () => { throw new Error('unexpected_network') } },
  })
  const published = JSON.parse(await readFile(result.projectionPath, 'utf8'))
  process.stdout.write(JSON.stringify({ status: result.result.status, reused: result.reused,
    versionBundleId: result.state.versionBundleId, phases: result.state.phases.phases,
    published, requests: h.requests, hydrated: h.hydrated, posted: h.posted.length }))
} catch (error) {
  process.stdout.write(JSON.stringify({ error: error.message, requests: h.requests, hydrated: h.hydrated }))
} finally {
  await rm(h.outputDir, { recursive: true, force: true })
}
