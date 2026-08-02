import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const RUN_SH = resolve(import.meta.dirname, '..', 'run.sh')

describe('run.sh empty profile arguments', () => {
  it('expands an empty PROFILE_ARGS array safely under bash set -u', () => {
    const source = readFileSync(RUN_SH, 'utf8')

    expect(source).toContain('${PROFILE_ARGS[@]+"${PROFILE_ARGS[@]}"}')
  })
})
