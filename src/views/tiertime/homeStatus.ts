import { nozzleNumber, thermalIssue, unusedT1, type ThermalState } from './printer'
import type { printLabels } from './printParameters'
type Words = ReturnType<typeof printLabels>

export function heaterTitle(key: string, words: Words) {
  const nozzle = nozzleNumber(key)
  if (nozzle) return words.nozzle + ' ' + nozzle
  if (key === 'heater_bed') return words.bed
  if (key === 'heater_generic PRINTING_ROOM') return words.chamber
  if (key === 'heater_generic FILAMENT_ROOM') return words.dryer
  return key.replace(/^heater_generic /, '')
}

export function controllerNotice(label: string, detail: string, words: Words) {
  const heater = /(?:^|\n)Heater ([\w -]+) not heating at expected rate(?:\r?\n|$)/.exec(detail)
  const title = heater ? heaterTitle(heater[1], words) + words.heaterFault : label
  return [title, detail, words.checkConnection].filter(Boolean).join('\n')
}

export function sensorNotices(
  heaters: readonly Parameters<typeof thermalIssue>[0][],
  expected: readonly string[],
  words: Words,
  machine?: ThermalState
) {
  const issues: string[] = []
  for (const row of heaters) {
    const reason = thermalIssue(row, machine)
    if (!reason) continue
    const detail =
      Number.isFinite(row.temperature) && !row.disconnected
        ? words.reading + row.temperature + ' °C'
        : ''
    issues.push(
      [heaterTitle(row.key, words) + ' · ' + words[reason], detail, words.inspect]
        .filter(Boolean)
        .join('\n')
    )
  }
  for (const key of expected) {
    if (!unusedT1(key, machine) && !heaters.some(row => row.key === key)) {
      issues.push(heaterTitle(key, words) + ' · ' + words.unavailable + '\n' + words.inspect)
    }
  }
  return issues
}
