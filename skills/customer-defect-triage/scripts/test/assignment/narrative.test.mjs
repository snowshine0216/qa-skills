import { describe, expect, it } from 'vitest'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import {
  ASSIGNMENT_MARKER, RECOVERY_MARKER, buildAssignmentComment, findValidMarker, parseMarker,
} from '../../lib/assignment/comment.mjs'
import { hashAssignmentPayload } from '../../lib/assignment/command.mjs'
import {
  COMMAND, SERVICE_ACCOUNT, XUYIN, YAOLLI, assignmentPayload,
} from './fixtures.mjs'

const NOTE = 'stage-2 live wire'
const names = { [YAOLLI]: 'yaolli', [XUYIN]: 'xuyin' }

const narrativeCommand = (overrides = {}) => ({
  ...COMMAND,
  assignmentReason: 'capacity',
  assignmentNote: NOTE,
  mentionNames: names,
  ...overrides,
})

const mentionIds = (node) => {
  if (!node) return []
  if (node.type === 'mention') return [node.attrs?.id]
  return (node.content ?? []).flatMap(mentionIds)
}

const mentionTexts = (node) => {
  if (!node) return []
  if (node.type === 'mention') return [node.attrs?.text]
  return (node.content ?? []).flatMap(mentionTexts)
}

describe('assignment narrative comment', () => {
  it('interleaves assignee then actor mention nodes around the settled sentence', () => {
    const doc = buildAssignmentComment(narrativeCommand())
    expect(mentionIds(doc)).toEqual([YAOLLI, XUYIN])
    expect(mentionTexts(doc)).toEqual(['@yaolli', '@xuyin'])
    const text = adfToText(doc)
    expect(text).toContain(': the ticket is assigned to you by ')
    expect(text).toContain(`. Reason: Capacity; ${NOTE}`)
    expect(text).toContain('Assignment audit')
    expect(text).toContain(`"marker":"${ASSIGNMENT_MARKER}"`)
  })

  it('keeps findValidMarker on the merged audit fence', () => {
    const command = narrativeCommand()
    const doc = buildAssignmentComment(command)
    const found = findValidMarker({
      comments: [{ id: 'c-narr', author: { accountId: SERVICE_ACCOUNT }, body: doc }],
      command,
      serviceAccountId: SERVICE_ACCOUNT,
    })
    expect(found?.id).toBe('c-narr')
    expect(found?.schema).toBe(ASSIGNMENT_MARKER)
    expect(found?.payloadHash).toBe(command.payloadHash)
    expect(parseMarker({ body: doc })?.marker).toBe(ASSIGNMENT_MARKER)
  })

  it('uses the recovery fence without dropping the narrative', () => {
    const command = narrativeCommand()
    const doc = buildAssignmentComment(command, RECOVERY_MARKER, {
      commandId: 'cmd-recovery',
      supersedesCommandId: command.commandId,
    })
    expect(mentionIds(doc)).toEqual([YAOLLI, XUYIN])
    expect(adfToText(doc)).toContain(`"marker":"${RECOVERY_MARKER}"`)
    expect(parseMarker({ body: doc })).toMatchObject({
      marker: RECOVERY_MARKER,
      commandId: 'cmd-recovery',
      supersedesCommandId: command.commandId,
    })
    expect(findValidMarker({
      comments: [{ id: 'c-rec', author: { accountId: SERVICE_ACCOUNT }, body: doc }],
      command,
      serviceAccountId: SERVICE_ACCOUNT,
    })?.schema).toBe(RECOVERY_MARKER)
  })

  it('leaves assignment reason and note outside the payload hash', () => {
    const base = assignmentPayload()
    expect(hashAssignmentPayload({ ...base, assignmentReason: 'capacity', assignmentNote: NOTE }))
      .toBe(hashAssignmentPayload(base))
    expect(hashAssignmentPayload({ ...base, mentionNames: names })).toBe(hashAssignmentPayload(base))
  })
})
