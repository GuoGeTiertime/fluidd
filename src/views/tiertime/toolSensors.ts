import { numberValue, record } from './controls'
import type { panelLabels } from './panelLabels'

export type ToolLabels = ReturnType<typeof panelLabels>
export const loadCell = 'hx71x HX714'
export const doorLabels = {
  'gcode_button door_top': 'topDoor',
  'gcode_button door_bottom': 'bottomDoor',
  'gcode_button door_top_open': 'topOpen',
  'gcode_button BOARD_CHECK': 'printBoard',
  'filament_switch_sensor T0_swsensor': 'filamentT0',
  'filament_switch_sensor T1_swsensor': 'filamentT1'
} as const
export const boardLabels = {
  'temperature_sensor MAINBOARD_MCU': 'mainBoard',
  'temperature_sensor EXTRUDER_BOARD_MCU': 'extruderBoard',
  'temperature_sensor BED_BOARD_MCU': 'bedBoard',
  'temperature_sensor PAD': 'screenBoard'
} as const

export function statusText(value: unknown, ui: ToolLabels, flag = false) {
  if (value === true || value === 1) return flag ? ui.enabled : ui.trigger
  if (value === false || value === 0) return flag ? ui.disabled : ui.notTriggered
  if (!flag && typeof value === 'string') {
    if (/^(?:PRESSED|TRIGGERED|CLOSED)$/i.test(value)) return ui.trigger
    if (/^(?:RELEASED|OPEN)$/i.test(value)) return ui.notTriggered
  }
  return '—'
}

export function toolNumber(value: unknown, unit = '', digits = 1) {
  const n = numberValue(value)
  return n === undefined ? '—' : n.toFixed(digits) + unit
}

export function feederReadings(row: unknown, ui: ToolLabels) {
  const data = record(row)
  return [
    [ui.enableTool, statusText(data.enable, ui, true)],
    [ui.initTool, statusText(data.inited, ui, true)],
    [ui.filaIn, statusText(data.fila_state, ui)],
    [ui.feederSwitch, statusText(data.switch_state, ui)]
  ]
}

export function probeReport(data: unknown, ui: ToolLabels) {
  if (!data) return '—'
  const cell = record(data)
  const weights = []
  const warnings = []
  for (let i = 1; i <= 4; i++) {
    weights.push(toolNumber(cell['weight' + i], '', 0))
    const errors = numberValue(cell['comm_err' + i])
    if (errors !== undefined && errors > 5) warnings.push('err' + i + ': ' + errors.toFixed(0))
  }
  return [
    ui.probeLoad + ': ' + toolNumber(cell.weight, ' g') + ' (' + weights.join(' / ') + ')',
    ...warnings
  ].join(' · ')
}

export function feederReport(name: string, data: unknown, ui: ToolLabels) {
  const row = record(data)
  const values = feederReadings(row, ui).map(([label, value]) => label + ': ' + value)
  return [
    name,
    values.slice(0, 2).join(' · '),
    values.slice(2).join(' · '),
    [
      ui.runoutPosition + ': ' + toolNumber(row.runout_pos),
      ui.currentLength + ': ' + toolNumber(row.cur_feed_len),
      ui.totalLength + ': ' + toolNumber(row.total_feed_len)
    ].join(' · ')
  ].join('\n')
}

export function feederName(key: string, ui: ToolLabels) {
  const index = /^feeder feeder(\d+)$/.exec(key)
  return ui.feeder + ' ' + (index ? Number(index[1]) + 1 : key.slice(7))
}
