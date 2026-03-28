// Pure: create a Teams @mention entity
export function createMentionEntity(email, displayName) {
  return {
    type: 'mention',
    text: mentionText(email),
    mentioned: {
      id: email,
      name: displayName,
    },
  }
}

// Pure: produce the <at> tag for embedding in card body text
export function mentionText(email) {
  return `<at>${email}</at>`
}

// Pure: add msteams.entities INSIDE the card content (required by Microsoft spec)
// msteams.entities must be inside card_content, not at the message wrapper level
export function wrapCardWithMentions(cardContent, entities) {
  return {
    ...cardContent,
    msteams: {
      ...(cardContent.msteams ?? {}),
      entities,
    },
  }
}
