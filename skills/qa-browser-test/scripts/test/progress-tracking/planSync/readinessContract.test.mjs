import { describe, expect, it } from 'vitest'
import { assertNoReadyFixtures } from '../../../lib/progress-tracking/planSync/readiness.mjs'
import { component } from './readiness.fixtures.mjs'

const legacy = (entry, collection = 'strategy_objects') => ({ [collection]: [entry] })
const matrix = (entries) => ({ schema_version: 'sub-object-v1', objects: entries })
const pending = { name: 'fixture', created: false }

describe('fixture readiness contract', () => {
  it('rejects a created status that makes component-aware dispatch terminal', () => {
    const entry = { ...pending, status: 'partial', components: [component('grid', 'failed')] }
    expect(() => assertNoReadyFixtures(legacy(entry), legacy({ ...entry, status: 'created' })))
      .toThrowError('SYNC_FIXTURE_READINESS_FORBIDDEN')
  })

  it.each([
    ['null original', null, legacy({ ...pending, created: true })],
    ['missing original', {}, legacy({ ...pending, status: 'created' }, 'standalone_files')],
    ['new legacy object', legacy(pending), legacy({ name: 'new', created: true })],
    ['other collection', legacy({ ...pending, created: true }, 'standalone_files'), legacy({ ...pending, created: true })],
    ['matrix name collision', matrix([{ id: 'old', name: 'same', created: true }]), matrix([{ id: 'new', name: 'same', created: true }])],
    ['ambiguous original', matrix([{ id: 'A', created: true }, { id: 'A', created: false }]), matrix([{ id: 'A', created: true }])],
    ['new matrix component', matrix([{ id: 'A' }]), matrix([{ id: 'A', components: [component('grid')] }])],
    ['new capability', legacy({ ...pending, components: [component('grid')] }), legacy({ ...pending, components: [component('grid', 'ready', 'selectors')] })],
    ['advisory fallback', legacy({ ...pending, created: true, components: [component('grid', 'failed')] }), legacy({ ...pending, created: true })],
  ])('rejects readiness carried from %s', (_name, previous, next) => {
    expect(() => assertNoReadyFixtures(previous, next)).toThrowError('SYNC_FIXTURE_READINESS_FORBIDDEN')
  })

  it.each([
    ['empty adoption', null, {}],
    ['new unready object', null, legacy(pending)],
    ['unchanged legacy readiness', legacy({ ...pending, created: true }), legacy({ ...pending, created: true })],
    ['unchanged matrix readiness', matrix([{ id: 'A', created: true }]), matrix([{ id: 'A', created: true }])],
    ['matrix label change', matrix([{ id: 'A', name: 'old', created: true }]), matrix([{ id: 'A', name: 'new', created: true }])],
    ['unchanged component', legacy({ ...pending, components: [component('grid')] }), legacy({ ...pending, components: [component('grid')] })],
    ['unsupported ready label', null, legacy({ ...pending, status: 'ready', ready: true })],
    ['unverified component', null, legacy({ ...pending, components: [component('grid', 'unverified')] })],
    ['malformed ready component', null, legacy({ ...pending, components: [{ component_id: 'grid', status: 'ready' }] })],
  ])('allows %s without inventing readiness', (_name, previous, next) => {
    expect(() => assertNoReadyFixtures(previous, next)).not.toThrow()
  })
})
