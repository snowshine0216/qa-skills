export const NAVY = 'FF1B365D'
export const GOLD = 'FFB45F06'
export const GREY = 'FFF3F3F3'
export const USER_FILL = 'FFFFF2CC'
export const WHITE = 'FFFFFFFF'
export const GREEN = 'FFD9EAD3'
export const RED = 'FFF4CCCC'
export const AMBER = 'FFFCE5CD'
export const TEAL = 'FFD0E2F3'
export const INK = 'FF1A1A1A'
export const BLUE_INPUT = 'FF0000FF'
export const MUTED = 'FF666666'
export const BANNER = 'FF843C0C'
export const HEADER_DARK = 'FF434343'

export const thinBorder = Object.freeze({
  top: { style: 'thin', color: { argb: 'FFD0D0D0' } },
  left: { style: 'thin', color: { argb: 'FFD0D0D0' } },
  bottom: { style: 'thin', color: { argb: 'FFD0D0D0' } },
  right: { style: 'thin', color: { argb: 'FFD0D0D0' } },
})

export const thickLeftBorder = Object.freeze({
  ...thinBorder,
  left: { style: 'medium', color: { argb: NAVY } },
})

export const fontBase = Object.freeze({ name: 'Arial', size: 10, color: { argb: INK } })
export const fontTitle = Object.freeze({ name: 'Arial', size: 18, bold: true, color: { argb: NAVY } })
export const fontHeader = Object.freeze({ name: 'Arial', size: 10, bold: true, color: { argb: WHITE } })
export const fontLabel = Object.freeze({ name: 'Arial', size: 10, bold: true, color: { argb: NAVY } })
export const fontInput = Object.freeze({ name: 'Arial', size: 10, color: { argb: BLUE_INPUT } })
export const fontMuted = Object.freeze({ name: 'Arial', size: 9, italic: true, color: { argb: MUTED } })
export const fontBanner = Object.freeze({ name: 'Arial', size: 12, bold: true, color: { argb: WHITE } })
export const fontMono = Object.freeze({ name: 'Consolas', size: 9, color: { argb: INK } })
export const fontFormula = Object.freeze({ name: 'Arial', size: 10, color: { argb: INK } })

export function solid(argb) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } }
}

export const fillNavy = solid(NAVY)
export const fillGold = solid(GOLD)
export const fillGrey = solid(GREY)
export const fillUser = solid(USER_FILL)
export const fillWhite = solid(WHITE)
export const fillGreen = solid(GREEN)
export const fillRed = solid(RED)
export const fillAmber = solid(AMBER)
export const fillTeal = solid(TEAL)
export const fillBanner = solid(BANNER)
export const fillHeaderDark = solid(HEADER_DARK)

export const alignCenter = Object.freeze({
  horizontal: 'center',
  vertical: 'middle',
  wrapText: true,
})
export const alignLeftTop = Object.freeze({
  horizontal: 'left',
  vertical: 'top',
  wrapText: true,
})
export const alignLeftMid = Object.freeze({
  horizontal: 'left',
  vertical: 'middle',
  wrapText: true,
})

export const locked = Object.freeze({ locked: true })
export const unlocked = Object.freeze({ locked: false })
