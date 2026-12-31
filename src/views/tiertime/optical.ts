import { bufferRows, type BufferRow } from './feeds'

export const lightPrefix = 'filament_light_sensor '
export const lightMaximum = 999999.9
export const lightKeys = ['lux_present', 'lux_runout', 'jump_threshold'] as const
export type LightKey = (typeof lightKeys)[number]
export type LightDraft = Record<LightKey, number>
export type Storage = 'macro' | 'legacy'
export type LightChange = {
  prefix: string
  command: string
  storage: Storage
  values: Partial<LightDraft>
}
const suffix = { lux_present: '_present', lux_runout: '_runout', jump_threshold: '_jump' }

export function lightVariable(name: string) {
  return 'fls_' + name.toLowerCase().replace(/-/g, '_')
}

export function lightRange(min: unknown, max: unknown) {
  if (
    typeof min === 'number' &&
    typeof max === 'number' &&
    Number.isFinite(min) &&
    Number.isFinite(max) &&
    min < max
  ) {
    return { min, max }
  }
}

export function lightValues(sensor: Record<string, unknown>): LightDraft {
  const read = (key: LightKey) => {
    const v = sensor[key]
    return typeof v === 'number' && Number.isFinite(v)
      ? Number(v.toFixed(key === 'jump_threshold' ? 2 : 1))
      : NaN
  }
  return {
    lux_present: read('lux_present'),
    lux_runout: read('lux_runout'),
    jump_threshold: read('jump_threshold')
  }
}

export function lightRevision(sensor: Record<string, unknown>) {
  return JSON.stringify([
    sensor.filabuffer,
    sensor.filabuffer_role,
    sensor.filabuffer_feeder,
    sensor.calib_var_prefix,
    ...lightKeys.map(key => sensor[key])
  ])
}

export function linkedBuffer(printer: Record<string, unknown>, sensor: Record<string, unknown>) {
  const rows = bufferRows(printer).filter(row => row.name === sensor.filabuffer)
  return rows.length === 1 ? rows[0] : undefined
}

export function canAdjustLight(row: BufferRow, paused: boolean) {
  if (
    !row.powered ||
    row.active ||
    row.error ||
    row.locked ||
    !row.channels.length ||
    !row.channels.every(c => c.stopped)
  ) {
    return false
  }
  return (
    row.mode === 'disabled' ||
    (!paused &&
      row.mode === 'work' &&
      row.channels.every(c => c.state === 'empty' || c.state === 'insert'))
  )
}

export function validPair({ lux_present: present, lux_runout: runout }: LightDraft) {
  return (
    present >= 0.1 &&
    present < runout &&
    runout <= lightMaximum &&
    Number(present.toFixed(1)) === present &&
    Number(runout.toFixed(1)) === runout
  )
}

export function lightChange(
  name: string,
  storage: Storage,
  raw: Record<string, unknown>,
  draft: LightDraft,
  pair: boolean,
  jump: boolean
): LightChange | undefined {
  if (!/^[\w-]+$/.test(name) || (!pair && !jump) || (pair && !validPair(draft))) return
  const prefix =
    storage === 'macro'
      ? lightVariable(name)
      : String(raw.calib_var_prefix || lightVariable(name)).toLowerCase()
  if (!/^fls_[a-z0-9_]+$/.test(prefix)) return
  const values: Partial<LightDraft> = {}
  if (pair) {
    values.lux_present = draft.lux_present
    values.lux_runout = draft.lux_runout
  }
  if (jump) {
    const value = draft.jump_threshold
    if (!(value >= 0.01 && value <= lightMaximum && Number(value.toFixed(2)) === value)) return
    values.jump_threshold = value
  }
  let args = ' SENSOR=' + name
  for (const key of lightKeys) {
    const value = values[key]
    if (value !== undefined) {
      args += ' ' + key.toUpperCase() + '=' + value.toFixed(key === 'jump_threshold' ? 2 : 1)
    }
  }
  const command =
    storage === 'macro'
      ? 'SET_AFS_LIGHT_THRESHOLD' + args
      : 'SET_FILAMENT_LIGHT_SENSOR' +
        args +
        ' SAVE=1\nSAVE_VARIABLE VARIABLE=' +
        prefix +
        '_manual_threshold VALUE=True'
  return { prefix, storage, values, command }
}

// A successful G-code response alone does not prove the device saved the values.
export function confirmedLight(
  change: LightChange,
  actual: Record<string, unknown>,
  saved: Record<string, unknown>
) {
  const { prefix, storage, values } = change
  if (storage === 'legacy' && saved[prefix + '_manual_threshold'] !== true) return false
  return lightKeys.every(key => {
    const expected = values[key]
    const stored = saved[prefix + suffix[key]]
    if (expected === undefined) {
      if (storage === 'macro' || key === 'jump_threshold') return true
      const value = actual[key]
      return (
        typeof stored === 'number' &&
        typeof value === 'number' &&
        Math.abs(value - stored) <= 0.050001
      )
    }
    return (
      actual[key] === expected &&
      typeof stored === 'number' &&
      Math.abs(stored - expected) < 0.00005
    )
  })
}
