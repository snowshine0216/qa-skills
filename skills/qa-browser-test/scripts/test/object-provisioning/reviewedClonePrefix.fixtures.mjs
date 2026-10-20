import { cloneFixture, patchClone } from './reviewedCloneOutcome.fixtures.mjs'
import { observation } from './reviewedCloneWitness.fixtures.mjs'

export const prefixBaselines = () => {
  const title = observation('title', 'ready', { notes: { reviewed: true } })
  const qualification = observation('qualification', 'ready', { notes: { reviewed: true } })
  const legacy = observation('legacy', 'unverified', { notes: { reviewed: true } })
  const bare = { ...observation('bare').verification, notes: 'reviewed bare' }
  return [
    [title, legacy, qualification, bare], [legacy, title, bare, qualification],
    [legacy, bare, title, qualification], [title, observation('title', 'unverified'), qualification, bare],
  ].map((components, index) => ({ index, components,
    baseline: patchClone(cloneFixture(), { components, created: false, status: 'partial' }) }))
}

export const prefixRetries = (components) => [
  { components: [observation('object_id')] },
  { components: [observation('extra', 'ready', { notes: { updated: true } })] },
  { components: [components.find((row) => row.component_id === 'qualification')] },
  { components: [observation('title', 'ready', { notes: { refreshed: true } })] },
  { components: [observation('object_id', 'failed')] },
  { status: 'failed' },
  { components: [observation('object_id')] },
]
