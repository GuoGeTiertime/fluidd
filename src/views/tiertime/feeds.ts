import { feedLengths, hasBufferSystem, identifier, integer, numberValue, record } from './controls'
import { nozzleNumber } from './printer'

export type RouteAction = 'selectSource' | 'prepare' | 'reset' | 'retract'
export const routeCommands = {
  selectSource: 'FILA_BUFFER_SELECT_FEEDER',
  prepare: 'FILA_BUFFER_INIT_FILAMENT',
  reset: 'FILA_BUFFER_RESET_FEEDER',
  retract: 'FILA_BUFFER_RETRACT_FILAMENT'
}

export function sensorValue(value: unknown) {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  return undefined
}

export function channelLabel(group: number, channel: number) {
  return (
    group +
    1 +
    '-' +
    (channel >= 0 && channel < 26 ? String.fromCharCode(65 + channel) : String(channel + 1))
  )
}

export function sensorFor<T extends { reading: unknown }>(
  lights: T[],
  buffer: string,
  role: 'runout' | 'buffer' | 'inlet',
  feeder?: string
) {
  // Feeder names are only unique within their buffer. Never guess from object names.
  const matches = lights.filter(item => {
    const point = record(item.reading)
    return (
      point.filabuffer === buffer &&
      point.filabuffer_role === role &&
      (role === 'runout' || point.filabuffer_feeder === feeder)
    )
  })
  return matches.length === 1 ? matches[0] : undefined
}

export function bufferRows(printer: Record<string, unknown>) {
  if (!hasBufferSystem(printer)) return []
  const manager = record(printer.filabuffer)
  const entries =
    manager.buffers != null
      ? Object.entries(record(manager.buffers))
      : Object.entries(printer).filter(([name]) => name.startsWith('filabuffer '))
  const power = printer['output_pin POWER_AFS']
  const powered = power == null || Number(record(power).value) > 0
  return entries
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .flatMap(([key, data]) => {
      const values = record(data)
      const nozzle = nozzleNumber(String(values.extruder ?? ''))
      if (!nozzle) return []
      const name = typeof values.name === 'string' ? values.name : key.replace(/^filabuffer /, '')
      const feeders = record(values.feeders)
      const active = String(values.active_feeder ?? '')
      const manual = values.feed_mode === 'manual'
      const status = record(values.buffer_state)
      const channels = Object.entries(feeders).map(([channel, row]) => {
        const source = record(row)
        const state = String(source.state ?? '')
        return {
          name: channel,
          state,
          active: channel === active,
          inlet: source.inlet,
          buffer: source.buffer,
          stationary: source.is_feeding === false || source.is_feeding === 0,
          stopped:
            source.is_feeding === false &&
            source.cur_feed_len === 0 &&
            !!state &&
            !['init', 'retract'].includes(state),
          moving: state === 'init' || state === 'retract' || !!source.is_feeding,
          error: state === 'error' || !!source.errmsg || !!source.error,
          errorText: String(source.errmsg || source.error || ''),
          length: numberValue(source.cur_feed_len),
          total: numberValue(source.total_mm)
        }
      })
      return [
        {
          key,
          name,
          tool: nozzle - 1,
          active,
          manual,
          nativeModes: typeof values.filament_mode === 'string' && values.filament_mode.length > 0,
          feedMode: String(values.feed_mode ?? ''),
          filamentMode: String(values.filament_mode || values.feed_mode || ''),
          lockedFeeder: String(values.locked_feeder || ''),
          channels,
          powered,
          outlet:
            typeof values.runout === 'boolean' && !values.locked_feeder
              ? !values.runout
              : undefined,
          indicators: {
            jam: sensorValue(status.jam),
            low: sensorValue(status.low),
            full: sensorValue(status.full)
          },
          mode: String(values.mode ?? ''),
          locked: !!values.locked_feeder,
          runout: values.runout === true,
          jam: !!status.jam,
          low: !!status.low,
          full: !!status.full,
          error: typeof values.error === 'string' ? values.error : '',
          busy: channels.some(channel => channel.moving)
        }
      ]
    })
}

export type BufferRow = ReturnType<typeof bufferRows>[number]

