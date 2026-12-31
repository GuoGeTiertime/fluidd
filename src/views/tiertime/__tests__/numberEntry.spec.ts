import { describe, expect, it } from 'vitest'
import { editEntry, parseEntry } from '../numberEntry'
describe('Panel numeric input', () => {
  it('validates the entire value, bounds and the supported precision', () => {
    expect(parseEntry('0', 0, 0.2, 2)).toBe(0)
    expect(parseEntry('.12', 0, 0.2, 2)).toBe(0.12)
    expect(parseEntry('-1.2', -2, 0, 1)).toBe(-1.2)
    expect(parseEntry('200', 10, 200, 0)).toBe(200)
    for (const raw of [
      '',
      '1e-1',
      '0.123',
      '0.21',
      '-0',
      ' ',
      '+0.04',
      '0.',
      'Infinity',
      '00x00'
    ]) {
      expect(parseEntry(raw, 0, 0.2, 2)).toBeUndefined()
    }
  })
  it('handles selection, backspace, decimal point and caret boundaries', () => {
    expect(editEntry('125', 1, 2, '0', 0, false)).toEqual({ value: '105', cursor: 2 })
    expect(editEntry('125', 1, 3, '⌫', 0, false)).toEqual({ value: '1', cursor: 1 })
    expect(editEntry('125', 2, 2, '⌫', 0, false)).toEqual({ value: '15', cursor: 1 })
    expect(editEntry('', 0, 0, '.', 2, false)).toEqual({ value: '0.', cursor: 2 })
    expect(editEntry('0.1', 3, 3, '.', 2, false)).toBeUndefined()
    expect(editEntry('0.12', 4, 4, '9', 2, false)).toBeUndefined()
    expect(editEntry('100', 0, 0, '−', 0, false)).toBeUndefined()
    expect(editEntry('100', 3, 3, '.', 0, false)).toBeUndefined()
  })
})
