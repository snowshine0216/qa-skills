// withPublish: the render and canonical-report fields of an in-place re-render on a command body. Pure.
import { describe, expect, it } from 'vitest'
import { withPublish } from '../../lib/runstate/inPlaceRender.mjs'

const render = { action: 'versioned', sha256: 'a'.repeat(64) }
const publish = { path: '/run/report.html', sha256: 'a'.repeat(64), action: 'canonical' }
const publishFailed = { exitCode: 2, error: 'PUBLISH_FAILED', message: 'EACCES' }

describe('withPublish', () => {
  it('adds render and publish to a body', () => {
    expect(withPublish({ exitCode: 0, caseId: 'c' }, { render, publish })).toEqual({ exitCode: 0, caseId: 'c', render, publish })
  })

  it('a failed canonical report verification on an ok body is exit 2 PUBLISH_FAILED', () => {
    const failed = { action: 'failed', error: 'EACCES' }
    expect(withPublish({ exitCode: 0 }, { render, publish: failed, publishFailed })).toEqual({ exitCode: 2, error: 'PUBLISH_FAILED', message: 'EACCES', render, publish: failed })
  })

  it('a body that already reports its own failure keeps its error and exit code; the report failure is publishError', () => {
    const body = { exitCode: 2, error: 'JIRA_FAILED', status: 'failed' }
    expect(withPublish(body, { render, publish, publishFailed })).toEqual({ ...body, render, publish, publishError: 'EACCES' })
  })

  it('does not change the body it is given', () => {
    const body = Object.freeze({ exitCode: 0 })
    expect(() => withPublish(body, { render, publish, publishFailed })).not.toThrow()
    expect(body).toEqual({ exitCode: 0 })
  })
})
