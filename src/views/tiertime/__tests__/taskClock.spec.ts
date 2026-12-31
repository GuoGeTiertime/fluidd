import { it, expect } from 'vitest'
import { taskClock, remainingClock } from '../taskClock'

it('matches ScreenQML time units and clamps virtual SD progress', () => {
  expect(taskClock(0)).toBe('00:00')
  expect(taskClock(1601)).toBe('26m')
  expect(remainingClock(13320, 40)).toBe('2h13m')
  expect(remainingClock(13320, 120)).toBe('00:00')
  expect(remainingClock(3600, -1)).toBe('1h0m')
  expect(remainingClock(undefined, 42)).toBeUndefined()
})
