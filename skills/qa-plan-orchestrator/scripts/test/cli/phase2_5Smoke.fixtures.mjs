import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function seedSmokeSpine(runDir, featureId) {
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
    feature_key: featureId,
    dimensions: [],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
    taxonomy_dispositions: [
      { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
      { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
    ],
    unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
    operator_overrides: { added: [], excluded: [] },
  }))
}
