import { numberValue, record } from './controls'

export const tolerances = [0.2, 0.3, 0.4, 0.5] as const
export const detectionSettings = [
  { name: 'doorcheck', label: 'door', group: 0 },
  { name: 'filacheck', label: 'runout', group: 0 },
  { name: 'boardcheck', label: 'board', group: 0 },
  { name: 'nozzle_clean_first', label: 'clean', group: 1 },
  { name: 'single_tool', label: 'singleMode', group: 1 },
  { name: 'diffcheck_value', label: 'meshVerify', group: 1 },
  { name: 'use_baseline_bedmesh', label: 'useBaseline', group: 1 }
] as const
export type SettingName = (typeof detectionSettings)[number]['name']
export type ToolSetting = {
  name: SettingName
  value: number | undefined
  editable: boolean
}

export function singleToolBlocked(printState: unknown, paused: unknown, starting: unknown) {
  return (
    !printState ||
    printState === 'printing' ||
    printState === 'paused' ||
    !!paused ||
    Number(starting) === 1
  )
}

// Match PrinterData's defaults only after the device has actually returned its saved variables.
export function settingValue(variables: unknown, name: SettingName) {
  if (!variables || typeof variables !== 'object' || Array.isArray(variables)) return
  const v = record(variables)
  if (!(name in v)) return name === 'nozzle_clean_first' ? 1 : 0
  const n = numberValue(v[name])
  if (name === 'diffcheck_value') return n !== undefined && n >= 0 ? n : undefined
  if (n === 0 || n === 1) return n
}

export function writeSetting(setting: ToolSetting, choice?: number) {
  const { name, value, editable } = setting
  if (!editable || value === undefined || !detectionSettings.some(option => option.name === name)) {
    return
  }
  if (name === 'diffcheck_value') {
    if (value === 0 && !tolerances.some(n => n === choice)) return
    if (value > 0 && choice !== undefined) return
  } else if (choice !== undefined || (value !== 0 && value !== 1)) return
  const next = value ? 0 : (choice ?? 1)
  if (name === 'single_tool') return { next, command: 'SET_SINGLE_TOOL ENABLE=' + next }
  if (name === 'nozzle_clean_first') {
    return { next, command: 'SET_NOZZLE_CLEAN_FIRST ENABLE=' + next }
  }
  return { next, command: 'SAVE_VARIABLE VARIABLE=' + name + ' VALUE=' + next }
}

export function missingBaselines(data: unknown) {
  const list = record(data).base_meshes
  if (!Array.isArray(list)) return
  return [30, 60, 90].filter(
    target =>
      !list.some(item => {
        const entry = record(item)
        const matrix = record(entry.mesh_data).probed_matrix
        return (
          numberValue(entry.bed_temp) === target &&
          Array.isArray(matrix) &&
          matrix.length > 0 &&
          matrix.every(row => Array.isArray(row) && row.length > 0 && row.every(Number.isFinite))
        )
      })
  )
}
