import locales from './printLocales.json'
import { languageId } from './settingsLabels'

export function printLabels(code: string) {
  return locales[languageId(code)]
}
export type Parameter = 'speed' | 'flow' | 'pressure'

export function reading(value: unknown, pressure = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  return pressure ? Number(value.toFixed(2)) : Math.round(value * 100)
}

export function parameterCommand(type: Parameter, value: number, tool: string) {
  if (!Number.isFinite(value)) return
  if (type === 'pressure') {
    if (
      !/^extruder\d*$/.test(tool) ||
      value < 0 ||
      value > 0.2 ||
      Number(value.toFixed(2)) !== value
    ) {
      return
    }
    return 'SET_PRESSURE_ADVANCE EXTRUDER=' + tool + ' ADVANCE=' + value.toFixed(2)
  }
  if (!Number.isInteger(value) || value < 10 || value > 200) return
  return (type === 'speed' ? 'M220 S' : 'M221 S') + value
}
