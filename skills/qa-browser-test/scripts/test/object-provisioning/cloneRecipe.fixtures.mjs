
import { readFileSync } from 'node:fs'

import { buildCloneEntry } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'

const FOLDER = 'Shared Reports/BCIN-9446'

const OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'

const CLONE_OID = 'ABCDEF0123456789ABCDEF0123456789'

const ALIAS = 'RPT_NormalObjectPrompt__x36'

const BASE_NAME = 'RPT_NormalObjectPrompt'

const SNAPSHOT = readFileSync(
new URL('./fixtures/non-clone-creator-prompt.snapshot.txt', import.meta.url),
'utf8',
)

const base = {
  name: BASE_NAME,
  object_id: OID,
  folder_path: FOLDER,
  creation_steps: 'BASE STEPS',
  object_type: 'report',
  target_location: FOLDER,
}

function cloneFor(sourceBase = base) {
  return buildCloneEntry({
    base: sourceBase,
    clone: { alias: ALIAS, scenario_id: 'scenario-36', surface: null },
    creationSteps: buildCloneCreationSteps({
      alias: ALIAS,
      base: sourceBase,
      sourceObjectId: sourceBase.object_id ?? null,
      folderPath: sourceBase.folder_path,
    }),
  })
}

function wrap(component_id, observed_value, status = 'ready') {
  return {
    component_id,
    status,
    verification: {
      component_id,
      verified_field: component_id,
      observed_value,
      verified_at: '2026-09-16T00:00:00Z',
      status,
      evidence_ref: `objects/${ALIAS}/screenshots/001-${component_id}.png`,
    },
  }
}

const createdResult = {
  status: 'created',
  components: [
    wrap('title', ALIAS),
    wrap('object_id', CLONE_OID),
  ],
}

const nonCloneObj = {
  name: 'QA-Foo-Dashboard',
  object_type: 'dashboard',
  target_location: '/Shared/Foo/',
  creation_steps: 'Step 1...\nStep 2...',
  when_to_use: 'Used by scenario-01.',
  env_info: { url: 'https://x', user: 'admin' },
}

export { FOLDER, OID, CLONE_OID, ALIAS, BASE_NAME, SNAPSHOT, base, cloneFor, wrap, createdResult, nonCloneObj }
