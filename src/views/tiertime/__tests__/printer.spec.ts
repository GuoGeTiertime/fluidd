import { getFeeds, groupHeaters, firstThermalIssue, thermalIssue, nozzleNumber } from '../printer'

function heater(key: string) {
  return {
    key,
    prettyName: key,
    temperature: 23.5,
    target: 0,
    power: 0,
    disconnected: false,
    minTemp: 0,
    maxTemp: 300
  }
}

describe('Tiertime temperature display', () => {
  it('groups a single nozzle, six bed zones and both chambers without changing source order', () => {
    const heaters = [
      'heater_generic heater_bed6',
      'extruder',
      'heater_generic PRINTING_ROOM',
      'heater_generic heater_bed4',
      'heater_generic heater_bed2',
      'heater_generic FILAMENT_ROOM',
      'heater_bed',
      'heater_generic heater_bed5',
      'heater_generic heater_bed3'
    ].map(heater)
    const { nozzles, beds, chambers } = groupHeaters(heaters)
    expect(nozzles.map(item => item.number)).toEqual([1])
    expect(beds.map(item => item.number)).toEqual([1, 2, 3, 4, 5, 6])
    expect(chambers.map(item => item.room)).toEqual(['dryer', 'chamber'])
    expect(heaters[0].key).toBe('heater_generic heater_bed6')
  })

  it('keeps sparse zone numbers and unknown heaters, without inventing devices', () => {
    const { nozzles, beds, chambers } = groupHeaters(
      [
        'extruder1',
        'heater_generic heater_bed10',
        'extruder',
        'heater_generic heater_bed2',
        'heater_generic PRINTING_ROOM-3',
        'heater_generic AUX'
      ].map(heater)
    )
    expect(nozzles.map(item => item.number)).toEqual([1, 2])
    expect(beds.map(item => item.number)).toEqual([2, 10])
    expect(chambers[0].prettyName).toBe('heater_generic AUX')
    expect(chambers[1]).toMatchObject({ room: 'chamber', number: 3 })
    expect(groupHeaters([])).toEqual({ nozzles: [], beds: [], chambers: [] })
    expect(nozzleNumber('extruder_stepper spare')).toBeUndefined()
  })

  it('flags lost and out-of-range readings while retaining real zero temperatures', () => {
    const nozzle = heater('extruder')
    expect(thermalIssue({ ...nozzle, temperature: 0 })).toBeUndefined()
    expect(thermalIssue({ ...nozzle, disconnected: true })).toBe('unavailable')
    for (const temperature of [NaN, Infinity, -1, 500]) {
      expect(thermalIssue({ ...nozzle, temperature })).toBeDefined()
    }
  })
  it('distinguishes the configured target ceiling from the actual sensor limits', () => {
    const nozzle = {
      ...heater('extruder'),
      config: { max_target: 500 },
      temperature: 500,
      maxTemp: 1100
    }
    expect(thermalIssue(nozzle)).toBe('checkHigh')
    expect(thermalIssue({ ...nozzle, target: 500 })).toBeUndefined()
    expect(thermalIssue({ ...nozzle, power: 0.3 })).toBeUndefined()
    expect(thermalIssue({ ...nozzle, config: undefined })).toBeUndefined()
    expect(thermalIssue({ ...nozzle, temperature: 1101 })).toBe('outOfRange')
    expect(thermalIssue({ ...nozzle, target: -1 })).toBe('unavailable')
  })

  const single = {
    toolhead: { extruder: 'extruder' },
    save_variables: { variables: { single_tool: 1, current_print_tool: 0 } }
  }
  const t0 = { ...heater('extruder'), temperature: 119.98, target: 120, power: 0.1036 }
  const t1 = {
    ...heater('extruder1'),
    temperature: 500,
    minTemp: -100,
    maxTemp: 1100,
    config: { max_target: 500 }
  }
  const bed = { ...heater('heater_bed'), temperature: 60, target: 60 }
  const names = ['extruder', 'extruder1', 'heater_bed']

  it('ignores only idle T1 on a paused single-tool machine, even if its reading is absent', () => {
    expect(firstThermalIssue([t0, t1, bed], names, single)).toBeUndefined()
    expect(firstThermalIssue([t0, bed], names, single)).toBeUndefined()
    expect(thermalIssue({ ...t1, disconnected: true }, single)).toBeUndefined()
    expect(
      thermalIssue(t1, { ...single, save_variables: { variables: { single_tool: '1' } } })
    ).toBeUndefined()
    expect(firstThermalIssue([t1, bed], names, single)?.key).toBe('extruder')
    expect(firstThermalIssue([t0, t1], names, single)?.key).toBe('heater_bed')
    for (const key of ['extruder', 'extruder2', 'heater_bed', 'heater_generic PRINTING_ROOM']) {
      expect(thermalIssue({ ...t1, key }, single)).toBe('checkHigh')
    }
  })

  it('keeps protection in dual, unknown or conflicting modes and while T1 is energized', () => {
    for (const machine of [
      {},
      { save_variables: single.save_variables },
      { ...single, toolhead: { extruder: 'extruder1' } },
      { ...single, save_variables: { variables: { single_tool: 0 } } },
      { ...single, save_variables: { variables: { single_tool: true } } },
      { ...single, save_variables: { variables: { single_tool: 1, current_print_tool: 1 } } }
    ]) {
      expect(firstThermalIssue([t0, t1, bed], names, machine)).toEqual({
        key: 'extruder1',
        reason: 'checkHigh'
      })
      expect(firstThermalIssue([t0, bed], names, machine)).toEqual({
        key: 'extruder1',
        reason: 'unavailable'
      })
    }
    for (const change of [{ target: 120 }, { power: 0.1 }, { power: NaN }, { target: -1 }]) {
      expect(thermalIssue({ ...t1, ...change, disconnected: true }, single)).toBe('unavailable')
    }
  })

  it('does not treat an advertised heater without readings as ready', () => {
    const heaters = [heater('extruder')]
    expect(firstThermalIssue(heaters, ['extruder'])).toBeUndefined()
    expect(firstThermalIssue(heaters, ['extruder', 'heater_bed'])).toEqual({
      key: 'heater_bed',
      reason: 'unavailable'
    })
  })
})

describe('Tiertime filament status', () => {
  const buffer = { name: 'A', extruder: 'extruder1', active_feeder: 0, error: 'jam', runout: true }

  it('uses the manager once when individual buffers are also published', () => {
    const feeds = getFeeds({ filabuffer: { buffers: { A: buffer } }, 'filabuffer A': buffer })
    expect(feeds).toEqual([
      { key: 'A', name: 'A', nozzle: 2, channel: 0, error: 'jam', runout: true }
    ])
  })

  it('handles named channels and incomplete or disabled devices', () => {
    expect(getFeeds({ 'filabuffer A': { ...buffer, active_feeder: 'left' } })[0].channel).toBe(
      'left'
    )
    expect(getFeeds({ filabuffer: { enabled: false }, 'filabuffer A': buffer })).toEqual([])
    expect(getFeeds({ filabuffer: { buffers: { A: null, B: {} } } })).toEqual([])
    expect(getFeeds({})).toEqual([])
  })
})
