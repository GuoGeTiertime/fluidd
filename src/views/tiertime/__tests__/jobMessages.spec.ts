import { describe, it, expect } from 'vitest'
import { appendMessages, jobSample } from '../jobMessages'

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
