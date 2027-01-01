import type { Heater } from '@/store/printer/types'
import { panelObjects, PanelReadings, PanelSession } from '../panelFeed'
import type { PanelFeed } from '../panelFeed'

const transportStub = {
  printerObjectsList: vi.fn(),
  printerObjectsSubscribe:
    vi.fn<
      (
        objects: Record<string, string[] | null>
      ) => Promise<Moonraker.KlippyApis.ObjectsSubscribeResponse>
    >()
}

const light = 'filament_light_sensor inlet0'
const bed = 'heater_generic heater_bed6'
const keys = [
  'extruder',
  'extruder1',
  'heater_bed',
  bed,
  'heaters',
  'idle_timeout',
  'toolhead',
  'gcode_move',
  'webhooks',
  'print_stats',
  'display_status',
  'virtual_sdcard',
  'configfile',
  'gcode',
  'system_stats',
  'motion_report',
  'mcu',
  'temperature_sensor MCU',
  'temperature_sensor PRINTING_ROOM',
  'fan_generic fan2',
  'gcode_button door',
  'filament_switch_sensor feeder',
  'bed_mesh',
  'filabuffer',
  'output_pin POWER_AFS',
  'gcode_macro VAR_MODEL',
  'gcode_macro _PREHEAT_STATE',
  'gcode_macro _MATERIAL_TEMP_STATE',
  'feeder feeder1',
  light
]

