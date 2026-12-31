import { boundedJog, numberValue, record } from './controls'

// Calibration uses StyleDef.jogMove directly. The Y inversion in the
// ordinary MaintAxis motion page does not apply to this coordinate system.
export function xyzDirections(turn: unknown) {
  const n = numberValue(turn) ?? 0
  const shift = [90, 180, 270].includes(n) ? n / 90 : 0
  const axes = ['X+', 'Y+', 'X-', 'Y-']
  return [...axes.map((_, slot) => axes[(slot + 4 - shift) % 4]), 'Z-', 'Z+']
}

export function xyzHomed(head: unknown) {
  const axes = String(record(head).homed_axes ?? '')
  return ['x', 'y', 'z'].every(key => axes.includes(key))
}

export function xyzMove(direction: string, mm: number, head: unknown) {
  if (!xyzHomed(head) || !Number.isFinite(mm) || mm < 0.01 || mm > 50) return
  const step = Math.round(mm * 100) / 100
  const jog = boundedJog(direction, step, head)
  if (jog) return 'UI_MOVE ' + jog.axis + '=1 LEN=' + jog.distance + ' SPEED=30'
}
