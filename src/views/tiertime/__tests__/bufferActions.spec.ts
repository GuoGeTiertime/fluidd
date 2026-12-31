import { describe, it, expect } from 'vitest'
import { bufferScript, feedIdle, remainingFaults } from '../bufferActions'
import { bufferRows, cutContext, routeCommand } from '../feeds'
const feeder = { state: 'buffered', inlet: true, buffer: true }
const row = {
  name: 'buffer0',
  mode: 'disabled',
  extruder: 'extruder',
  feed_mode: 'auto',
  runout: false,
  feeders: { left: feeder }
}
const [off] = bufferRows({ filabuffer: { buffers: { buffer0: row } } })
const work = { ...off, mode: 'work', active: 'left' }
const all = () => true

describe('Feed buffer control', () => {
  it('requires power, capability and the matching front sensor before cutting', () => {
    expect(bufferScript(work, 'cut', all, true)).toBe(
      'FILA_BUFFER_STOP BUFFER=buffer0\nG4 P200\nFILAMENT_CUT BUFFER=buffer0'
    )
    expect(bufferScript(work, 'cut', all, false)).toBeUndefined()
    for (const state of [
      { busy: true },
      { locked: true },
      { manual: true },
      { powered: false },
      { outlet: false }
    ]) {
      expect(bufferScript({ ...work, ...state }, 'cut', all, true)).toBeUndefined()
    }
    expect(bufferScript(work, 'stop', all, true)).toContain(
      'FILA_BUFFER_SYNC_SENSORS BUFFER=buffer0 CLEAR_ERROR=1'
    )
    expect(bufferScript(off, 'start', all, false)).toBe('FILA_BUFFER_START BUFFER=buffer0')
    expect(
      bufferScript({ ...off, filamentMode: 'transparent_manual' }, 'start', all, false)
    ).toBeUndefined()
    expect(bufferScript(work, 'stop', n => n !== 'FILA_BUFFER_SYNC_SENSORS', true)).toBeUndefined()
    expect(feedIdle({ print_stats: { state: 'printing' }, idle_timeout: { state: 'Ready' } })).toBe(
      false
    )
  })
  it('never clears a new fault or a fault on a different or moving buffer', () => {
    const error = { ...off, channels: [{ ...off.channels[0], error: true }] }
    expect(remainingFaults(work, error)).toBeUndefined()
    expect(remainingFaults(error, { ...error, busy: true })).toBeUndefined()
    expect(remainingFaults(error, { ...error, name: 'other' })).toBeUndefined()
    expect(remainingFaults(error, error)).toBe(
      'FILA_BUFFER_RESET_FEEDER BUFFER=buffer0 FEEDER=left'
    )
    expect(remainingFaults(error, off)).toBe('')
  })
  it('ties a cut to a single stationary path and rejects stale tickets', () => {
    const ticket = cutContext(off)
    expect(ticket).not.toBe('')
    expect(cutContext(work)).toBe('')
    expect(routeCommand(off, 'left', 'retract', ticket)).toBeTruthy()
    expect(routeCommand({ ...off, tool: 1 }, 'left', 'retract', ticket)).toBeUndefined()
    expect(cutContext({ ...off, channels: off.channels.concat(off.channels) })).toBe('')
  })
})
