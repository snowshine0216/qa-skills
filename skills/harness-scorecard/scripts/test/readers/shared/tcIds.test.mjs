import { describe, expect, it } from 'vitest'
import { extractTcIds } from '../../../lib/readers/shared/tcIds.mjs'

describe('extractTcIds', () => {
  it.each([
    ['TC70781_08', ['TC70781_08']],
    ['TC96197_04, TC96197_08', ['TC96197_04', 'TC96197_08']],
    ['TC99187_04 / _05 / _08 / _09', ['TC99187_04', 'TC99187_05', 'TC99187_08', 'TC99187_09']],
    ['BCIN-7306_02/_04', ['BCIN-7306_02', 'BCIN-7306_04']],
    ['BCIN-9445_01', ['BCIN-9445_01']],
    ['TC85322', ['TC85322']],
    ['**TC95516_02** Tooltips Tab → Export to Excel', ['TC95516_02']],
    ['TC-01', []],
    ['A', []],
    // Consolidated review HTML forms (2026-11-14 survey of ~/Work/qa-runs/review-html)
    ['BCIN-6530_04/05/06', ['BCIN-6530_04', 'BCIN-6530_05', 'BCIN-6530_06']],
    ['TC90087_02-05, TC90188_01', ['TC90087_02', 'TC90087_03', 'TC90087_04', 'TC90087_05', 'TC90188_01']],
    ['TC90863_*, TC90865_05', ['TC90863_*', 'TC90865_05']],
    ['BCIN-9416_12hides all derived-element entry points', ['BCIN-9416_12']],
    ['TC89557_11,TC89557_20', ['TC89557_11', 'TC89557_20']],
    ['BCIN-6530_03 MDX ctx menu (BCIN-10483)', ['BCIN-6530_03']],
    ['TC97485_18 identical 3/3', ['TC97485_18']],
  ])('%j → %j', (text, expected) => {
    expect(extractTcIds(text)).toEqual(expected)
  })
})
