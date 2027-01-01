import { nozzleNumber, thermalIssue } from './printer'

export type Section = 'motion' | 'thermal' | 'materials' | 'calibration'
// Page access never grants permission to move a tool, feed filament or start calibration.
// A job is different from being busy with a manual operation between prints.
export function maintenanceTabs(state: {
  safe: boolean
  idle: boolean
  activeJob: boolean
  pending: boolean
  hasExtruder: boolean
}): Record<Section, boolean> {
  const browse = state.safe && !state.pending && (state.idle || state.activeJob)
  return {
    motion: browse,
    thermal: state.safe,
    materials: browse && state.hasExtruder,
    calibration: browse && state.idle && !state.activeJob
  }
}

export type Axis = 'X' | 'Y' | 'Z'
export type MaterialField = 'extrude' | 'standby' | 'melt' | 'drying_temperature'
export const temperatureFields: MaterialField[] = [
  'extrude',
  'standby',
  'melt',
  'drying_temperature'
]
export const materialState = 'gcode_macro _MATERIAL_TEMP_STATE'
export const timerState = 'gcode_macro _PREHEAT_STATE'
export const roomKey = 'heater_generic PRINTING_ROOM'
export const dryerKey = 'heater_generic FILAMENT_ROOM'
export const motionSteps = [1, 5, 25, 100]
export const feedLengths = [10, 25, 50]

export function record(data: unknown): Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : {}
}

export function numberValue(data: unknown) {
  if (typeof data === 'number' || (typeof data === 'string' && data.trim())) {
    const value = Number(data)
    if (Number.isFinite(value)) return value
  }
}

export function integer(data: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): data is number {
  return typeof data === 'number' && Number.isSafeInteger(data) && data >= min && data <= max
}

export function identifier(name: string) {
  return /^[\w.-]+$/.test(name)
}

export function toolKey(tool: number) {
  return tool === 0 ? 'extruder' : 'extruder' + tool
}

export function hardwareLimit(key: string, config: unknown) {
  const settings = record(config)
  const maximum = numberValue(settings.max_temp)
  if (maximum === undefined || maximum <= 0) return 0
  const requested = 'max_target' in settings ? numberValue(settings.max_target) : maximum
  if (requested === undefined || requested <= 0) return 0
  // Some older controllers publish the sensor's raw range (e.g. 3000 or 12000)
  // as max_temp and may copy it to max_target. Never offer it as a setpoint.
  const limited = Math.floor(Math.min(maximum, requested))
  if (nozzleNumber(key)) return limited > 500 ? 250 : limited
  if (/^(?:heater_generic )?heater_bed/i.test(key)) return limited > 350 ? 80 : limited
  if (key.startsWith(roomKey)) return limited > 320 ? 40 : limited
  if (key.startsWith(dryerKey)) return limited > 150 ? 0 : limited
  return limited <= 500 ? limited : 0
}

export function profileState(input: unknown) {
  const state = record(input)
  const data = record(state.data)
  const ready = Number(state.ready) === 1 && Number(data.schema_version) === 1
  return {
    supported: input != null,
    ready,
    bindings: ready ? record(data.bindings) : {},
    profiles: ready ? record(data.profiles) : {},
    dryingLimit: ready ? Math.max(0, numberValue(state.drying_limit) ?? 0) : 0
  }
}

export function boundSlot(bindings: Record<string, unknown>, tool: number, hasBuffer: boolean) {
  const value = bindings[String(tool)]
  if (value === undefined) return hasBuffer ? undefined : tool
  const slot = numberValue(value)
  return integer(slot) ? slot : undefined
}

export function profileCommand(
  slot: number,
  field: MaterialField,
  value: number,
  min: number,
  max: number
) {
  if (
    !integer(slot) ||
    !temperatureFields.includes(field) ||
    !integer(value, Math.max(min, field === 'standby' ? 0 : 1), max)
  ) {
    return
  }
  return 'SET_MATERIAL_TEMPERATURE FILAMENT=' + slot + ' ' + field.toUpperCase() + '=' + value
}

