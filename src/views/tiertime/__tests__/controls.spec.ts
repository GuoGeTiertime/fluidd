import { capacityScript, pidScript, skewCommand } from '../calibration'
import {
  boundSlot,
  cycleFan,
  directions,
  dryerKey,
  hardwareLimit,
  heatCommand,
  heatItems,
  jogDistance,
  maintenanceTabs,
  materialState,
  profileCommand,
  profileState,
  roomKey,
  timedPreheat
} from '../controls'
import { bufferRows, feedMacro, readNote, viewedSlot, routeCommand, routeReady } from '../feeds'
import { thermalIssue } from '../printer'

describe('Maintenance navigation', () => {
  const ready = { safe: true, idle: true, activeJob: false, pending: false, hasExtruder: true }
  const job = { ...ready, idle: false, activeJob: true }

  it('allows monitoring during a running or paused print without enabling calibration', () => {
    expect(maintenanceTabs(job)).toEqual({
      motion: true,
      thermal: true,
      materials: true,
      calibration: false
    })
    expect(maintenanceTabs({ ...job, idle: true }).calibration).toBe(false)
    expect(maintenanceTabs({ ...job, hasExtruder: false }).materials).toBe(false)
    expect(maintenanceTabs(ready).calibration).toBe(true)
  })

  it('keeps startup, manual operations, unavailable controllers and thermal faults guarded', () => {
    for (const state of [
      { ...job, pending: true },
      { ...ready, idle: false },
      { ...ready, pending: true }
    ]) {
      expect(maintenanceTabs(state)).toEqual({
        motion: false,
        thermal: true,
        materials: false,
        calibration: false
      })
    }
    expect(maintenanceTabs({ ...job, safe: false })).toEqual({
      motion: false,
      thermal: false,
      materials: false,
      calibration: false
    })
  })
})

function heater(key: string, maxTarget?: number, maxTemp = 3000, extra = {}) {
  return {
    key,
    prettyName: key,
    temperature: 25,
    target: 0,
    power: 0,
    minTemp: -100,
    maxTemp,
    disconnected: false,
    config: {
      max_temp: maxTemp,
      ...(maxTarget !== undefined ? { max_target: maxTarget } : {}),
      ...extra
    }
  }
}
const table = {
  ready: 1,
  drying_limit: 55,
  data: {
    schema_version: 1,
    bindings: { '0': '3', '1': '2' },
    profiles: { '3': { extrude: 225 }, '2': { extrude: 260 } }
  }
}
const machine = { [materialState]: table }
const head = {
  homed_axes: 'xyz',
  position: [150, 120, 25],
  axis_minimum: [-11, -6, 0],
  axis_maximum: [600, 400, 500]
}

