import { integer, numberValue, record, roomKey } from './controls'
import type { HeatItem } from './controls'
import { parseEntry } from './numberEntry'
import { nozzleNumber } from './printer'

export const dimensions = [
  ['XX', 'AB', 'X'],
  ['YY', 'BC', 'Y'],
  ['ZZ', 'AE', 'Z'],
  ['XY', 'AC', 'BD'],
  ['XZ', 'AF', 'BE'],
  ['YZ', 'BG', 'CF']
] as const

// MaintCaliSize measures three edges against their nominal sizes and three pairs of diagonals.
export function skewCommand(measures: string[][]) {
  const changes: string[] = []
  if (measures.length !== dimensions.length) return
  for (const [index, pair] of measures.entries()) {
    const edge = index < 3
    if (!pair[0] && (edge || !pair[1])) continue
    const left = parseEntry(pair[0], 10, 1000, 2)
    const right = parseEntry(pair[1], 10, 1000, 2)
    if (!left || !right || Math.abs(left / right - 1) > (edge ? 0.02 : 0.04) + 1e-9) {
      return
    }
    changes.push(dimensions[index][0] + '=' + left + ',' + right)
  }
  if (changes.length) {
    return (
      'LOAD_SKEW\nSET_SKEW RECURSION=1 ' +
      changes.join(' ') +
      '\nSKEW_PROFILE SAVE=skew_shrink\nSAVE_CONFIG'
    )
  }
}

export function pidMacro(item: HeatItem) {
  if (nozzleNumber(item.key)) return 'UI_EXT_PID'
  if (item.key === 'heater_bed') return 'UI_BED_PID'
  if (item.key === roomKey) return 'PTROOM_PID'
}
export function pidScript(item: HeatItem, value: number) {
  const macro = pidMacro(item)
  const n = nozzleNumber(item.key)
  if (!macro || !item.editable || !integer(value, Math.max(n ? 50 : 1, item.min), item.max)) return
  if (n) return macro + ' N=' + (n - 1) + ' T=' + value
  return macro + (item.key === 'heater_bed' ? ' TEMP=' : ' T=') + value
}

export function capacityScript(
  values: { speed: number; temperature: number; length: number; count: number },
  min: number,
  max: number
) {
  const { speed, temperature, length, count } = values
  if (
    !integer(speed, 1, 20) ||
    !integer(temperature, min, max) ||
    !integer(length, 10, 100) ||
    !integer(count, 1, 10)
  ) {
    return
  }
  return (
    'UI_EXTRUDER_CAPACITY SPEED=' +
    speed +
    ' TEMP=' +
    temperature +
    ' LEN=' +
    length +
    ' TIMES=' +
    count
  )
}

export function emptyMeasures() {
  return dimensions.map((_, index) => ['', index < 3 ? '80.0' : ''])
}

export function pidRange(item: HeatItem, bed: number) {
  const nozzle = !!nozzleNumber(item.key)
  const plate = item.key === 'heater_bed'
  const min = Math.max(item.min, nozzle ? 50 : plate ? 30 : 1)
  const max = Math.min(item.max, nozzle ? 500 : plate ? bed + 20 : Math.max(30, bed - 20))
  const target = nozzle ? item.initial || 220 : plate ? bed : bed - 30
  return { min, max, initial: Math.min(max, Math.max(min, Math.round(target))) }
}

export const bedTemperatures = [30, 60, 90] as const
export type MeshView = 'meshCurrent' | 'meshBase' | 'meshDiff'

export function numericMatrix(input: unknown): number[][] {
  if (!Array.isArray(input) || !Array.isArray(input[0]) || !input[0].length) return []
  const width = input[0].length
  return input.every(
    row => Array.isArray(row) && row.length === width && row.every(Number.isFinite)
  )
    ? input
    : []
}

// MaintCalibrate uses X for rows, unlike the Y-major Klipper data. A reference
// from another bed temperature must never be presented as the selected one.
export function meshView(input: unknown, mode: MeshView, temperature: number): number[][] {
  const data = record(input)
  let matrix = numericMatrix(data.probed_matrix)
  if (mode !== 'meshCurrent') {
    const base = record(data.base_mesh)
    if (
      numberValue(base.bed_temp ?? data.base_mesh_temp) !== temperature ||
      (data.base_mesh_temp != null && numberValue(data.base_mesh_temp) !== temperature)
    ) {
      return []
    }
    const reference = numericMatrix(base.probed_matrix)
    if (!reference.length) return []
    if (mode === 'meshBase') matrix = reference
    else {
      // Klipper interpolates on nonmatching grids. Do not subtract unrelated samples.
      if (
        !matrix.length ||
        matrix.length !== reference.length ||
        matrix[0].length !== reference[0].length ||
        !['mesh_min', 'mesh_max'].every(
          key => JSON.stringify(data[key]) === JSON.stringify(base[key])
        )
      ) {
        return []
      }
      matrix = matrix.map((row, y) => row.map((value, x) => value - reference[y][x]))
    }
  }
  return matrix[0]?.map((_, x) => matrix.map(row => row[x])) ?? []
}

export function meshColor(value: number) {
  const fade = Math.round(255 - Math.min(0.5, Math.abs(value)) * 408)
  return 'rgba(' + [value < 0 ? fade : 255, fade, value < 0 ? 255 : fade, 0.85].join(',') + ')'
}

export function baselineScript(bed: HeatItem | undefined, temperature: number) {
  if (
    !bed?.editable ||
    !bedTemperatures.some(t => t === temperature) ||
    !integer(temperature, bed.min, bed.max) ||
    !Number.isFinite(bed.temperature) ||
    bed.temperature > temperature + 5
  ) {
    return
  }
  // Queue the usual end-of-cycle bed cooldown with the macro. Never send
  // a separate delayed M140 into a later job or a reconnected session.
  return 'UI_BASELINE_CALIBRATE TEMP=' + temperature + '\nM140 S0'
}

// VAR_MODEL numeric IDs are shared between devices. Never infer a printable
// file from an ID or select a smaller machine as a fallback.
export function calibrationModel(model: unknown, height: boolean) {
  const names: Record<string, string> = {
    'UPHT-300': 'UPHT-300',
    'UP300-HT': 'UPHT-300',
    UPHT300: 'UPHT-300',
    'UPHT-1000': 'UPHT-1000',
    'UP1000-HT': 'UPHT-1000',
    UPHT1000: 'UPHT-1000',
    UP400: 'UP400',
    UP600: 'UP600',
    UP300: 'UP300',
    UP310: 'UP310'
  }
  const key = String(model).trim().toUpperCase()
  const suffix = names[key]
  if (typeof suffix === 'string') {
    return (height ? 'NHTest-' : 'skew_calibration_') + suffix + '.gcode'
  }
}
