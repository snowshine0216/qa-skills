describe('ItemInfo Description Privilege', () => {
  it('[BCED-5250_05] hide edit description', () => {
    libraryPage.switchUser({ username: ineligibleUser.username, password: '' })
  })
})
