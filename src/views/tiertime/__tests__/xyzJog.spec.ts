import { describe, expect, it } from 'vitest'
import { xyzDirections, xyzMove } from '../xyzJog'

describe('dual nozzle jog', () => {
  const head = {
    homed_axes: 'xyz',
    position: [15, 30, 40],
    axis_minimum: [0, 0, 0],
    axis_maximum: [100, 100, 60]
  }
  it('uses ScreenQML jog_turn with the calibration axis directions', () => {
    for (const [i, a] of ['X+ Y+ X- Y-', 'Y- X+ Y+ X-', 'X- Y- X+ Y+', 'Y+ X- Y- X+'].entries()) {
      expect(xyzDirections(i * 90).join(' ')).toBe(a + ' Z- Z+')
    }
  })
  it('rounds the custom step to hundredths and respects motion limits', () => {
    expect(xyzMove('Y-', 0.01, head)).toBe('UI_MOVE Y=1 LEN=-0.01 SPEED=30')
    expect(xyzMove('Z+', 2.658, head)).toBe('UI_MOVE Z=1 LEN=2.66 SPEED=30')
    expect(xyzMove('X+', 50, head)).toBe('UI_MOVE X=1 LEN=50 SPEED=30')
    for (const bad of [0, 0.009, NaN, 51, Infinity, -1]) {
      expect(xyzMove('X+', bad, head)).toBeUndefined()
    }
    expect(xyzMove('X-', 15.01, head)).toBeUndefined()
    expect(xyzMove('Z+', 20.01, head)).toBeUndefined()
    expect(xyzMove('Y+', 5, { ...head, homed_axes: 'xy' })).toBeUndefined()
    expect(xyzMove('X+', 1, { ...head, axis_minimum: undefined })).toBeUndefined()
  })
})
