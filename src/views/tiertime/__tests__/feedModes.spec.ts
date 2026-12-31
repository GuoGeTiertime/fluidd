import { describe, it, expect } from 'vitest'
import { confirmedMode, feedIdentity, modeOptions, switchScript } from '../feedModes'
import { bufferRows } from '../feeds'

const source = bufferRows({
  filabuffer: {
    buffers: {
      left: {
        mode: 'disabled',
        feed_mode: 'auto',
        filament_mode: 'auto',
        extruder: 'extruder',
        buffer_state: { jam: false },
        feeders: {
          a: { state: 'insert', is_feeding: false, buffer: false },
          b: { state: 'insert', is_feeding: 0, buffer: 0 }
        }
      }
    }
  }
})[0]
const target = { mode: 'manual' as const, source: feedIdentity(source) }
describe('Feeding mode switch', () => {
  it('offers the other modes only and a transparent choice per real feeder', () => {
    expect(modeOptions(source)).toEqual([
      { mode: 'manual' },
      { mode: 'transparent_manual' },
      { mode: 'transparent_buffer', feeder: 'a' },
      { mode: 'transparent_buffer', feeder: 'b' }
    ])
    const old = { ...source, nativeModes: false }
    expect(modeOptions(old)).toEqual([{ mode: 'manual' }])
    expect(switchScript(old, { ...target, source: feedIdentity(old) })).toBe(
      'SET_FILABUFFER_MODE BUFFER=left MODE=MANUAL'
    )
    expect(
      switchScript(old, { ...target, mode: 'transparent_manual', source: feedIdentity(old) })
    ).toBeUndefined()
  })
  it('requires both channels empty for standard and transparent manual, a stopped path and the same hardware', () => {
    expect(switchScript(source, target)).toBe(
      'FILA_BUFFER_SET_MODE BUFFER=left MODE=manual PERSIST=1'
    )
    for (const patch of [
      { mode: 'work' },
      { active: 'a' },
      { powered: false },
      { name: 'right' },
      { tool: 1 },
      { indicators: { ...source.indicators, jam: true } },
      { channels: [source.channels[1]] }
    ]) {
      expect(switchScript({ ...source, ...patch }, target)).toBeUndefined()
    }
    for (const change of [
      { stationary: false },
      { moving: true },
      { buffer: undefined },
      { buffer: true }
    ]) {
      const row = {
        ...source,
        channels: [source.channels[0], { ...source.channels[1], ...change }]
      }
      expect(switchScript(row, target)).toBeUndefined()
      expect(switchScript(row, { ...target, mode: 'transparent_manual' })).toBeUndefined()
    }
  })
  it('requires exact channel readback and does not start or bind after selecting a mode', () => {
    const choice = { ...target, mode: 'transparent_buffer' as const, feeder: 'a' }
    expect(switchScript(source, choice)).toBe(
      'FILA_BUFFER_SET_MODE BUFFER=left MODE=transparent_buffer PERSIST=1 FEEDER=a'
    )
    expect(switchScript(source, { ...choice, feeder: 'other' })).toBeUndefined()
    const updated = { ...source, filamentMode: 'transparent_buffer', lockedFeeder: 'a' }
    expect(confirmedMode(updated, choice)).toBe(true)
    expect(confirmedMode({ ...updated, lockedFeeder: 'b' }, choice)).toBe(false)
    expect(confirmedMode({ ...updated, mode: 'work' }, choice)).toBe(false)
  })
})
