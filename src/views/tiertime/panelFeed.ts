import Vue from 'vue'
import type { Heater } from '@/store/printer/types'
import { firstThermalIssue, thermalIssue, type ThermalState } from './printer'
import { boardLabels, doorLabels, loadCell } from './toolSensors'

type Status = Partial<Klipper.PrinterState>
type Objects = Record<string, string[] | null>
type Apply = (status: Status) => void
type Transport = {
  printerObjectsList: () => unknown
  printerObjectsSubscribe: (
    objects: Objects,
    options: { dispatch: undefined }
  ) => Promise<Moonraker.KlippyApis.ObjectsSubscribeResponse>
}
type StreamStore = {
  state: {
    socket: { acceptingNotifications: boolean }
    printer: { printer: ThermalState & { print_stats?: { state?: string } } }
  }
  typedGetters: { 'printer/getHeaters': Heater[] }
  typedDispatch: (name: 'socket/notifyStatusUpdate', status: Status) => unknown
}
type OpticalFeed = {
  lights: readonly string[]
  readingsOnly?: boolean
  presenceOnly?: boolean
  overview?: boolean
  inspect?: boolean
}
const toolFeeds = [
  'panelDoors',
  'panelTemperatures',
  'toolFeeders',
  'toolReport',
  'toolSettings'
] as const
type ToolFeed = (typeof toolFeeds)[number]
const isTool = (feed: PanelFeed): feed is ToolFeed => toolFeeds.some(name => feed === name)
export type PanelFeed =
  | OpticalFeed
  | ToolFeed
  | 'main'
  | 'fans'
  | 'temperatures'
  | 'doors'
  | 'filament'
  | 'mesh'
  | 'clock'
  | 'adjust'

// The print job, motion limits, interlocks and thermal checks run on every screen.
// Optional objects are requested only while their controls are in use.
const shared = new Set([
  'webhooks',
  'heaters',
  'pause_resume',
  'print_stats',
  'display_status',
  'virtual_sdcard',
  'manual_probe',
  'bed_screws',
  'screws_tilt_adjust',
  'probe_accuracy',
  'save_variables',
  'gcode_macro VAR_MODEL',
  'gcode_macro _MATERIAL_TEMP_STATE',
  'gcode_macro _PREHEAT_STATE',
  'gcode_macro HTTPCONN_STATUS',
  'gcode_macro SET_FMROOM_TEMP',
  'gcode_macro LIGHT_ON',
  'gcode_macro LIGHT_OFF',
  'output_pin LIGHT',
  'output_pin POWER_AFS',
  'filabuffer',
  'hall_filament_width_sensor'
])

