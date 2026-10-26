import { cpSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const sourceRoot = fileURLToPath(new URL('../../../../../..', import.meta.url))
export const refreshEntry = 'skills/customer-defect-triage/deploy/refresh-hour.mjs'

// Copy runtime sources, never a frozen embedded archive or production output.
export function runtimePackage(root) {
  mkdirSync(root, { recursive: true })
  for (const path of ['lib', 'skills/customer-defect-triage/scripts/lib',
    'skills/customer-defect-triage/config', refreshEntry]) {
    const destination = join(root, path)
    mkdirSync(join(destination, '..'), { recursive: true })
    cpSync(join(sourceRoot, path), destination, {
      recursive: true, filter: (source) => !/\/(?:tests?|benchmarks)\//.test(source),
    })
  }
  writeFileSync(join(root, 'package.json'), '{"type":"module"}\n')
  symlinkSync(join(sourceRoot, 'node_modules'), join(root, 'node_modules'))
}
