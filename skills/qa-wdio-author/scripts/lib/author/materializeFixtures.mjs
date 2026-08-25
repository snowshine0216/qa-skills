// I/O: copy TEST_SPAWN_OUTPUT_MODE=materialize fixtures into the WDIO worktree.
import { cp } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MATERIALIZE_FIXTURE_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../test/author/fixtures/materialize',
)

export async function materializeAuthorFixtures(worktreePath) {
  await cp(MATERIALIZE_FIXTURE_ROOT, worktreePath, { recursive: true })
}