const stub = {
  key: 'extruder',
  temperature: 24,
  minTemp: 0,
  maxTemp: 300,
  target: 0,
  power: 0,
  disconnected: false,
  config: { max_target: 260 }
} as unknown as Heater
function transport() {
  const typedDispatch = vi.fn()
  const store = {
    state: {
      socket: { acceptingNotifications: true },
      printer: { printer: { print_stats: { state: 'standby' } } }
    },
    typedGetters: { 'printer/getHeaters': [stub] },
    typedDispatch
  }
  return { store, typedDispatch }
}
const subscribe = vi.mocked(transportStub.printerObjectsSubscribe)
const main = () => {
  const session = new PanelSession(transportStub)
  const apply = vi.fn()
  session.configure(true, false)
  session.initialize(keys, apply)
  session.attached()
  return { session, apply }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Dedicated touch panel subscriptions', () => {
  it('keeps the heater guard, motion limits and printer state on every view', () => {
    const feeds: PanelFeed[] = [
      'main',
      'filament',
      'temperatures',
      'panelTemperatures',
      'toolFeeders',
      'toolSettings',
      'toolReport',
      'panelDoors',
      'doors',
      'fans',
      'mesh',
      'clock',
      'adjust'
    ]
    for (const feed of feeds) {
      const objects = panelObjects(keys, feed)
      for (const key of ['extruder', 'extruder1', 'heater_bed', bed]) {
        expect(objects[key]).toEqual(expect.arrayContaining(['temperature', 'target', 'power']))
      }
      expect(objects.toolhead).toContain('homed_axes')
      expect(objects.print_stats).toBeNull()
      expect(objects.webhooks).toBeNull()
      expect(objects['output_pin POWER_AFS']).toBeNull()
      expect(objects).not.toHaveProperty('system_stats')
      expect(objects).not.toHaveProperty('motion_report')
      expect(objects.idle_timeout).toEqual(['state'])
      expect(objects['filament_switch_sensor feeder']).toBeNull()
      expect(Object.keys(objects).every(k => keys.includes(k))).toBe(true)
    }
  })
  it('keeps names and limits available without streaming unrelated sensor channels', () => {
    const initial = panelObjects(keys, 'main', true)
    expect(initial.gcode).toContain('commands')
    expect(initial.configfile).toBeNull()
    expect(initial.toolhead).not.toContain('estimated_print_time')
    for (const key of ['fan_generic fan2', 'temperature_sensor MCU', 'bed_mesh', light]) {
      expect(initial[key]).toBeUndefined()
    }
    expect(panelObjects(keys, 'clock').toolhead).toContain('estimated_print_time')
    expect(panelObjects(keys, 'fans')['fan_generic fan2']).toContain('speed')
    expect(panelObjects(keys, 'temperatures')['temperature_sensor MCU']).toContain('temperature')
    expect(panelObjects(keys, 'filament')[light]).toContain('lux')
    expect(panelObjects(keys, 'mesh').bed_mesh).toBeNull()
  })
  it('subscribes to live optical values only for visible cards without dropping interlocks', async () => {
    const { session } = main()
    subscribe.mockResolvedValue({ status: {} })
    session.show('filament')
    await vi.advanceTimersByTimeAsync(1)
    session.show({ lights: [] })
    expect(session.status.ready).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    const filtered = subscribe.mock.calls[1][0][light]
    expect(filtered).not.toContain('lux')
    expect(filtered).not.toContain('lux_max')
    expect(filtered).toEqual(
      expect.arrayContaining(['lux_present', 'lux_runout', 'jump_threshold', 'filament_detected'])
    )
    expect(session.status.lightScope).toEqual([])
    session.show({ lights: ['inlet0'] })
    await vi.advanceTimersByTimeAsync(1)
    expect(subscribe.mock.calls[2][0][light]).toEqual(
      expect.arrayContaining(['lux', 'lux_min', 'lux_max'])
    )
    expect(session.status.lightScope).toEqual(['inlet0'])
    session.show('main')
    await vi.advanceTimersByTimeAsync(400)
    expect(session.status.lightScope).toBeUndefined()
    expect(subscribe.mock.calls[3][0]).not.toHaveProperty(light)
  })
  it('keeps optical and feeder readings local without disturbing other printer updates', () => {
    const { session } = main()
    const data = {
      [light]: { lux: 100, lux_present: 20 },
      'feeder f1': { enable: true },
      webhooks: { state: 'ready' as const, state_message: '' }
    }
    const payload = session.readChannels(data)
    expect(payload).toEqual({ webhooks: data.webhooks })
    expect(data[light].lux).toBe(100)
    const row = session.status.channels[light]
    session.readChannels({ [light]: { lux: 200 } } as Partial<Klipper.PrinterState>)
    expect(row).toBe(session.status.channels[light])
    expect(row).toEqual({ lux: 200, lux_present: 20 })
    expect(session.status.channels['feeder f1']).toEqual({ enable: true })
    session.disconnect()
    expect(session.status.channels).toEqual({})
  })
  it('never changes the subscription of a normal Fluidd client', () => {
    const session = new PanelSession(transportStub)
    session.configure(false, true)
    session.show('filament')
    expect(subscribe).not.toHaveBeenCalled()
    expect(transportStub.printerObjectsList).not.toHaveBeenCalled()
  })
  it('restores the full Fluidd subscription on leaving the panel', async () => {
    const { session } = main()
    session.configure(false, true)
    expect(transportStub.printerObjectsList).toHaveBeenCalledTimes(1)
    session.show('fans')
    expect(subscribe).not.toHaveBeenCalled()
  })
  it('serializes changes, drops obsolete requests and resumes only after a fresh snapshot', async () => {
    const { session, apply } = main()
    let deliver!: (value: Moonraker.KlippyApis.ObjectsSubscribeResponse) => void
    subscribe
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            deliver = resolve
          })
      )
      .mockResolvedValue({ status: {} })
    session.show('filament')
    session.show('temperatures')
    session.show('fans')
    expect(session.status.ready).toBe(false)
    expect(subscribe).toHaveBeenCalledTimes(1)
    deliver({ status: {} })
    await vi.advanceTimersByTimeAsync(1)
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(subscribe.mock.calls[1][0]['fan_generic fan2']).toContain('speed')
    expect(session.status.ready).toBe(true)
    session.show('main')
    await vi.advanceTimersByTimeAsync(200)
    session.show('fans')
    await vi.advanceTimersByTimeAsync(400)
    expect(subscribe).toHaveBeenCalledTimes(2)
    session.show('main')
    await vi.advanceTimersByTimeAsync(400)
    expect(subscribe.mock.calls[2][0][light]).toBeUndefined()
    expect(apply).toHaveBeenCalled()
  })
  it('briefly reuses the print adjustment snapshot and then releases pressure advance', async () => {
    const { session } = main()
    subscribe.mockResolvedValue({ status: {} })
    session.show('adjust')
    expect(session.status.ready).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(subscribe.mock.calls[0][0].extruder).toContain('pressure_advance')
    session.show('main')
    await vi.advanceTimersByTimeAsync(500)
    session.show('adjust')
    expect(session.status.ready).toBe(true)
    expect(subscribe).toHaveBeenCalledTimes(1)
    session.show('main')
    await vi.advanceTimersByTimeAsync(551)
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(subscribe.mock.calls[1][0].extruder).not.toContain('pressure_advance')
    expect(subscribe.mock.calls[1][0].gcode_move).toEqual(['gcode_position'])
    session.show('adjust')
    expect(session.status.ready).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(session.status.ready).toBe(true)
  })
  it('reuses only matching material diagram lamps and releases them on exit', async () => {
    const { session } = main()
    subscribe.mockResolvedValue({ status: {} })
    session.show({ presenceOnly: true, lights: ['inlet0'] })
    await vi.advanceTimersByTimeAsync(1)
    expect(subscribe.mock.calls[0][0][light]).not.toContain('lux')
    expect(session.status.presenceScope).toEqual(['inlet0'])
    session.show('main')
    await vi.advanceTimersByTimeAsync(500)
    session.show({ presenceOnly: true, lights: ['inlet0'] })
    await vi.advanceTimersByTimeAsync(600)
    expect(subscribe).toHaveBeenCalledTimes(1)
    session.show({ presenceOnly: true, lights: ['outlet0'] })
    await vi.advanceTimersByTimeAsync(1)
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(subscribe.mock.calls[1][0][light]).not.toContain('filament_detected')
    session.show({ readingsOnly: true, lights: ['outlet0'] })
    await vi.advanceTimersByTimeAsync(1)
    expect(subscribe).toHaveBeenCalledTimes(3)
    expect(session.status.presenceScope).toBeUndefined()
    session.show({ presenceOnly: true, lights: ['inlet0'] })
    await vi.advanceTimersByTimeAsync(1)
    session.show('main')
    await vi.advanceTimersByTimeAsync(551)
    expect(subscribe).toHaveBeenCalledTimes(5)
    expect(subscribe.mock.calls[4][0][light]).toBeUndefined()
    expect(session.status.presenceScope).toBeUndefined()
  })
  it('keeps stale controls locked after errors and permits retry', async () => {
    const { session } = main()
    subscribe.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ status: {} })
    session.show('filament')
    await vi.advanceTimersByTimeAsync(1)
    expect(session.status.failed).toBe(true)
    expect(session.status.ready).toBe(false)
    session.retry()
    await vi.advanceTimersByTimeAsync(1)
    expect(session.status.ready).toBe(true)
    expect(session.status.failed).toBe(false)
  })
  it('retries the release of optional channels without disabling the main controls', async () => {
    const { session } = main()
    subscribe
      .mockResolvedValueOnce({ status: {} })
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValue({ status: {} })
    session.show('filament')
    await vi.advanceTimersByTimeAsync(1)
    session.show('main')
    await vi.advanceTimersByTimeAsync(550)
    expect(session.status.ready).toBe(true)
    expect(subscribe).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(subscribe).toHaveBeenCalledTimes(3)
    expect(subscribe.mock.calls[2][0]).toEqual(panelObjects(keys, 'main'))
    await vi.advanceTimersByTimeAsync(10000)
    expect(subscribe).toHaveBeenCalledTimes(3)
  })
  it('cancels release retries if the operator returns to the sensor screen', async () => {
    const { session } = main()
    subscribe.mockResolvedValueOnce({ status: {} }).mockRejectedValueOnce(new Error('busy'))
    session.show('filament')
    await vi.advanceTimersByTimeAsync(1)
    session.show('main')
    await vi.advanceTimersByTimeAsync(560)
    session.show('filament')
    await vi.advanceTimersByTimeAsync(10000)
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(session.status.ready).toBe(true)
  })
  it('ignores replies from the previous connection', async () => {
    const { session, apply } = main()
    subscribe.mockResolvedValue({ status: {} })
    session.show('filament')
    session.disconnect()
    await vi.advanceTimersByTimeAsync(1000)
    expect(apply).not.toHaveBeenCalled()
  })
  it('rechecks cached T1 immediately on a mode-only update', () => {
    const { session } = main()
    const heaters = [stub, { ...stub, key: 'extruder1', temperature: 500, maxTemp: 1100 }]
    const expected = ['extruder', 'extruder1']
    const machine = {
      toolhead: { extruder: 'extruder' },
      save_variables: { variables: { single_tool: 1 } }
    }
    session.checkHeaters(heaters, expected, machine)
    expect(session.status.issue).toBeUndefined()
    machine.save_variables.variables.single_tool = 0
    session.checkHeaters(heaters, expected, machine)
    expect(session.status.issue).toEqual({ key: 'extruder1', reason: 'checkHigh' })
    machine.save_variables.variables.single_tool = 1
    session.checkHeaters(heaters, expected, machine)
    expect(session.status.issue).toBeUndefined()
  })
  it('does not invalidate control limits on a normal temperature change', () => {
    const { session } = main()
    session.checkHeaters([stub], ['extruder'])
    const options = session.status.options
    session.checkHeaters([{ ...stub, temperature: 42.7 }], ['extruder'])
    expect(session.status.options).toBe(options)
    session.checkHeaters([{ ...stub, temperature: 320 }], ['extruder'])
    expect(session.status.issue?.reason).toBe('outOfRange')
    session.checkHeaters([], ['extruder'])
    expect(session.status.issue?.reason).toBe('unavailable')
    session.checkHeaters([stub], ['extruder'])
    expect(session.status.issue).toBeUndefined()
  })
})
describe('Touchscreen live readings', () => {
  it('coalesces numeric display deltas and delivers the final sample without needing another packet', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    stream.receive({ [light]: { lux: 1, lux_min: 0.1 } }, store)
    stream.receive({ [light]: { lux: 3 } }, store)
    vi.advanceTimersByTime(600)
    expect(typedDispatch).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(typedDispatch).toHaveBeenCalledExactlyOnceWith('socket/notifyStatusUpdate', {
      [light]: { lux: 3, lux_min: 0.1 }
    })
  })
  it('coalesces layer coordinates but immediately refreshes position before a manual move', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    const display = { gcode_move: { gcode_position: [10, 2, 3, 0] } }
    stream.receive(display as Partial<Klipper.PrinterState>, store)
    expect(typedDispatch).not.toHaveBeenCalled()
    const motion = { toolhead: { position: [20, 2, 3, 0] } }
    stream.receive(motion as Partial<Klipper.PrinterState>, store)
    expect(typedDispatch).toHaveBeenCalledExactlyOnceWith('socket/notifyStatusUpdate', {
      ...display,
      ...motion
    })
  })
  it('keeps the latest print position and delivers it immediately on pause', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    store.state.printer.printer.print_stats.state = 'printing'
    for (let x = 1; x <= 3; x++) {
      const update = { toolhead: { position: [x, 2, 3, 0] } }
      stream.receive(update as Partial<Klipper.PrinterState>, store)
    }
    expect(typedDispatch).not.toHaveBeenCalled()
    stream.receive({ print_stats: { state: 'paused' } } as Partial<Klipper.PrinterState>, store)
    expect(typedDispatch).toHaveBeenCalledExactlyOnceWith('socket/notifyStatusUpdate', {
      toolhead: { position: [3, 2, 3, 0] },
      print_stats: { state: 'paused' }
    })
  })
  it('records every job message without flushing the display for each layer', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    store.state.printer.printer.print_stats.state = 'printing'
    for (let i = 1; i <= 4; i++) {
      const note = { message: 'step ' + i, printstep_msg: 'layer ' + i, prompt_msg: '' }
      const display = { message: 'line ' + i }
      stream.receive(
        {
          print_stats: {
            ...note,
            info: { current_layer: i, total_layer: 8 },
            print_duration: 40 + i
          },
          display_status: { ...display, progress: i / 8 },
          extruder: { temperature: 36 + i }
        } as unknown as Partial<Klipper.PrinterState>,
        store
      )
      expect(typedDispatch).toHaveBeenLastCalledWith('socket/notifyStatusUpdate', {
        print_stats: note,
        display_status: display
      })
      vi.advanceTimersByTime(220)
    }
    expect(typedDispatch).toHaveBeenCalledTimes(4)
    vi.advanceTimersByTime(70)
    expect(typedDispatch).toHaveBeenCalledTimes(5)
    expect(typedDispatch).toHaveBeenLastCalledWith('socket/notifyStatusUpdate', {
      print_stats: { info: { current_layer: 4, total_layer: 8 }, print_duration: 44 },
      display_status: { progress: 0.5 },
      extruder: { temperature: 40 }
    })
  })
  it('keeps a new job or fault and its message in the same immediate update', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    store.state.printer.printer.print_stats.state = 'printing'
    for (const stats of [
      { filename: 'other.gcode', message: 'start' },
      { state: 'error', message: 'lost pressure' },
      { pause_flag: 'pause', prompt_msg: 'change spool' },
      { operate_flag: 'finished', printstep_msg: 'done' }
    ]) {
      typedDispatch.mockClear()
      stream.receive({ extruder: { temperature: 50 } } as Partial<Klipper.PrinterState>, store)
      stream.receive({ print_stats: stats } as unknown as Partial<Klipper.PrinterState>, store)
      expect(typedDispatch).toHaveBeenCalledExactlyOnceWith('socket/notifyStatusUpdate', {
        extruder: { temperature: 50 },
        print_stats: stats
      })
    }
  })
  it('delivers threshold changes independently of temperature and light samples', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    for (let x = 0; x < 4; x++) {
      stream.receive(
        {
          extruder: { temperature: 37 + x },
          [light]: { lux: x, lux_present: 21 + x, filament_detected: x !== 3 }
        } as unknown as Partial<Klipper.PrinterState>,
        store
      )
      expect(typedDispatch).toHaveBeenLastCalledWith('socket/notifyStatusUpdate', {
        [light]: { lux_present: 21 + x, filament_detected: x !== 3 }
      })
      vi.advanceTimersByTime(220)
    }
    expect(typedDispatch).toHaveBeenCalledTimes(4)
    vi.advanceTimersByTime(100)
    expect(typedDispatch).toHaveBeenCalledTimes(5)
    expect(typedDispatch).toHaveBeenLastCalledWith('socket/notifyStatusUpdate', {
      extruder: { temperature: 40 },
      [light]: { lux: 3 }
    })
  })
  it('batches an unused T1 sample and delivers an active T1 fault immediately', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    Object.assign(store.state.printer.printer, {
      toolhead: { extruder: 'extruder' },
      save_variables: { variables: { single_tool: 1 } }
    })
    store.typedGetters['printer/getHeaters'].push({ ...stub, key: 'extruder1' })
    stream.receive({ extruder1: { temperature: 500 } } as Partial<Klipper.PrinterState>, store)
    expect(typedDispatch).not.toHaveBeenCalled()
    stream.receive(
      { extruder1: { power: 0.05, temperature: 500 } } as Partial<Klipper.PrinterState>,
      store
    )
    expect(typedDispatch).toHaveBeenCalledExactlyOnceWith('socket/notifyStatusUpdate', {
      extruder1: { power: 0.05, temperature: 500 }
    })
  })
  it('never delays a thermal fault or a changed command precondition', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    for (const patch of [
      { extruder: { temperature: 311 } },
      { extruder: { temperature: 269, power: 0 } },
      { extruder: { target: 100 } },
      { print_stats: { state: 'printing' } },
      { toolhead: { homed_axes: '' } },
      { [light]: { filament_detected: false } },
      { [light]: { lux_runout: 80 } }
    ]) {
      typedDispatch.mockClear()
      stream.receive(patch as Partial<Klipper.PrinterState>, store)
      expect(typedDispatch).toHaveBeenCalledTimes(1)
    }
  })
  it('ignores pending updates across disconnects and pre-subscription packets', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    stream.receive({ [light]: { lux: 22 } }, store)
    stream.clear()
    store.state.socket.acceptingNotifications = false
    stream.receive({ [light]: { lux_present: 44 } }, store)
    vi.advanceTimersByTime(1500)
    expect(typedDispatch).not.toHaveBeenCalled()
  })
})

