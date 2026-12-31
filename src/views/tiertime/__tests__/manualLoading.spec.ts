import { describe, it, expect } from 'vitest'
import { profileState } from '../controls'
import { bufferRows } from '../feeds'
import {
  materialColors,
  materialPresets,
  spoolDraft,
  manualStart,
  manualSlot,
  purgeScript,
  saveProfile,
  sameTemperatures
} from '../materialProfiles'

const row = bufferRows({
  filabuffer: {
    buffers: {
      b: {
        mode: 'disabled',
        feed_mode: 'manual',
        extruder: 'extruder1',
        buffer_state: { jam: false },
        feeders: { f: { state: 'empty', is_feeding: false } }
      }
    }
  }
})[0]
const draft = spoolDraft({ kind: 'PETG', name: 'Hand spool' }, { extrude: 243 })
const profile = profileState({
  ready: 1,
  data: { schema_version: 1, profiles: { 1001: draft }, bindings: { 0: '1000' } }
})

describe('Manual spool settings', () => {
  it('matches the native palette and preset temperatures', () => {
    expect(new Set(materialColors).size).toBe(25)
    expect(materialPresets).toHaveLength(11)
    expect(spoolDraft({ kind: 'PEEK' })).toMatchObject({ extrude: 400, melt: 290 })
    expect(draft).toMatchObject({
      name: 'Hand spool',
      extrude: 243,
      standby: 140,
      drying_temperature: 55
    })
    expect(sameTemperatures({ ...draft, standby: 130 }, draft)).toBe(false)
  })
  it('skips bound slots, local notes and changed profiles', () => {
    expect(manualSlot(profile, [1002])).toBe(1003)
    expect(manualSlot(profile, [1001], { slot: 1001, original: draft })).toBe(1001)
    expect(manualSlot(profile, [], { slot: 1001, original: spoolDraft() })).toBe(1002)
    expect(
      manualSlot({ ...profile, bindings: { 1: 1001 } }, [], { slot: 1001, original: draft })
    ).toBe(1000)
    expect(manualSlot({ ...profile, ready: false }, [])).toBeUndefined()
  })
  it('accepts only an in-range numeric profile, without user text in G-code', () => {
    expect(saveProfile(1003, draft, 170, 300)).toBe(
      'SET_MATERIAL_TEMPERATURE FILAMENT=1003 RESET=1 EXTRUDE=243 STANDBY=140 MELT=120 DRYING_TEMPERATURE=55'
    )
    for (const invalid of [
      { standby: -1 },
      { extrude: 301 },
      { extrude: 169 },
      { melt: 0 },
      { drying_temperature: NaN }
    ]) {
      expect(saveProfile(1003, { ...draft, ...invalid }, 170, 300)).toBeUndefined()
    }
  })
  it('only starts the selected manual path, never transparent or running', () => {
    expect(manualStart(row)).toBe('FILA_BUFFER_START BUFFER=b')
    expect(manualStart({ ...row, mode: 'work' })).toBe('')
    expect(manualStart({ ...row, filamentMode: 'transparent_manual' })).toBe('')
    for (const invalid of [
      { active: 'f' },
      { busy: true },
      { mode: 'error' },
      { manual: false },
      { name: 'a\nM112' },
      { powered: false },
      { indicators: { ...row.indicators, jam: true } }
    ]) {
      expect(manualStart({ ...row, ...invalid })).toBeUndefined()
    }
  })
  it('requires homing, correct nozzle identity and temperature limits for purge', () => {
    expect(purgeScript(row, 'xyz', 216, 170, 280)).toBe('UI_EXTRUDE N=1 TEMP=216')
    expect(purgeScript(row, 'xy', 216, 170, 280)).toBeUndefined()
    expect(purgeScript(row, 'xyz', 281, 170, 280)).toBeUndefined()
    expect(purgeScript({ ...row, tool: 2 }, 'xyz', 216, 170, 280)).toBeUndefined()
  })
})