export function panelObjects(
  keys: string[],
  feed: PanelFeed,
  initial = false,
  extra: readonly ToolFeed[] = []
): Objects {
  const wants = (name: ToolFeed) => feed === name || extra.includes(name)
  const selected: Objects = {}
  const optics = typeof feed === 'object'
  const filament = optics || feed === 'filament'
  const readings = optics && (feed.readingsOnly || feed.presenceOnly)
  for (const key of keys) {
    if (key === 'configfile') {
      selected[key] = initial
        ? null
        : ['warnings', 'save_config_pending', 'save_config_pending_items']
    } else if (key === 'gcode') {
      if (initial) {
        selected[key] = ['commands']
      }
    } else if (key === 'idle_timeout') {
      selected[key] = ['state']
    } else if (key === 'toolhead') {
      selected[key] = [
        'extruder',
        'homed_axes',
        'axis_minimum',
        'axis_maximum',
        'position',
        'max_velocity'
      ]
      if (feed === 'clock') selected[key].push('estimated_print_time')
    } else if (key === 'gcode_move') {
      selected[key] =
        feed === 'adjust'
          ? ['gcode_position', 'speed_factor', 'extrude_factor']
          : ['gcode_position']
    } else if (/^extruder\d*$|^heater_bed$|^heater_generic /.test(key)) {
      selected[key] = ['temperature', 'target', 'power', 'can_extrude']
      if (feed === 'adjust' && key.startsWith('extruder')) selected[key].push('pressure_advance')
    } else if (/^mcu(?: |$)/.test(key)) {
      selected[key] = ['non_critical_disconnected']
    } else if (
      key === 'temperature_sensor PRINTING_ROOM' ||
      (feed === 'temperatures' && key.startsWith('temperature_sensor ')) ||
      (wants('panelTemperatures') && key.startsWith('temperature_sensor ') && key in boardLabels)
    ) {
      selected[key] = ['temperature']
    } else if (
      shared.has(key) ||
      /^(?:filabuffer|filament_switch_sensor|filament_motion_sensor) /.test(key)
    ) {
      selected[key] = null
    } else if (feed === 'fans' && (key === 'fan' || key.startsWith('fan_generic '))) {
      selected[key] = ['speed', 'max_power']
    } else if (filament && key.startsWith('filament_light_sensor ')) {
      if (readings) {
        const fields = ['filabuffer', 'filabuffer_role', 'filabuffer_feeder']
        if (feed.lights.includes(key.slice('filament_light_sensor '.length))) {
          if (feed.presenceOnly) fields.push('enabled', 'filament_detected')
          else fields.push('lux', 'filament_detected')
        }
        selected[key] = fields
        continue
      }
      // Retain interlocks and edit preconditions even when the sensor scrolls out of view.
      selected[key] = [
        'filament_detected',
        'lux_present',
        'lux_runout',
        'jump_threshold',
        'filabuffer',
        'filabuffer_role',
        'filabuffer_feeder'
      ]
      if (!optics || feed.lights.includes(key.slice('filament_light_sensor '.length))) {
        selected[key].push('lux')
        if (!optics || !feed.overview) selected[key].push('lux_min', 'lux_max')
        if (
          optics &&
          feed.inspect &&
          !keys.includes('gcode_macro AUTO_SET_FILAMENT_LIGHT_THRESHOLD')
        ) {
          selected[key].push('cal_lux_min', 'cal_lux_max', 'calib_var_prefix')
        }
      }
    } else if (
      filament &&
      !readings &&
      !(optics && (feed.overview || feed.inspect)) &&
      key.startsWith('feeder ')
    ) {
      selected[key] = null
    } else if ((feed === 'doors' || wants('panelDoors')) && key === 'query_endstops') {
      selected[key] = ['last_query']
    } else if (
      (feed === 'doors' && key.startsWith('gcode_button ')) ||
      (wants('panelDoors') && key.startsWith('gcode_button ') && key in doorLabels)
    ) {
      selected[key] = ['state']
    } else if (key === loadCell) {
      if (feed === 'temperatures' || wants('panelTemperatures')) selected[key] = ['weight']
      if (wants('toolReport')) {
        selected[key] = [
          'weight',
          'weight1',
          'weight2',
          'weight3',
          'weight4',
          'comm_err1',
          'comm_err2',
          'comm_err3',
          'comm_err4'
        ]
      }
    } else if ((wants('toolFeeders') || wants('toolReport')) && key.startsWith('feeder ')) {
      selected[key] = ['enable', 'inited', 'fila_state', 'switch_state']
      if (wants('toolReport')) selected[key].push('runout_pos', 'cur_feed_len', 'total_feed_len')
    } else if (wants('toolSettings') && key === 'gcode_macro START_PRINT') {
      selected[key] = ['in_start']
    } else if (feed === 'mesh' && key === 'bed_mesh') {
      selected[key] = null
    }
  }
  return selected
}

const sensorFields =
  /^(?:temperature|power|lux|lux_min|lux_max|estimated_print_time|print_duration|total_duration|filament_used|progress|file_position|gcode_position)$/

function logField(key: string, field: string): boolean {
  return (
    (key === 'print_stats' && /^(?:message|printstep_msg|prompt_msg)$/.test(field)) ||
    (key === 'display_status' && field === 'message')
  )
}

// Keep the latest display readings even if no further packet arrives. A fault or a
// change in print state, target, limits, position or sensor state flushes immediately.
export class PanelReadings {
  private pending: Status = {}
  private timer?: ReturnType<typeof setTimeout>