export function needsCut(row: BufferRow, channel: BufferRow['channels'][number]) {
  return row.outlet === true && sensorValue(channel.buffer) === true
}
// A previous cut is relevant only to the same stopped, still-loaded path.
export function cutContext(row?: BufferRow) {
  if (
    !row ||
    !row.powered ||
    row.mode !== 'disabled' ||
    row.active ||
    row.busy ||
    row.locked ||
    row.manual ||
    row.error ||
    row.jam ||
    !row.outlet
  ) {
    return ''
  }
  if (row.channels.filter(c => sensorValue(c.buffer) === true).length !== 1) return ''
  return JSON.stringify([
    row.name,
    row.key,
    row.tool,
    row.filamentMode,
    row.channels.map(c => [c.name, c.state, c.buffer, c.inlet, c.error])
  ])
}
export function routeCommand(row: BufferRow, name: string, action: RouteAction, cut = '') {
  const channel = row.channels.find(c => c.name === name)
  if (!row.powered || !identifier(row.name) || !identifier(name) || !channel || row.busy) return
  if (action === 'retract') {
    if (
      row.manual ||
      row.locked ||
      row.jam ||
      !['work', 'error', 'disabled'].includes(row.mode) ||
      !['insert', 'ready', 'buffered', 'active', 'runout', 'error'].includes(channel.state) ||
      row.outlet == null ||
      sensorValue(channel.buffer) == null ||
      sensorValue(channel.inlet) == null ||
      (!sensorValue(channel.buffer) && !sensorValue(channel.inlet)) ||
      (needsCut(row, channel) && (!cut || cut !== cutContext(row)))
    ) {
      return
    }
    // The printer owns its configured retraction speed and travel limits.
  } else if (action === 'reset') {
    if (!['work', 'error', 'disabled'].includes(row.mode) || !channel.error) return
  } else {
    if (
      row.manual ||
      row.locked ||
      row.mode !== 'work' ||
      row.jam ||
      row.error ||
      channel.error ||
      channel.active
    ) {
      return
    }
    if (action === 'prepare') {
      if (
        !['insert', 'ready'].includes(channel.state) ||
        Number(channel.inlet) !== 1 ||
        (channel.buffer !== false && channel.buffer !== 0)
      ) {
        return
      }
    } else if (action === 'selectSource') {
      if (
        channel.state !== 'buffered' &&
        (channel.state !== 'ready' ||
          row.channels.some(c => c.state === 'buffered' || c.state === 'active'))
      ) {
        return
      }
    } else return
  }
  return routeCommands[action] + ' BUFFER=' + row.name + ' FEEDER=' + channel.name
}

export function routeReady(rows: BufferRow[], tool: number) {
  const routes = rows.filter(row => row.tool === tool)
  if (routes.length !== 1) return false
  const row = routes[0]
  // ScreenQML manual spool confirmations live on the touchscreen, never infer them here.
  return (
    row.mode === 'work' &&
    row.powered &&
    !row.manual &&
    !row.busy &&
    !row.error &&
    !row.jam &&
    !row.runout &&
    row.channels.some(c => c.active && c.state === 'active' && !c.error)
  )
}

export function feedMacro(
  tool: number,
  temperature: number,
  length: number,
  retract: boolean,
  min: number,
  max: number
) {
  if (!integer(tool) || !integer(temperature, min, max) || !feedLengths.includes(length)) return
  return (
    (retract ? 'UI_WITHDRAW' : 'UI_EXTRUDE') +
    ' N=' +
    tool +
    ' TEMP=' +
    temperature +
    ' SPEED=5 LEN=' +
    length +
    (retract ? ' COOL=0' : ' CLEAN=0')
  )
}

export interface SpoolNote {
  kind?: string
  capacity?: number
  name?: string
  color?: string
  weight?: number
  extrude?: number
  bed?: number
  chamber?: number
  pressureAdvance?: number
}

// A single print server can serve different printers with the same model number.
export function modelNamespace(base: string, name: unknown) {
  return typeof name === 'string' && name.trim()
    ? base + 'model.' + encodeURIComponent(name.trim()) + '.'
    : base
}

// List browser-only records too. Match the complete printer namespace before parsing the slot.
export function storedSlots(namespace: string, keys: string[]) {
  return keys.flatMap(key => {
    if (!key.startsWith(namespace)) return []
    const id = key.slice(namespace.length)
    return /^(?:0|[1-9]\d*)$/.test(id) && integer(Number(id)) ? [Number(id)] : []
  })
}

export function readNote(value: string | null): SpoolNote {
  try {
    const note = record(JSON.parse(value || '{}'))
    return {
      kind: typeof note.kind === 'string' ? note.kind.slice(0, 32) : undefined,
      capacity: integer(note.capacity, 1, 99999) ? note.capacity : undefined,
      name: typeof note.name === 'string' ? note.name.slice(0, 42) : undefined,
      color:
        typeof note.color === 'string' && /^#[0-9a-f]{6}$/i.test(note.color)
          ? note.color
          : undefined,
      // Print estimates can be fractional or below zero until corrected.
      weight:
        typeof note.weight === 'number' && Math.abs(note.weight) <= 99999 ? note.weight : undefined,
      bed: integer(note.bed, 0, 300) ? note.bed : undefined,
      chamber: integer(note.chamber, 0, 320) ? note.chamber : undefined,
      pressureAdvance:
        typeof note.pressureAdvance === 'number' &&
        note.pressureAdvance >= 0 &&
        note.pressureAdvance <= 1
          ? note.pressureAdvance
          : undefined,
      extrude: integer(note.extrude, 1, 500) ? note.extrude : undefined
    }
  } catch {
    return {}
  }
}

export function viewedSlot(
  selectedSlot: number | null,
  activeSlot: number | undefined,
  buffered: boolean,
  isActive?: boolean
) {
  // The touchscreen may override its channel-to-spool mapping locally.
  // A non-active channel must never inherit the temperature of the live binding.
  if (selectedSlot !== null) return selectedSlot
  return buffered && !isActive ? undefined : activeSlot
}
