import { describe, it, expect } from 'vitest'
import { bufferRows, readNote } from '../feeds'
import {
  automaticBinding,
  presetNote,
  routeSlot,
  slotBusy,
  spoolLimits,
  spoolName
} from '../spoolEditor'

const groups = bufferRows({
  filabuffer: {
    buffers: {
      left: {
        extruder: 'extruder',
        feed_mode: 'auto',
        mode: 'work',
        active_feeder: 'b',
        runout: false,
        buffer_state: { jam: false },
        feeders: { a: { state: 'empty' }, b: { state: 'active', buffer: 1 } }
      },
      right: { extruder: 'extruder1', feed_mode: 'auto', feeders: { a: {} } }
    }
  }
})
const target = { buffer: 'left', name: 'left', tool: 0, feeder: 'b' }
describe('Spool editor', () => {
  it('keeps slot assignment separate per feed path and avoids foreign bindings', () => {
    expect(routeSlot(groups, groups[0], 'b', {})).toBe(1)
    expect(routeSlot(groups, { ...groups[0] }, 'b', {})).toBe(1)
    expect(routeSlot(groups, { ...groups[1], tool: 2 }, 'a', {})).toBeUndefined()
    expect(routeSlot(groups, groups[1], 'a', {})).toBe(2)
    expect(routeSlot(groups, groups[0], 'a', { 0: '0' })).toBeUndefined()
    expect(routeSlot(groups, groups[0], 'b', { 1: '1' })).toBeUndefined()
    expect(slotBusy(0, { 0: '0' }, groups)).toBe(true)
    expect(slotBusy(1, {}, groups)).toBe(true)
    expect(slotBusy(2, {}, groups)).toBe(false)
  })
  it('requires a matching active channel, buffer, outlet and reachable temperature', () => {
    const limits = { min: 170, max: 300 }
    const profile = { extrude: 237 }
    const bind = (data = groups) => automaticBinding(data, target, 1, {}, profile, limits)
    expect(bind()).toBe('BIND_TOOL_MATERIAL TOOL=0 FILAMENT=1')
    for (const change of [
      { mode: 'disabled' },
      { busy: true },
      { powered: false },
      { outlet: false },
      { error: 'fault' },
      { indicators: { ...groups[0].indicators, jam: true } }
    ]) {
      expect(bind([{ ...groups[0], ...change }])).toBeUndefined()
    }
    expect(
      automaticBinding(groups, { ...target, feeder: 'a' }, 1, {}, profile, limits)
    ).toBeUndefined()
    expect(automaticBinding(groups, target, 1, { 1: '1' }, profile, limits)).toBeUndefined()
    expect(automaticBinding(groups, target, 1, {}, { extrude: 450 }, limits)).toBeUndefined()
  })
  it('applies the strictest limits for a shared profile', () => {
    expect(
      spoolLimits(
        {
          extruder: { max_temp: 455, max_target: 420 },
          extruder1: { max_temp: 300, min_extrude_temp: 190 }
        },
        [0, 1],
        { 1: 4 },
        4,
        0
      )
    ).toEqual({ min: 190, max: 300 })
  })
  it('resets related settings only on reset and validates local metadata', () => {
    const petg = presetNote('PETG', { weight: 400, capacity: 700, color: '#000000' })
    expect(readNote(JSON.stringify(petg))).toMatchObject({
      name: 'PETG',
      kind: 'PETG',
      bed: 70,
      chamber: 45,
      pressureAdvance: 0.02,
      capacity: 700,
      weight: 400,
      color: '#000000'
    })
    expect(presetNote('PETG')).toMatchObject({ weight: 1000, color: '#0971ce' })
    expect(spoolName(' 绿-PLA!\t', 'PETG')).toBe('绿-PLA')
    expect(spoolName('**', 'PETG')).toBe('PETG')
    expect(readNote('{"pressureAdvance":4}').pressureAdvance).toBeUndefined()
  })
})
