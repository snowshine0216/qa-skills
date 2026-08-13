import { sha256 } from '../sha256.mjs'

const FIXTURE_SEGMENT = /(?:^|\/)scripts\/test(?:\/|$)/

export const isFixturePath = (value) =>
  typeof value === 'string' && FIXTURE_SEGMENT.test(value.replaceAll('\\', '/'))

export const rejectFixturePaths = (paths) => {
  const found = paths.filter(isFixturePath)
  if (found.length > 0) {
    throw new Error(`Fixture paths cannot satisfy Stage 4 verification: ${found.join(', ')}`)
  }
}

export const hashText = (value) => sha256(value ?? '')
