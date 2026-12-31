import { describe, expect, it } from 'vitest'
import { languageId, languages } from '../settingsLabels'
import { patchSetup, readProfile } from '../settingsProfile'

const data = {
  language: 'en_US',
  printer: { sn: 'printer-a' },
  wizard: { setupStep: 0, other: 2 },
  display: { colorScheme: 'classic' }
}
const text = JSON.stringify(data)
const profile = readProfile(text)

describe('panel setup progress', () => {
  it('accepts only native language tags when advancing from the language page', () => {
    const raw = patchSetup(text, profile, 1)!
    const prior = readProfile(raw)
    for (const [id, , tag] of languages) {
      expect(languageId(tag)).toBe(id)
      expect(readProfile(patchSetup(raw, prior, 2, tag)!)).toMatchObject({
        language: tag,
        setupStep: 2
      })
    }
    expect(patchSetup(raw, prior, 2, 'any')).toBeUndefined()
    expect(patchSetup(raw, prior, 0, 'zh_CN')).toBeUndefined()
    expect(patchSetup(text, profile, 1, 'zh_CN')).toBeUndefined()
  })
  it('preserves other settings and writes only the requested step', () => {
    expect(JSON.parse(patchSetup(text, profile, 1)!)).toEqual({
      ...data,
      wizard: { setupStep: 1, other: 2 }
    })
  })
  it('rejects changes made on another screen', () => {
    for (const other of [{ sn: 'printer-b' }, { language: 'zh_CN' }, { setupStep: 1 }]) {
      expect(patchSetup(text, { ...profile, ...other }, 1)).toBeUndefined()
    }
  })
  it('only moves to an adjacent step and closes from completion', () => {
    for (const [from, to, valid] of [
      [0, -1, false],
      [0, 10000, false],
      [1, 0, true],
      [2, 4, false],
      [3, 4, true],
      [4, 3, false],
      [4, 10000, true],
      [10000, 1, false],
      [1.5, 2.5, false]
    ] as const) {
      const raw = text.replace('"setupStep":0', '"setupStep":' + from)
      expect(!!patchSetup(raw, readProfile(raw), to)).toBe(valid)
    }
  })
})