type Reading = Parameters<typeof thermalIssue>[0]
export interface HeatItem {
  key: string
  temperature: number
  target: number
  max: number
  min: number
  initial: number
  editable: boolean
  linked: boolean
  remote?: boolean
}

export function syncedNames(config: unknown) {
  const raw = record(config).sync_heaters
  const names: unknown[] = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : []
  return names
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.trim())
    .filter(Boolean)
}

export function heatItems(
  readings: Reading[],
  printer: Record<string, unknown>,
  printing: boolean,
  hasDryerMacro: boolean,
  limitsOnly = false
) {
  const state = profileState(printer[materialState])
  const limits = new Map(
    readings.map(h => [h.key.replace(/^heater_generic /, ''), hardwareLimit(h.key, h.config)])
  )
  const linked = new Set(readings.flatMap(h => syncedNames(h.config)))
  const buffered = hasBufferSystem(printer)
  const items: HeatItem[] = readings.map(heater => {
    const { key, temperature, target, config } = heater
    const short = key.replace(/^heater_generic /, '')
    const nozzle = nozzleNumber(key)
    const followers = syncedNames(config)
    let max = Math.min(limits.get(short) ?? 0, ...followers.map(name => limits.get(name) ?? 0))
    let initial = Math.round(target)
    let editable = !thermalIssue(heater) && identifier(short) && !linked.has(short)
    if (nozzle) {
      editable = editable && !printing
      const slot = boundSlot(state.bindings, nozzle - 1, buffered)
      const profile = slot === undefined ? {} : record(state.profiles[slot])
      const setting = numberValue(profile.extrude)
      if (setting !== undefined && setting > 0) {
        max = Math.min(max, Math.floor(setting + 30))
        if (target === 0) initial = Math.round(setting)
      }
    } else if (key === dryerKey) {
      if (state.supported) max = Math.min(max, Math.floor(state.dryingLimit))
      editable = editable && hasDryerMacro
    }
    return {
      key,
      temperature,
      target,
      max,
      min: Math.max(1, Math.ceil(heater.minTemp)),
      initial: Math.min(initial, max),
      editable: editable && (max > 0 || target > 0),
      linked: linked.has(short)
    }
  })

  const room = record(printer['temperature_sensor PRINTING_ROOM'])
  const temperature =
    limitsOnly && items.some(item => item.key === roomKey)
      ? undefined
      : numberValue(room.temperature)
  if (temperature !== undefined) {
    const chamber = items.find(item => item.key === roomKey)
    if (chamber) chamber.temperature = temperature
    else {
      items.push({
        key: roomKey,
        temperature,
        target: 0,
        min: 1,
        max: 0,
        initial: 0,
        editable: false,
        linked: false
      })
    }
  }

  const remote = record(printer['gcode_macro SET_FMROOM_TEMP'])
  const remoteValue = numberValue(remote.temperature)
  const target = numberValue(remote.target)
  const settings = record(record(printer.configfile).settings)
  if (
    !items.some(item => item.key === dryerKey) &&
    !settings[dryerKey.toLowerCase()] &&
    Number(record(printer['gcode_macro HTTPCONN_STATUS']).heartbeat) > 0 &&
    remoteValue !== undefined &&
    target !== undefined &&
    target >= 0
  ) {
    const limit =
      numberValue(remote.max_temperature) ??
      numberValue(record(settings['gcode_macro set_fmroom_temp']).variable_max_temperature)
    const max = Math.max(
      0,
      Math.floor(
        Math.min(
          limit ?? (state.ready ? state.dryingLimit : 0),
          state.supported ? state.dryingLimit : 150,
          150
        )
      )
    )
    items.push({
      key: dryerKey,
      temperature: remoteValue,
      target,
      max,
      min: 1,
      initial: Math.min(Math.round(target), max),
      linked: false,
      remote: true,
      editable: hasDryerMacro && (max > 0 || target > 0)
    })
  }
  const rank = (key: string) =>
    nozzleNumber(key) ? 0 : key.includes('heater_bed') ? 1 : key.startsWith(roomKey) ? 2 : 3
  return items.sort(
    (a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key, 'en', { numeric: true })
  )
}

