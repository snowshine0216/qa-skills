import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { treeBindings } from './installation.mjs'
import { fcChain } from './fc-chain.mjs'
import { riskChain } from './risk-chain.mjs'
import { analyticChain, declareSeries } from './analytic-chain.mjs'
import { reportChain } from './report-chain.mjs'
import { resourcesChain } from './resources-chain.mjs'

export async function runInstalledPilot(f) {
  const original = fcChain(f), resources = resourcesChain(f, original)
  const fc = { ...original, current: resources.read }, risk = await riskChain(f, fc)
  const analytic = await analyticChain(f), inventory = await declareSeries(f, analytic, fc.first.workId)
  const fcRef = { id: fc.current.id, revisionId: fc.current.headRevisionId, digest: fc.current.save.digest }
  const concernRef = { id: risk.concern.id, revisionId: risk.concern.headRevisionId, digest: risk.concern.save.digest }
  const weekly = await reportChain(f, inventory, analytic, 'weekly', [fcRef, concernRef])
  const monthly = await reportChain(f, inventory, analytic, 'monthly', [fcRef, concernRef])
  return { fc, resources, risk, analytic, inventory, weekly, monthly }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [installed, outside, state, destination] = process.argv.slice(2)
  const f = { installed, outside, state, manifest: treeBindings(installed), module: name => import(pathToFileURL(join(installed, name)).href) }
  const result = await runInstalledPilot(f)
  writeFileSync(destination, JSON.stringify({ manifest: treeBindings(installed), result }, null, 2)+'\n')
  process.stdout.write(JSON.stringify({ status: 'software-walk-complete', workId: result.fc.first.workId,
    weekly: result.weekly.read.review.state, monthly: result.monthly.read.review.state,
    operationalProof: false, universalProductSelfTestFlag: false })+'\n')
}
