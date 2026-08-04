#!/usr/bin/env node
import { join } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { verifyEvidenceDirectory } from './browser/knowledgeOpsEvidence.mjs'

const root = join(resolveMainWorktreeRoot({ allowFallback: false }), 'output', 'playwright', 'knowledge-ops', 'v1')
const result = await verifyEvidenceDirectory(root)
console.log(JSON.stringify({ root, valid: result.valid, errors: result.errors }, null, 2))
if (!result.valid) process.exitCode = 1