  clear() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.pending = {}
  }

  receive(data: Status, store: StreamStore) {
    if (!store.state.socket.acceptingNotifications) return
    const printing = store.state.printer.printer.print_stats?.state === 'printing'
    let changed = false
    let now = false
    let heaters: Heater[] | undefined
    let signals: Status | undefined
    for (const key in data) {
      const row = data[key]
      if (!row) continue
      const optical = key.startsWith('filament_light_sensor ')
      const entry = this.pending[key] ?? {}
      for (const field in row) {
        // Deliver interlocks, threshold edits and print log transitions
        // immediately, independently of the slower display readings.
        if ((printing && logField(key, field)) || (optical && !sensorFields.test(field))) {
          signals ??= {}
          const signal = signals[key] ?? (signals[key] = {})
          signal[field] = row[field]
          continue
        }
        this.pending[key] ??= entry
        changed = true
        entry[field] = row[field]
        // Jog controls need the current position immediately. During a print the
        // position is display-only. Pause, completion or a fault flushes it first.
        const printDisplay =
          printing &&
          ((field === 'position' && key === 'toolhead') ||
            (key === 'print_stats' && field === 'info'))
        const reportValue =
          (key === loadCell && /^(?:weight[1-4]?|comm_err[1-4])$/.test(field)) ||
          (key.startsWith('feeder ') && /^(?:runout_pos|cur_feed_len|total_feed_len)$/.test(field))
        if (!printDisplay && !reportValue && !sensorFields.test(field)) now = true
      }
      if (
        !now &&
        ('temperature' in row || 'power' in row) &&
        !key.startsWith('temperature_sensor ')
      ) {
        heaters ??= store.typedGetters['printer/getHeaters']
        const heater = heaters.find(item => item.key === key)
        if (!heater || thermalIssue({ ...heater, ...entry }, store.state.printer.printer)) {
          now = true
        }
      }
    }
    if (signals) {
      // A state change (for example an error and its reason) is atomic.
      if (now) {
        for (const key in signals) Object.assign((this.pending[key] ??= {}), signals[key])
      } else {
        store.typedDispatch('socket/notifyStatusUpdate', signals)
      }
    }
    if (!changed) return
    const flush = () => {
      const batch = this.pending
      this.clear()
      if (store.state.socket.acceptingNotifications) {
        store.typedDispatch('socket/notifyStatusUpdate', batch)
      }
    }
    if (now) flush()
    else if (!this.timer) this.timer = setTimeout(flush, 950)
  }
}

// Moonraker replaces a connection's entire subscription. Never overlap two changes,
// and use a fresh snapshot before enabling controls that were unsubscribed.
export class PanelSession extends PanelReadings {
  constructor(private readonly transport: Transport) {
    super()
  }
  active = false
  readonly status = Vue.observable({
    ready: true,
    failed: false,
    presenceScope: undefined as readonly string[] | undefined,
    lightScope: undefined as readonly string[] | undefined,
    channels: {} as Record<string, Record<string, unknown>>,
    issue: undefined as ReturnType<typeof firstThermalIssue>,
    options: [] as Heater[]
  })

  // A fluctuating temperature must not invalidate every control and navigation button.
  // Keep live readings in Vuex. Publish control metadata only when limits, targets or faults change.
  checkHeaters(heaters: Heater[], expected: string[], machine?: ThermalState) {
    const issue = firstThermalIssue(heaters, expected, machine)
    const prev = this.status.issue
    const changed = issue?.key !== prev?.key || issue?.reason !== prev?.reason
    if (changed) this.status.issue = issue
    const last = this.status.options
    if (
      changed ||
      last.length !== heaters.length ||
      heaters.some((row, i) => {
        const before = last[i]
        return (
          row.key !== before.key ||
          row.config !== before.config ||
          row.target !== before.target ||
          row.disconnected !== before.disconnected
        )
      })
    ) {
      this.status.options = Object.freeze(heaters.slice()) as Heater[]
    }
  }
  // Adding many optional objects to the root printer state invalidates every
  // computed property that holds a reference to it. Only the diagnostics views
  // use these sensor groups, so keep their reactive rows local to the panel.
  readChannels(data: Status): Status {
    let shared = data
    for (const key in data) {
      if (
        key !== loadCell &&
        !key.startsWith('filament_light_sensor ') &&
        !key.startsWith('feeder ')
      ) {
        continue
      }
      const row = data[key]
      if (shared === data) shared = { ...data }
      delete shared[key]
      if (!row) continue
      const previous = this.status.channels[key]
      if (!previous) Vue.set(this.status.channels, key, { ...row })
      else {
        for (const field in row) {
          if (previous[field] !== row[field]) Vue.set(previous, field, row[field])
        }
      }
    }
    return shared
  }

  private keys: string[] = []
  private apply?: Apply
  private requested: PanelFeed = 'main'
  private current: PanelFeed = 'main'
  private tools: ToolFeed[] = []
  private connected = false
  private loading = false
  private version = 0
  private release?: ReturnType<typeof setTimeout>

