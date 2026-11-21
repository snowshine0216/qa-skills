#!/usr/bin/env node
// `run.sh validate --mode approved-draft --case <caseId>` (ADR 0055): the human-path validation of the derived
// worktree, plan and reuse evidence in approved-draft mode, plus the plan's binding to the case (case, run, the
// recorded source revision). Exit 0 valid · 3 not valid · 1 usage.
import { isMain, runCli } from './cli.mjs'
import { parseCaseArgs, withCase } from './context.mjs'
import { readJsonOrNull, validateCandidate } from './gateIo.mjs'

export const parseValidateArgs = parseCaseArgs('validate')

export const validateApproved = withCase(async (c, env) => (await validateCandidate(c, await readJsonOrNull(c.files.plan), env)).report)

if (isMain(import.meta.url)) await runCli(parseValidateArgs, (o) => validateApproved({ caseId: o.case }))
