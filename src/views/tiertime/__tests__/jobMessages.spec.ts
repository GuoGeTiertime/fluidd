import { describe, it, expect } from 'vitest'
import { appendMessages, changedPrompt, jobSample } from '../jobMessages'

describe('Print log', () => {
  it('follows the native message order, deduplicates updates and resets on a different print', () => {
    const first = jobSample(
      {
        filename: 'a',
        message: 'OK',
        prompt_msg: 'Check',
        pause_flag: 'Hold',
        printstep_msg: 'Step 1'
      },
      'Fallback'
    )
    const log = appendMessages([], first)
    expect(log).toEqual(['Step 1', 'Check', 'Hold', 'OK'])
    expect(appendMessages(log, first, first)).toBe(log)
    const next = jobSample({ filename: 'b', operate_flag: 'Run', cancel_flag: 'Stop' })
    expect(appendMessages(log, next, first)).toEqual(['Stop', 'Run'])
    expect(appendMessages(log, null, next)).toEqual([])
  })
  it('clears the live pause notice on resume without erasing the event from the log', () => {
    const stats = { filename: 'part.gcode', printstep_msg: '4. Printing model' }
    const reason = 'Fila Buffer 0 feed slip'
    const paused = jobSample({ ...stats, state: 'paused', pause_flag: reason })
    const resumed = jobSample({ ...stats, state: 'printing', pause_flag: '' })
    const log = appendMessages([], paused)
    expect(paused.notice).toBe(reason)
    expect(resumed.notice).toBe(stats.printstep_msg)
    expect(changedPrompt(resumed, paused)).toBe(true)
    expect(appendMessages(log, resumed, paused)).toBe(log)
    expect(log).toEqual([stats.printstep_msg, reason])
    expect(appendMessages(log, paused, resumed)).toEqual([...log, reason])
  })
  it('does not revive a delayed pause flag when the printer is already printing', () => {
    const stats = { filename: 'part.gcode', pause_flag: 'Change spool' }
    const paused = jobSample({ ...stats, state: 'paused' })
    const playing = jobSample({ ...stats, state: 'printing' })
    expect(playing.notice).toBe('')
    expect(jobSample({ ...stats, state: 'printing' }, 'Running').notice).toBe('Running')
    expect(changedPrompt(playing, paused)).toBe(true)
    expect(changedPrompt(paused, playing)).toBe(true)
    expect(appendMessages([], playing)).toEqual(['Change spool'])
  })
  it('keeps current instructions ahead of a progress line and falls back to live text', () => {
    const step = { printstep_msg: 'Layer 5' }
    const task = { ...step, prompt_msg: 'Load filament', pause_flag: 'Pause', state: 'paused' }
    expect(jobSample(task).notice).toBe('Pause')
    expect(jobSample({ ...task, state: 'printing' }).notice).toBe('Load filament')
    expect(jobSample({ ...step, operate_flag: 'Level' }).notice).toBe('Level')
    expect(jobSample({ ...step, cancel_flag: 'Stop' }).notice).toBe('Stop')
    expect(jobSample({ ...step, message: 'Nozzle' }).notice).toBe('Nozzle')
    expect(jobSample(step, 'Display').notice).toBe('Layer 5')
    expect(jobSample({}, 'Display').notice).toBe('Display')
    expect(jobSample({}, null).notice).toBe('')
    expect(changedPrompt(jobSample({ printstep_msg: 'Layer 6' }), jobSample(step))).toBe(false)
  })
  it('keeps the most recent ten entries and does not add arbitrary console commands', () => {
    const history = Array.from({ length: 10 }, (_, i) => String(i))
    expect(
      appendMessages(
        history,
        jobSample({ filename: 'x', command: 'G28' }, '10'),
        jobSample({ filename: 'x' })
      )
    ).toEqual([...history.slice(1), '10'])
  })
})
