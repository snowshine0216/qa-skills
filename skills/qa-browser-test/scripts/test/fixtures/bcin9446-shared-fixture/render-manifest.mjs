#!/usr/bin/env node
// Apply exclusive clones over the bcin9446 fixture and print the operator markdown.
import { readFileSync } from 'node:fs'
import { applyExclusiveClones } from '../../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../../lib/object-provisioning/cloneSteps.mjs'
import { buildTestObjectManifest } from '../../../lib/object-provisioning/testObjectManifest.mjs'
import { renderTestObjectManifestMd } from '../../../lib/object-provisioning/testObjectManifestMd.mjs'

const FIXTURE_DIR = new URL('./', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const aggregate = readFixture('objects_aggregate.json')
const scenarios = readFixture('scenarios.json')
const inventoryManifest = readFixture('inventory_reuse_manifest.json')
const applied = applyExclusiveClones({
  aggregate, scenarios, buildCreationSteps: buildCloneCreationSteps,
}).aggregate
const manifest = buildTestObjectManifest({
  aggregate: applied,
  inventoryManifest,
  scenarios,
  runId: 'BCIN-9446',
  generatedAt: '2026-09-16T00:00:00.000Z',
})
process.stdout.write(renderTestObjectManifestMd(manifest))