describe('Machine capabilities, independent of the marketing name and model ID', () => {
  it('UPHT300: two independent nozzles, jog_turn 90 and four chambers', () => {
    const heaters = [
      heater('extruder1', 500),
      heater('extruder', 500),
      heater('heater_bed', 350),
      heater(roomKey, 320),
      ...[2, 3, 4].map(n => heater(roomKey + '-' + n, 70)),
      heater(dryerKey, 150)
    ]
    const rows = heatItems(
      heaters,
      { ...machine, 'temperature_sensor PRINTING_ROOM': { temperature: 44.5 } },
      false,
      true
    )
    expect(rows.map(item => item.max)).toEqual([255, 290, 350, 320, 70, 70, 70, 55])
    expect(rows[3].temperature).toBe(44.5)
    expect(heatCommand(rows[1], 265)).toBe('M104 T1 S265')
    expect(heatCommand(rows[1], 291)).toBeUndefined()
    expect(heatCommand(rows[4], 50)).toBe('SET_HEATER_TEMPERATURE HEATER=PRINTING_ROOM-2 TARGET=50')
    expect(heatCommand(rows[7], 55)).toBe('SET_FMROOM_TEMP TEMP=55')
    expect(heatCommand(rows[7], 56)).toBeUndefined()
    expect(directions(90, true)).toEqual(['Y+', 'X+', 'Y-', 'X-'])
  })
  it('legacy UP400: reject sensor-scale targets and retain independent cutoffs', () => {
    const rows = heatItems(
      [heater('extruder'), heater('heater_bed', undefined, 1200), heater(roomKey, 12000, 12000)],
      {},
      false,
      false
    )
    expect(rows.map(item => item.max)).toEqual([250, 80, 40])
    for (const reading of [heater('extruder'), heater('extruder', 3000)]) {
      expect(thermalIssue({ ...reading, temperature: 520 })).toBe('checkHigh')
      expect(thermalIssue({ ...reading, temperature: 220 })).toBeUndefined()
    }
    expect(heatCommand(rows[0], 251)).toBeUndefined()
    expect(heatCommand(rows[1], 70)).toBe('M140 S70')
    expect(heatCommand(rows[2], 0)).toBe('SET_HEATER_TEMPERATURE HEATER=PRINTING_ROOM TARGET=0')
    expect(directions(undefined, true)).toEqual(['X+', 'Y-', 'X-', 'Y+'])
  })
  it('UP700: the UP400 Pro identification cannot select UP400 limits or six-zone layout', () => {
    const rows = heatItems(
      [heater('extruder', 400), heater('heater_bed', 90), heater(roomKey, 70)],
      { 'gcode_macro VAR_MODEL': { name: 'UP400 Pro', model: 30010 } },
      false,
      false
    )
    expect(rows.map(item => item.max)).toEqual([400, 90, 70])
    expect(heatCommand(rows[1], 90)).toBe('M140 S90')
    expect(heatCommand(rows[1], 91)).toBeUndefined()
    expect(timedPreheat(rows[1], rows[2], [80, 60], 30)).toBe(
      'START_PREHEAT BED=80 CHAMBER=60 DURATION=1800'
    )
    expect(timedPreheat(rows[1], rows[2], [91, 60], 10)).toBeUndefined()
    expect(timedPreheat(rows[1], rows[2], [80, 60], 0)).toBeUndefined()
    expect(timedPreheat(rows[1], rows[2], [80, 60], 1441)).toBeUndefined()
  })
  it('UP1000: linked heater_bed zones are not independently commanded', () => {
    const names = [2, 3, 4, 5, 6].map(n => 'heater_bed' + n)
    const readings = [
      heater('heater_bed', 200, 3000, { sync_heaters: names.join(', ') }),
      ...names.map(n => heater('heater_generic ' + n, 200))
    ]
    const rows = heatItems(readings, {}, false, false)
    expect(rows.filter(row => row.linked)).toHaveLength(5)
    expect(heatCommand(rows[0], 120)).toBe('M140 S120')
    expect(rows.slice(1).every(row => heatCommand(row, 60) === undefined)).toBe(true)
    const incomplete = heatItems(readings.slice(0, 5), {}, false, false)
    expect(heatCommand(incomplete[0], 80)).toBeUndefined()
  })
  it('reads a sensor-only chamber; rejects unlinked or stale remote dryers', () => {
    const state = {
      ...machine,
      'temperature_sensor PRINTING_ROOM': { temperature: 33.2 },
      'gcode_macro SET_FMROOM_TEMP': { temperature: 23.7, target: 0, max_temperature: 80 }
    }
    const inactive = heatItems([], state, false, true)
    expect(inactive).toHaveLength(1)
    expect(inactive[0].editable).toBe(false)
    const linked = heatItems(
      [],
      { ...state, 'gcode_macro HTTPCONN_STATUS': { heartbeat: 1 } },
      false,
      true
    )
    expect(linked[1].max).toBe(55)
    expect(heatCommand(linked[1], 50)).toBe('SET_FMROOM_TEMP TEMP=50')
  })
  it('respects nozzles locked by printing, bad sensor values and invalid or absent limits', () => {
    expect(heatItems([heater('extruder', 300)], {}, true, false)[0].editable).toBe(false)
    expect(
      heatItems([{ ...heater('extruder', 300), disconnected: true }], {}, false, false)[0].editable
    ).toBe(false)
    expect(hardwareLimit('extruder', undefined)).toBe(0)
    expect(hardwareLimit('extruder', { max_temp: 300, max_target: 0 })).toBe(0)
    expect(hardwareLimit('extruder', { max_temp: 300, max_target: NaN })).toBe(0)
    expect(hardwareLimit('extruder', { max_temp: 280, max_target: 320 })).toBe(280)
    const [row] = heatItems([heater('heater_generic heater_bed2', 150)], {}, false, false)
    expect(heatCommand(row, 89)).toBe('SET_HEATER_TEMPERATURE HEATER=heater_bed2 TARGET=89')
    for (const value of [NaN, Infinity, 5.5, -1, 151]) {
      expect(heatCommand(row, value)).toBeUndefined()
    }
    expect(heatCommand({ ...row, key: 'heater_generic foo\nG28' }, 90)).toBeUndefined()
  })
})

