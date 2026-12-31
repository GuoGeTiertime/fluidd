import { describe, expect, it } from 'vitest'
import { bufferRows } from '../feeds'
import { supplyIssue } from '../nozzleSupply'
const rows = bufferRows({
  filabuffer: {
    buffers: {
      a: {
        name: 'buffer0',
        mode: 'work',
        extruder: 'extruder',
        active_feeder: 'f0',
        runout: false,
        feeders: { f0: { state: 'active', is_feeding: false } }
      }
    }
  }
})
const row = rows[0]
describe('nozzle feed paths', () => {
  it('only accepts one active route on this physical tool', () => {
    expect(supplyIssue(rows, 0, 0, false)).toBe('')
    expect(supplyIssue(rows, 1, 0, false)).toBe('sync')
    expect(supplyIssue([...rows, row], 0, 0, false)).toBe('ambiguous')
    expect(supplyIssue(rows, 0, undefined, false)).toBe('materialProfile')
    expect(supplyIssue([{ ...row, runout: true }], 0, 0, false)).toBe('noSupply')
    expect(supplyIssue([{ ...row, active: '' }], 0, 0, false)).toBe('noSupply')
  })
  it('never treats a blocked path as a temperature setup request', () => {
    for (const patch of [
      { mode: 'disabled' },
      { powered: false },
      { error: 'jam' },
      { busy: true },
      { jam: true }
    ]) {
      expect(supplyIssue([{ ...row, ...patch }], 0, 0, false)).toBe('buffer')
    }
  })
  it('requires manual confirmation, a bound slot, quiet feeders and detected outlet', () => {
    const manual = {
      ...row,
      active: '',
      manual: true,
      filamentMode: 'manual',
      indicators: { ...row.indicators, jam: false }
    }
    expect(supplyIssue([manual], 0, 1000, true)).toBe('')
    expect(supplyIssue([manual], 0, 1000, false)).toBe('manualProfile')
    expect(supplyIssue([manual], 0, undefined, true)).toBe('manualProfile')
    expect(supplyIssue([{ ...manual, outlet: false }], 0, 1000, true)).toBe('manualEmpty')
    expect(supplyIssue([{ ...manual, outlet: undefined }], 0, 1000, true)).toBe('sync')
    expect(supplyIssue([{ ...manual, active: 'f0' }], 0, 1000, true)).toBe('sync')
  })
})
