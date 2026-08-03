#!/usr/bin/env node

import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeMirrorMetadata } from './lib/confluence-sync/sanitizeMirrorMetadata.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const root = resolve(process.argv[2] ?? `${repoRoot}/knowledge/sources/cqt-feature-qa`)
const result = await sanitizeMirrorMetadata(root)
console.log(JSON.stringify(result, null, 2))
