// Unit coverage for objectSpawnManifest.mjs's pure manifest document. The
// backward-compat pending_standalone_files / pending_strategy_objects
// projections are a published field contract, but the existing integration
// cases assert only `requests`, so nothing pinned WHICH fields cross the
// boundary — or that internal state deliberately does not.
import { describe, it, expect } from 'vitest'
import { buildLegacyObjectManifest } from '../../lib/object-provisioning/objectSpawnManifest.mjs'

const standaloneFile = () => ({
  name: 'sales.csv',
  target_path: '/tmp/sales.csv',
  format: 'csv',
  creation_spec: '12 rows, 3 columns',
  when_to_use: 'grid import scenarios',
  scenarios: ['S1'],
  status: 'pending',
  components: [{ component_id: 'c1' }],
})

const strategyObject = () => ({
  name: 'Sales Dashboard',
  object_type: 'dossier',
  target_location: '/Shared Reports',
  when_to_use: 'filter scenarios',
  creation_steps: ['open Workstation', 'add grid'],
  scenarios: ['S2'],
  status: 'partial',
  env_info: { role: 'admin' },
})

const build = (over = {}) => buildLegacyObjectManifest({
  orchestratorPreamble: 'PREAMBLE',
  standaloneRequests: [{ id: 'req-file' }],
  objectRequests: [{ id: 'req-obj' }],
  standaloneFiles: [standaloneFile()],
  strategyObjects: [strategyObject()],
  ...over,
})

describe('buildLegacyObjectManifest', () => {
  it('orders requests standalone-files-first, then strategy objects', () => {
    expect(build().requests).toEqual([{ id: 'req-file' }, { id: 'req-obj' }])
  })

  it('carries the orchestrator preamble', () => {
    expect(build().orchestrator_preamble).toBe('PREAMBLE')
  })

  it('projects standalone files to exactly six backward-compat fields', () => {
    const [file] = build().pending_standalone_files
    expect(Object.keys(file).sort()).toEqual(
      ['creation_spec', 'format', 'name', 'scenarios', 'target_path', 'when_to_use']
    )
    expect(file.name).toBe('sales.csv')
    expect(file.format).toBe('csv')
  })

  it('projects strategy objects to exactly six backward-compat fields', () => {
    const [obj] = build().pending_strategy_objects
    expect(Object.keys(obj).sort()).toEqual(
      ['creation_steps', 'name', 'object_type', 'scenarios', 'target_location', 'when_to_use']
    )
    expect(obj.object_type).toBe('dossier')
  })

  it('does NOT leak internal state across the boundary — status, components, env_info stay out', () => {
    const manifest = build()
    expect(manifest.pending_standalone_files[0].status).toBeUndefined()
    expect(manifest.pending_standalone_files[0].components).toBeUndefined()
    expect(manifest.pending_strategy_objects[0].status).toBeUndefined()
    expect(manifest.pending_strategy_objects[0].env_info).toBeUndefined()
  })

  it('emits every projected key even when the source entry omits it, as an explicit undefined', () => {
    const [obj] = build({ strategyObjects: [{ name: 'bare' }] }).pending_strategy_objects
    expect(Object.keys(obj).sort()).toEqual(
      ['creation_steps', 'name', 'object_type', 'scenarios', 'target_location', 'when_to_use']
    )
    expect(obj.name).toBe('bare')
    expect(obj.object_type).toBeUndefined()
  })

  it('handles empty collections without inventing entries', () => {
    const manifest = build({ standaloneRequests: [], objectRequests: [], standaloneFiles: [], strategyObjects: [] })
    expect(manifest.requests).toEqual([])
    expect(manifest.pending_standalone_files).toEqual([])
    expect(manifest.pending_strategy_objects).toEqual([])
  })
})
