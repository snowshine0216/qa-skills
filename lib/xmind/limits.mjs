export const DEFAULT_XMIND_LIMITS = Object.freeze({
  maxCompressedBytes: 25 * 1024 * 1024,
  maxUncompressedBytes: 100 * 1024 * 1024,
  maxEntries: 2000,
  maxPathSegments: 8,
  maxConvertedBytes: 2 * 1024 * 1024,
})

export const DEFAULT_XMIND_TIMEOUT_MS = 15_000

export const XMIND_WORKER_RESOURCE_LIMITS = Object.freeze({
  maxOldGenerationSizeMb: 256,
  maxYoungGenerationSizeMb: 64,
})

export const effectiveXMindLimits = limits => ({ ...DEFAULT_XMIND_LIMITS, ...limits })