describe('Tiertime movement, fans and calibration', () => {
  it('rotates Tiertime directions; leaves generic Klipper in the traditional orientation', () => {
    expect(directions(180, true)).toEqual(['X-', 'Y+', 'X+', 'Y-'])
    expect(directions(270, true)).toEqual(['Y-', 'X-', 'Y+', 'X+'])
    expect(directions(0, false)).toEqual(['Y+', 'X+', 'Y-', 'X-'])
  })
  it('requires homing, valid steps and in-range toolhead travel', () => {
    expect(jogDistance('X+', 25, true, head)).toEqual({ axis: 'X', distance: 2.5 })
    expect(jogDistance('Z-', 25, false, head)).toEqual({ axis: 'Z', distance: -25 })
    expect(jogDistance('Z-', 100, false, head)).toBeUndefined()
    expect(jogDistance('Y+', 5, false, { ...head, homed_axes: 'y' })).toBeUndefined()
    expect(jogDistance('Z+', 5, false, { ...head, homed_axes: 'xy' })).toBeUndefined()
    expect(jogDistance('Z+', 5, false, { ...head, axis_maximum: [] })).toBeUndefined()
    expect(jogDistance('Y+', 7, false, head)).toBeUndefined()
  })
  it('uses 25% steps for fans; rejects malformed names and speeds', () => {
    expect(cycleFan('fan2', 0.5)).toBe('SET_FAN_SPEED FAN=fan2 SPEED=0.75')
    expect(cycleFan('fan0', 1)).toBe('SET_FAN_SPEED FAN=fan0 SPEED=0')
    expect(cycleFan('fan', 0, true)).toBe('M106 S64')
    expect(cycleFan('fan', 64 / 255, true)).toBe('M106 S128')
    expect(cycleFan('fan', 128 / 255, true)).toBe('M106 S191')
    expect(cycleFan('fan', 1, true)).toBe('M107')
    expect(cycleFan('fan X=1', 0)).toBeUndefined()
    expect(cycleFan('fan0', NaN)).toBeUndefined()
  })
  it('validates calibration measurements and limits before building scripts', () => {
    const [nozzle, bed] = heatItems(
      [heater('extruder1', 270), heater('heater_bed', 90)],
      {},
      false,
      false
    )
    expect(pidScript(nozzle, 220)).toBe('UI_EXT_PID N=1 T=220')
    expect(pidScript(bed, 100)).toBeUndefined()
    const values = { speed: 5, length: 25, count: 2, temperature: 230 }
    expect(capacityScript(values, 170, 250)).toContain('TEMP=230')
    expect(capacityScript({ ...values, speed: 21 }, 170, 250)).toBeUndefined()
    const measures = [
      ['80.2', '80'],
      ['', '80'],
      ['', '80'],
      ['112', '111'],
      ['', ''],
      ['', '']
    ]
    expect(skewCommand(measures)).toContain('XX=80.2,80 XY=112,111')
    measures[0][0] = '82'
    expect(skewCommand(measures)).toBeUndefined()
  })
})