describe('Maintenance tool page subscriptions', () => {
  const cell = 'hx71x HX714'
  const feeder = 'feeder feeder1'
  const board = 'temperature_sensor PAD'
  const door = 'gcode_button door_top'
  const start = 'gcode_macro START_PRINT'
  const hardware = [...keys, cell, board, door, start, 'query_endstops']
  it('limits portrait telemetry and separates the report from the filament page', () => {
    const home = panelObjects(hardware, 'main')
    for (const key of [cell, feeder, board, door, start, light]) expect(home[key]).toBeUndefined()
    const doors = panelObjects(hardware, 'panelDoors')
    expect(doors.query_endstops).toEqual(['last_query'])
    expect(doors[door]).toEqual(['state'])
    expect(doors['gcode_button door']).toBeUndefined()
    expect(doors[cell]).toBeUndefined()
    const temps = panelObjects(hardware, 'panelTemperatures')
    expect(temps[cell]).toEqual(['weight'])
    expect(temps[board]).toEqual(['temperature'])
    expect(temps['temperature_sensor MCU']).toBeUndefined()
    expect(temps[feeder]).toBeUndefined()
    const feed = panelObjects(hardware, 'toolFeeders')
    expect(feed[feeder]).toEqual(['enable', 'inited', 'fila_state', 'switch_state'])
    expect(feed[light]).toBeUndefined()
    expect(feed[cell]).toBeUndefined()
    const report = panelObjects(hardware, 'toolReport')
    expect(report[cell]).toContain('comm_err4')
    expect(report[feeder]).toContain('total_feed_len')
    expect(report[light]).toBeUndefined()
    expect(panelObjects(hardware, 'toolSettings')[start]).toEqual(['in_start'])
  })
  it('coalesces probe and length samples without delaying a command interlock', () => {
    const { store, typedDispatch } = transport()
    const stream = new PanelReadings()
    for (let weight = 0; weight < 4; weight++) {
      stream.receive({ [cell]: { weight }, [feeder]: { cur_feed_len: weight } }, store)
    }
    expect(typedDispatch).not.toHaveBeenCalled()
    vi.advanceTimersByTime(950)
    expect(typedDispatch).toHaveBeenCalledExactlyOnceWith('socket/notifyStatusUpdate', {
      [cell]: { weight: 3 },
      [feeder]: { cur_feed_len: 3 }
    })
    stream.receive({ [start]: { in_start: 1 } }, store)
    expect(typedDispatch).toHaveBeenCalledTimes(2)
  })
  it('keeps pressure readings out of global printer state and releases after returning', async () => {
    const { session } = main()
    subscribe.mockResolvedValue({ status: {} })
    session.show('toolReport')
    await vi.advanceTimersByTimeAsync(1)
    expect(session.readChannels({ [cell]: { weight: 0 } })).toEqual({})
    expect(session.status.channels[cell]).toEqual({ weight: 0 })
    session.show('main')
    await vi.advanceTimersByTimeAsync(551)
    expect(subscribe).toHaveBeenCalledTimes(2)
    expect(subscribe.mock.calls[1][0][feeder]).toBeUndefined()
    session.disconnect()
    expect(session.status.channels).toEqual({})
  })

  it('reuses live tools across fast taps and prunes to the last page after 550 ms', async () => {
    const { session } = main()
    session.initialize(hardware, vi.fn())
    session.attached()
    subscribe.mockResolvedValue({ status: {} })
    for (const page of ['panelDoors', 'panelTemperatures', 'toolFeeders'] as const) {
      session.show(page)
      expect(session.status.ready).toBe(false)
      await vi.advanceTimersByTimeAsync(250)
      expect(session.status.ready).toBe(true)
    }
    const active = subscribe.mock.calls[2][0]
    expect(active[door]).toEqual(['state'])
    expect(active[cell]).toEqual(['weight'])
    expect(active[feeder]).toEqual(['enable', 'inited', 'fila_state', 'switch_state'])
    expect(active[light]).toBeUndefined()
    for (const page of ['panelTemperatures', 'toolFeeders', 'panelDoors'] as const) {
      session.show(page)
      expect(session.status.ready).toBe(true)
      await vi.advanceTimersByTimeAsync(500)
    }
    expect(subscribe).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(51)
    expect(subscribe).toHaveBeenCalledTimes(4)
    expect(subscribe.mock.calls[3][0]).toEqual(panelObjects(hardware, 'panelDoors'))
    session.show('toolFeeders')
    expect(session.status.ready).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    session.disconnect()
    await vi.advanceTimersByTimeAsync(600)
    expect(subscribe).toHaveBeenCalledTimes(5)
  })

  it('retains the fresh snapshot if releasing extra fields fails and cancels retries on exit', async () => {
    const { session } = main()
    subscribe.mockResolvedValue({ status: {} })
    session.show('toolReport')
    await vi.advanceTimersByTimeAsync(20)
    session.show('toolFeeders')
    await vi.advanceTimersByTimeAsync(20)
    expect(subscribe.mock.calls[1][0][feeder]).toContain('cur_feed_len')
    subscribe.mockRejectedValueOnce(new Error('timeout'))
    await vi.advanceTimersByTimeAsync(550)
    expect(subscribe.mock.calls[2][0][feeder]).not.toContain('cur_feed_len')
    expect(session.status.ready).toBe(true)
    expect(session.status.failed).toBe(false)
    session.show('main')
    await vi.advanceTimersByTimeAsync(1500)
    expect(subscribe).toHaveBeenCalledTimes(4)
    expect(subscribe.mock.calls[3][0]).toEqual(panelObjects(keys, 'main'))
  })
  it('does not resubscribe on every lap when the limits tab has no separate door sensors', async () => {
    const { session } = main()
    session.initialize(
      hardware.filter(key => key !== door),
      vi.fn()
    )
    session.attached()
    subscribe.mockResolvedValue({ status: {} })
    for (let lap = 0; lap < 4; lap++) {
      for (const feed of ['panelTemperatures', 'toolFeeders', 'main'] as const) {
        session.show(feed)
        await vi.advanceTimersByTimeAsync(500)
        expect(session.status.ready).toBe(true)
      }
    }
    expect(subscribe).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(51)
    expect(subscribe).toHaveBeenCalledTimes(3)
    expect(subscribe.mock.calls[2][0][cell]).toBeUndefined()
    expect(subscribe.mock.calls[2][0][feeder]).toBeUndefined()
  })
})
