import { fenceSpans, linesOf } from '../../../../../lib/ai-qa/fences.mjs'

// Finalizes a PR body: drops any earlier well-formed ai-qa block (and its marker) and appends the new
// one, so re-running is idempotent. Quoted examples are kept; a malformed ai-qa fence is kept too, so
// the final parse refuses the body instead of silently hiding it. Pure.
export const BLOCK_MARKER = '<!-- ai-qa/v1 results block: written by `run.sh pr-body`; edit the run, not this block -->'

function withoutBlocks(body) {
  const lines = linesOf(body)
  const dropped = new Set(fenceSpans(lines).filter(span => span.text !== undefined)
    .flatMap(span => Array.from({ length: span.end - span.start + 1 }, (_, offset) => span.start + offset)))
  return lines.filter((line, index) => !dropped.has(index) && line !== BLOCK_MARKER).join('\n')
}

export const withResultsBlock = (body, block) => `${withoutBlocks(body).trimEnd()}\n\n${BLOCK_MARKER}\n${block}\n`

const RUN_ROOT = /(?:^|\/)(output\/qa-wdio-fix-jobs\/[^/]+(?:\/[^/]+)*?)\/?$/

/** The repository-relative run folder (`output/qa-wdio-fix-jobs/<run>`), or undefined outside it. */
export const runDirLabel = runDir => RUN_ROOT.exec(runDir)?.[1]