describe('Filament and feed safety', () => {
  const buffer = {
    name: 'buffer0',
    extruder: 'extruder',
    mode: 'work',
    feed_mode: 'auto',
    active_feeder: 'feeder0',
    feeders: {
      feeder0: { state: 'active', buffer: true, inlet: true },
      feeder1: { state: 'ready', inlet: true, buffer: false }
    }
  }
  const rows = bufferRows({ filabuffer: { enabled: true, buffers: { A: buffer } } })
  it('does not infer touchscreen-only spool assignments for an AFS', () => {
    const profiles = profileState(table)
    expect(boundSlot(profiles.bindings, 0, true)).toBe(3)
    expect(boundSlot({}, 1, true)).toBeUndefined()
    expect(boundSlot({}, 1, false)).toBe(1)
    expect(viewedSlot(null, 3, true, false)).toBeUndefined()
    expect(viewedSlot(null, 3, true, true)).toBe(3)
    expect(viewedSlot(2, 3, true, false)).toBe(2)
    expect(viewedSlot(null, 3, false)).toBe(3)
    expect(profileState({ ...table, ready: 0 }).profiles).toEqual({})
    expect(profileState({ ...table, data: { schema_version: 2 } }).ready).toBe(false)
    expect(readNote('bad data')).toEqual({})
    expect(readNote('{"color":"red","weight":-5,"extrude":600}').color).toBeUndefined()
  })
  it('requires a valid live AFS path, no blocked motor, no conflicting selected route', () => {
    expect(routeReady(rows, 0)).toBe(true)
    expect(routeReady(rows, 1)).toBe(false)
    expect(routeReady([{ ...rows[0], manual: true }], 0)).toBe(false)
    expect(routeCommand(rows[0], 'feeder1', 'selectSource')).toBeUndefined()
    expect(routeCommand(rows[0], 'feeder1', 'prepare')).toBe(
      'FILA_BUFFER_INIT_FILAMENT BUFFER=buffer0 FEEDER=feeder1'
    )
    for (const field of ['locked', 'manual', 'jam', 'busy', 'error']) {
      expect(routeCommand({ ...rows[0], [field]: true }, 'feeder1', 'prepare')).toBeUndefined()
    }
    const off = bufferRows({ 'filabuffer buffer0': buffer, 'output_pin POWER_AFS': { value: 0 } })
    expect(routeCommand(off[0], 'feeder1', 'prepare')).toBeUndefined()
    expect(routeReady(off, 0)).toBe(false)
    expect(bufferRows({ filabuffer: { enabled: false }, 'filabuffer buffer0': buffer })).toEqual([])
  })
  it('accepts only configured lengths and valid material temperatures', () => {
    expect(feedMacro(1, 245, 10, false, 170, 280)).toBe(
      'UI_EXTRUDE N=1 TEMP=245 SPEED=5 LEN=10 CLEAN=0'
    )
    expect(feedMacro(0, 225, 25, true, 170, 280)).toBe(
      'UI_WITHDRAW N=0 TEMP=225 SPEED=5 LEN=25 COOL=0'
    )
    expect(feedMacro(1, 155, 10, false, 170, 280)).toBeUndefined()
    expect(feedMacro(0, 222, 30, false, 170, 280)).toBeUndefined()
    expect(profileCommand(0, 'standby', 0, 0, 250)).toBe(
      'SET_MATERIAL_TEMPERATURE FILAMENT=0 STANDBY=0'
    )
    expect(profileCommand(1, 'extrude', 0, 170, 250)).toBeUndefined()
    expect(profileCommand(-1, 'melt', 200, 1, 250)).toBeUndefined()
  })
})
