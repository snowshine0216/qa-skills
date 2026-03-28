import { describe, it, expect } from 'vitest'
import { createMentionEntity, mentionText, wrapCardWithMentions } from './mentions.mjs'

describe('createMentionEntity', () => {
  it('creates entity with correct shape', () => {
    const entity = createMentionEntity('user@company.com', 'Test User')
    expect(entity.type).toBe('mention')
    expect(entity.text).toBe('<at>user@company.com</at>')
    expect(entity.mentioned.id).toBe('user@company.com')
    expect(entity.mentioned.name).toBe('Test User')
  })
})

describe('mentionText', () => {
  it('produces <at> tag', () => {
    expect(mentionText('user@company.com')).toBe('<at>user@company.com</at>')
  })
})

describe('wrapCardWithMentions', () => {
  it('places msteams.entities inside card_content', () => {
    const card = { type: 'AdaptiveCard', body: [], version: '1.4' }
    const entities = [createMentionEntity('user@company.com', 'User')]
    const wrapped = wrapCardWithMentions(card, entities)

    // msteams.entities must be INSIDE the card, not at message level
    expect(wrapped.msteams).toBeDefined()
    expect(wrapped.msteams.entities).toHaveLength(1)
    expect(wrapped.msteams.entities[0].type).toBe('mention')
  })

  it('does not mutate input card', () => {
    const card = { type: 'AdaptiveCard', body: [] }
    const entities = [createMentionEntity('a@b.com', 'A')]
    wrapCardWithMentions(card, entities)
    expect(card.msteams).toBeUndefined()
  })

  it('handles empty entities array', () => {
    const card = { type: 'AdaptiveCard', body: [] }
    const wrapped = wrapCardWithMentions(card, [])
    expect(wrapped.msteams.entities).toEqual([])
  })
})
