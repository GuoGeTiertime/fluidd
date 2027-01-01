import type { Heater } from '@/store/printer/types'

export function nozzleNumber(key: string) {
  const match = /^extruder(\d*)$/.exec(key)
  return match ? Number(match[1]) + 1 : undefined
}

type Reading = Pick<
  Heater,
  'key' | 'prettyName' | 'temperature' | 'power' | 'target' | 'disconnected' | 'minTemp' | 'maxTemp'
> & { config?: unknown }
type NumberedReading = Reading & { number: number }
type Chamber = Reading & { room?: 'chamber' | 'dryer'; number?: number }

// Keep the firmware's zone numbers even when some zones are missing.
export function groupHeaters(heaters: Reading[]) {
  const nozzles: NumberedReading[] = []
  const beds: NumberedReading[] = []
  const chambers: Chamber[] = []

  for (const heater of heaters) {
    const nozzle = nozzleNumber(heater.key)
    const bed = /^(?:heater_generic )?heater_bed[-_]?(\d*)$/i.exec(heater.key)
    const room = /^heater_generic (PRINTING|FILAMENT)_ROOM(?:[-_]?(\d+))?$/i.exec(heater.key)
    if (nozzle != null) {
      nozzles.push({ ...heater, number: nozzle })
    } else if (bed) {
      beds.push({ ...heater, number: Number(bed[1] || 1) })
    } else if (room) {
      chambers.push({
        ...heater,
        room: room[1].toUpperCase() === 'PRINTING' ? 'chamber' : 'dryer',
        number: room[2] ? Number(room[2]) : undefined
      })
    } else {
      chambers.push(heater)
    }
  }

  nozzles.sort((a, b) => a.number - b.number)
  beds.sort((a, b) => a.number - b.number)
  chambers.sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }))
  return { nozzles, beds, chambers }
}

type ThermalIssue = 'unavailable' | 'outOfRange' | 'checkHigh'

export type ThermalState = {
  save_variables?: { variables?: Record<string, unknown> }
  toolhead?: { extruder?: string }
}

// Single-tool machines may still advertise the unpopulated T1 input. Never
// infer the mode from a faulty reading, or exempt a selected or powered tool.
export function unusedT1(
  key: string,
  machine?: ThermalState,
  row?: Pick<Reading, 'target' | 'power'>
) {
  if (key !== 'extruder1' || machine?.toolhead?.extruder !== 'extruder') return false
  const vars = machine.save_variables?.variables
  if (vars?.single_tool !== 1 && vars?.single_tool !== '1') return false
  const tool = vars.current_print_tool
  if (tool !== undefined && tool !== 0 && tool !== '0') return false
  return !row || (row.target === 0 && row.power === 0)
}

// Match ScreenQML's DeviceStatus.thermalCondition. Tiertime's max_target can be far
// below the thermocouple's max_temp and isn't part of upstream Klipper's typings.
export function thermalIssue(heater: Reading, machine?: ThermalState): ThermalIssue | undefined {
  if (unusedT1(heater.key, machine, heater)) return
  const { disconnected, temperature, target, minTemp, maxTemp, config, power } = heater
  if (disconnected || !Number.isFinite(temperature) || !Number.isFinite(target) || target < 0) {
    return 'unavailable'
  }
  if (temperature < minTemp || temperature > maxTemp) return 'outOfRange'
  const configured = isRecord(config) ? Number(config.max_target) : NaN
  // Older UP controllers can report thermocouple ranges in the thousands as
  // both max_temp and max_target. Flag implausible readings with the heater off.
  const legacyNozzle =
    nozzleNumber(heater.key) &&
    isRecord(config) &&
    Number(config.max_temp) > 500 &&
    (!Number.isFinite(configured) || configured > 500)
  const ceiling = legacyNozzle ? 500 : configured
  if (ceiling > 0 && target === 0 && power === 0 && temperature >= ceiling) return 'checkHigh'
}

export function firstThermalIssue(
  heaters: Reading[],
  expected: string[],
  machine?: ThermalState
): { key: string; reason: ThermalIssue } | undefined {
  for (const heater of heaters) {
    const reason = thermalIssue(heater, machine)
    if (reason) return { key: heater.key, reason }
  }
  // getHeaters omits an advertised heater until its first reading arrives.
  const missing = expected.find(
    key => !unusedT1(key, machine) && !heaters.some(heater => heater.key === key)
  )
  if (missing) return { key: missing, reason: 'unavailable' }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Optional Tiertime Klipper extension. Some firmware versions only expose individual buffers.
export function getFeeds(printer: Record<string, unknown>) {
  const manager = printer.filabuffer
  if (isRecord(manager) && manager.enabled === false) return []

  const buffers =
    isRecord(manager) && isRecord(manager.buffers)
      ? Object.entries(manager.buffers)
      : Object.entries(printer).filter(([key]) => key.startsWith('filabuffer '))

  return buffers.flatMap(([key, buffer]) => {
    if (!isRecord(buffer) || typeof buffer.extruder !== 'string') return []
    const channel = buffer.active_feeder
    return [
      {
        key,
        name: typeof buffer.name === 'string' ? buffer.name : key.replace(/^filabuffer /, ''),
        nozzle: nozzleNumber(buffer.extruder),
        channel: typeof channel === 'string' || typeof channel === 'number' ? channel : undefined,
        runout: buffer.runout === true,
        error: typeof buffer.error === 'string' ? buffer.error : undefined
      }
    ]
  })
}