  configure(active: boolean, subscribed: boolean) {
    if (this.active === active) return
    this.disconnect()
    this.active = active
    this.requested = 'main'
    if (subscribed) this.transport.printerObjectsList()
  }

  disconnect() {
    this.clear()
    clearTimeout(this.release)
    this.version++
    this.keys = []
    this.tools = []
    this.status.issue = undefined
    this.status.options = []
    this.scope('main')
    this.status.channels = {}
    this.apply = undefined
    this.loading = false
    this.connected = false
    this.status.ready = true
    this.status.failed = false
  }

  hasLights() {
    return this.active && this.keys.some(key => key.startsWith('filament_light_sensor '))
  }

  knows(key: string) {
    return this.active && this.keys.includes(key)
  }

  initialize(keys: string[], apply: Apply) {
    this.disconnect()
    this.keys = keys
    this.apply = apply
    this.current = this.requested
    this.tools = isTool(this.current) ? [this.current] : []
    return panelObjects(keys, this.current, true)
  }

  attached() {
    this.connected = true
    this.scope(this.current)
    this.show(this.requested)
  }

  private scope(feed: PanelFeed) {
    const optics = typeof feed === 'object' ? feed : undefined
    this.status.presenceScope = optics?.presenceOnly ? optics.lights : undefined
    this.status.lightScope = optics?.presenceOnly ? undefined : optics?.lights
  }

  show(feed: PanelFeed) {
    if (!this.active) return
    this.requested = feed
    if (!this.connected) return
    clearTimeout(this.release)
    this.status.failed = false
    const scrolling =
      typeof feed === 'object' && (this.current === 'filament' || typeof this.current === 'object')
    this.status.ready = feed === 'main' || scrolling || (!this.loading && this.covers(feed))
    if (this.loading) return
    if (this.covers(feed)) this.trimTools()
    else if (feed === 'main') {
      // The endstop tab may use only shared fields. Keep the same short
      // overlap as other tool tabs during a cycle through all three.
      const delay =
        this.current === 'adjust' ||
        this.current === 'filament' ||
        isTool(this.current) ||
        (typeof this.current === 'object' && this.current.presenceOnly)
          ? 550
          : 320
      this.release = setTimeout(() => this.subscribe(), delay)
    } else this.subscribe()
  }

  private covers(feed: PanelFeed) {
    if (this.current === feed || (isTool(feed) && this.tools.includes(feed))) return true
    // Re-entering the diagram creates a new object. Only reuse an identical
    // set of binary indicators. A lux view or a changed route needs a snapshot.
    const current = this.current
    return (
      typeof feed === 'object' &&
      !!feed.presenceOnly &&
      typeof current === 'object' &&
      !!current.presenceOnly &&
      feed.lights.length === current.lights.length &&
      feed.lights.every((light, i) => light === current.lights[i])
    )
  }

  // A rapid sequence of taps can reuse live snapshots from the same connection.
  // Limit the overlap to visited tools and drop it once the operator settles.
  private trimTools() {
    if (this.tools.length > 1) this.release = setTimeout(() => this.subscribe(0, true), 550)
  }

  retry() {
    this.show(this.requested)
  }

  private async subscribe(retry = 0, trimming = false) {
    const feed = this.requested
    const version = this.version
    if (!this.connected || !this.apply || this.loading || (!trimming && this.covers(feed))) return
    const extra = !trimming && isTool(feed) ? this.tools : []
    this.loading = true
    try {
      const { status } = await this.transport.printerObjectsSubscribe(
        panelObjects(this.keys, feed, false, extra),
        { dispatch: undefined }
      )
      if (version !== this.version) return
      // This snapshot supersedes pending display-only deltas from the old feed.
      this.clear()
      this.apply(status)
      this.current = feed
      this.tools = isTool(feed) ? [...extra, feed] : []
      if (this.requested === feed) this.trimTools()
      this.scope(feed)
    } catch {
      if (version !== this.version) return
      this.status.failed = !trimming && feed === this.requested && feed !== 'main'
      // A brief network error must not leave a high-rate feed active after exit.
      // Cancel this bounded backoff on the next view change or disconnect.
      if ((trimming || feed === 'main') && this.requested === feed && retry < 3) {
        this.release = setTimeout(() => this.subscribe(retry + 1, trimming), 1000 * 2 ** retry)
      }
    } finally {
      if (version === this.version) {
        this.loading = false
        if (this.requested !== feed) this.show(this.requested)
        else this.status.ready = this.covers(feed) || feed === 'main'
      }
    }
  }
}
