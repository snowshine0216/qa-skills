# Provenance — frozen_manifest_legacy.json

**Purpose:** pins the pre-Task-6 `buildManifest` output shape (no
`manifest_schema_version` field, untagged check objects) so `buildManifestLegacy`
can be verified against it forever, even after Task 7 changes v2 check generation.

**Source commit:** `a297beca9f5b7369ad0b90e1e597d619a6316764`
(`fix(qa-browser-test): preserve scheduling-blocked reasons across execution
rebuilds` — HEAD at the start of Task 6, before any manifest-schema-versioning
change landed).

**Inputs:**
- Plan: `test/fixtures/coverage-contract-v2/inline_qa_plan.md`
- Objects: `test/fixtures/coverage-contract-v2/objects_to_create.json`
- `envBuildIdentity`: `{ "env": "frozen-fixture", "build": "11.6.0700" }`
- `policy`: `{}`
- `contractVersion`: `2` (this is `coverage_contract_version`, the pre-existing
  check-id/tuple fingerprint input — unrelated to the new
  `manifest_schema_version` field this task introduces)

**Generation command** (run at the source commit above, from
`skills/qa-browser-test/scripts/`, against the THEN-current, unmodified
`buildManifest`/`freezeManifest`):

```js
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseQaPlan } from './lib/test-plan/parseQaPlan.mjs'
import { buildManifest } from './lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from './lib/coverage-contract/manifestFreeze.mjs'

const FIXTURE_DIR = join('test', 'fixtures', 'coverage-contract-v2')
const PLAN_MD = readFileSync(join(FIXTURE_DIR, 'inline_qa_plan.md'), 'utf8')
const OBJECTS_TO_CREATE = JSON.parse(readFileSync(join(FIXTURE_DIR, 'objects_to_create.json'), 'utf8'))
const ENV_BUILD_IDENTITY = { env: 'frozen-fixture', build: '11.6.0700' }

const parsedPlan = parseQaPlan(PLAN_MD)
const manifest = buildManifest({
  parsedPlan, objectsToCreate: OBJECTS_TO_CREATE,
  envBuildIdentity: ENV_BUILD_IDENTITY, policy: {}, contractVersion: 2,
})
const frozen = freezeManifest(manifest)
console.log(JSON.stringify(frozen, null, 2))
```

**Pin:** `test/coverage-contract/manifestSchemaCompat.test.mjs` asserts
`buildManifestLegacy({ ...same inputs })` deep-equals this fixture (an object
with NO `manifest_schema_version` key) and that `freezeManifest` of that output
reproduces `content_hash: "e9d9b0f689a3745d6d442fc7f991f89872c0a969e5110f991826f0eac69a99df"`
exactly. Never regenerate this file to "fix" a failing pin test — a mismatch
means `buildManifestLegacy` drifted from the frozen behavior it exists to
preserve; fix the builder, not the fixture.
