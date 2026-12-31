import { afterEach, describe, it, expect, vi } from 'vitest'
import { displayedReport, followReport, readReport } from '../xyzReport'
const done = { busy: false, message: 'OK', dcx_report: 'A', fity_report: 'B' }
describe('XYZ reports', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it('joins plain device messages and clears only the current report', () => {
    const view = readReport(done)
    expect(view.body).toBe('A\n\nB')
    expect(displayedReport(readReport(done), view, 'clear')).toEqual({
      busy: false,
      message: 'clear',
      body: ''
    })
    const next = readReport({ ...done, dcx_report: 'C', error: 'Failed' })
    expect(displayedReport(next, view, 'clear').message).toBe('Failed')
    expect(
      readReport({ message: 99, fity_report: {}, dcx_report: 'x'.repeat(35000) }).body.length
    ).toBe(32768)
  })
  it('stops reading after completion and when hidden', async () => {
    vi.useFakeTimers()
    const poll = vi.fn().mockResolvedValueOnce({ busy: true }).mockResolvedValue(done)
    const show = vi.fn()
    const stop = followReport(poll, show)
    await vi.advanceTimersByTimeAsync(30000)
    expect(poll).toHaveBeenCalledTimes(2)
    expect(show).toHaveBeenLastCalledWith(readReport(done))
    stop()
    const hidden = followReport(poll, show)
    hidden()
    await vi.advanceTimersByTimeAsync(30000)
    expect(show).toHaveBeenCalledTimes(2)
    const waiting = followReport(async () => ({ busy: true }), show)
    await vi.advanceTimersByTimeAsync(1)
    waiting()
    await vi.advanceTimersByTimeAsync(5000)
    expect(show).toHaveBeenCalledTimes(3)
  })
  it('ends monitoring on rejected or incomplete responses', async () => {
    vi.useFakeTimers()
    const show = vi.fn()
    followReport(async () => ({ message: 'stale' }), show)
    followReport(async () => {
      throw Error()
    }, show)
    await vi.advanceTimersByTimeAsync(6000)
    expect(show.mock.calls).toEqual([[null], [null]])
  })
})
