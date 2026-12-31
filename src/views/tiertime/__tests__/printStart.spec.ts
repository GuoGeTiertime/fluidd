import { describe, expect, it } from 'vitest'
import { idleAfterStart, observedStart, startError } from '../printStart'

const file = 'part.gcode'
const stats = { filename: file, state: 'standby' }
describe('Start feedback', () => {
  it('requires a matching job and ignores a previous error from the same file', () => {
    const error = { ...stats, state: 'error', message: 'failed' }
    expect(observedStart(file, '', { ...stats, state: 'printing' })).toBe('active')
    expect(observedStart(file, '', { ...stats, state: 'paused' })).toBe('active')
    expect(observedStart('other.gcode', '', { ...stats, state: 'printing' })).toBeUndefined()
    expect(observedStart(file, startError(error), error)).toBeUndefined()
    expect(observedStart(file, startError(error), { ...error, message: 'new' })).toBe('failedStart')
  })
  it('never infers inactivity from a missing reply, an active macro or SD print', () => {
    const reply = { print_stats: stats, idle_timeout: { state: 'Ready' } }
    expect(idleAfterStart(reply)).toBe(true)
    expect(idleAfterStart({ ...reply, idle_timeout: { state: 'Idle' } })).toBe(true)
    for (const value of [
      {},
      null,
      { ...reply, print_stats: null },
      { ...reply, idle_timeout: { state: 'Printing' } },
      { ...reply, 'gcode_macro START_PRINT': { in_start: '1' } },
      { ...reply, virtual_sdcard: { is_active: true } },
      { ...reply, print_stats: { state: 'paused' } }
    ]) {
      expect(idleAfterStart(value)).toBe(false)
    }
  })
})