export function heatCommand(item: HeatItem, value: number) {
  if (
    !item.editable ||
    item.linked ||
    !integer(value, 0, item.max) ||
    (value !== 0 && value < item.min)
  ) {
    return
  }
  const nozzle = nozzleNumber(item.key)
  if (nozzle) return 'M104 T' + (nozzle - 1) + ' S' + value
  if (item.key === 'heater_bed') return 'M140 S' + value
  if (item.key === dryerKey) return 'SET_FMROOM_TEMP TEMP=' + value
  const name = item.key.replace(/^heater_generic /, '')
  if (identifier(name)) return 'SET_HEATER_TEMPERATURE HEATER=' + name + ' TARGET=' + value
}

export function cycleFan(name: string, speed: number, main = false) {
  if (!identifier(name) || !Number.isFinite(speed) || speed < 0 || speed > 1) return
  // M106 rounds a fraction to an 8-bit PWM level, e.g. 25% is 64/255.
  const level = main ? Math.round(speed * 255) / 255 - 0.5 / 255 : speed
  const next = ((Math.ceil(level * 4) + 1) % 5) / 4
  if (main) return next === 0 ? 'M107' : 'M106 S' + Math.round(next * 255)
  return 'SET_FAN_SPEED FAN=' + name + ' SPEED=' + next
}

export function timedPreheat(
  bed: HeatItem | undefined,
  chamber: HeatItem | undefined,
  targets: [number, number],
  minutes: number
) {
  if (!integer(minutes, 1, 1440) || !targets.some(value => value > 0)) return
  for (const [index, item] of [bed, chamber].entries()) {
    const value = targets[index]
    if (value !== 0 && (!item || !heatCommand(item, value))) return
  }
  return 'START_PREHEAT BED=' + targets[0] + ' CHAMBER=' + targets[1] + ' DURATION=' + minutes * 60
}

export function directions(turn: unknown, tiertime: boolean) {
  // MaintAxis.motionDirection reverses Y after StyleDef.jogMove applies jog_turn.
  const rotation = numberValue(turn) ?? 0
  const offset = tiertime && [90, 180, 270].includes(rotation) ? rotation / 90 : 0
  const order = tiertime ? ['X+', 'Y-', 'X-', 'Y+'] : ['Y+', 'X+', 'Y-', 'X-']
  return [0, 1, 2, 3].map(slot => order[(slot + 4 - offset) % 4])
}

export function jogDistance(direction: string, step: number, fine: boolean, toolhead: unknown) {
  if (!motionSteps.includes(step)) return
  return boundedJog(direction, step / (fine ? 10 : 1), toolhead)
}

export function boundedJog(direction: string, step: number, toolhead: unknown) {
  if (!/^[XYZ][+-]$/.test(direction) || !Number.isFinite(step) || step <= 0) return
  const head = record(toolhead)
  const homed = String(head.homed_axes || '')
  const axis = direction[0] as Axis
  if (axis === 'Z' ? !homed.includes('z') : !homed.includes('x') || !homed.includes('y')) return
  const index = 'XYZ'.indexOf(axis)
  const at = (value: unknown) => (Array.isArray(value) ? numberValue(value[index]) : undefined)
  const current = at(head.position)
  const min = at(head.axis_minimum)
  const max = at(head.axis_maximum)
  const distance = step * (direction.endsWith('-') ? -1 : 1)
  if (
    current === undefined ||
    min === undefined ||
    max === undefined ||
    min >= max ||
    current + distance < min ||
    current + distance > max
  ) {
    return
  }
  return { axis, distance }
}

export function hasBufferSystem(printer: Record<string, unknown>) {
  if (record(printer.filabuffer).enabled === false) return false
  return (
    printer.filabuffer != null || Object.keys(printer).some(key => key.startsWith('filabuffer '))
  )
}
