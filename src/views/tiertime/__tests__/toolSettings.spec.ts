import { panelLabels } from '../panelLabels'
import { statusText, probeReport, feederReadings, feederName, toolNumber } from '../toolSensors'
import {
  missingBaselines,
  settingValue,
  singleToolBlocked,
  tolerances,
  writeSetting
} from '../toolSettings'

const ui = panelLabels('zh_CN')
describe('Maintenance tool readouts', () => {
  it.each([true, 1, 'CLOSED', 'PRESSED', 'triggered'])('shows a triggered switch for %s', value => {
    expect(statusText(value, ui)).toBe('已触发')
  })
  it.each([false, 0, 'open', 'RELEASED'])('shows an open switch for %s', value => {
    expect(statusText(value, ui)).toBe('未触发')
  })
  it('does not treat stale or missing data as a released switch or zero load', () => {
    expect(statusText(undefined, ui)).toBe('—')
    expect(statusText('unknown', ui)).toBe('—')
    expect(toolNumber(null, ' g')).toBe('—')
    expect(toolNumber(Infinity, ' °C')).toBe('—')
    expect(toolNumber(0, ' g')).toBe('0.0 g')
    expect(feederReadings(null, ui).every(row => row[1] === '—')).toBe(true)
  })
  it('keeps all four channels and reports communication errors only above five', () => {
    expect(
      probeReport(
        { weight: -0.26, weight1: 4.7, weight2: 0, weight4: -1, comm_err1: 5, comm_err2: 6 },
        ui
      )
    ).toBe('探针接触载荷: -0.3 g (5 / 0 / — / -1) · err2: 6')
    expect(feederName('feeder feeder1', ui)).toBe('送丝机 2')
    expect(feederName('feeder aux', ui)).toBe('送丝机 aux')
    expect(
      feederReadings({ enable: false, inited: true, fila_state: 0, switch_state: 1 }, ui).map(
        row => row[1]
      )
    ).toEqual(['已禁用', '已启用', '未触发', '已触发'])
  })
})
describe('Maintenance detection settings', () => {
  it('applies firmware defaults only with a valid snapshot', () => {
    expect(settingValue(undefined, 'doorcheck')).toBeUndefined()
    expect(settingValue({}, 'nozzle_clean_first')).toBe(1)
    expect(settingValue({}, 'use_baseline_bedmesh')).toBe(0)
    expect(settingValue({ boardcheck: -1 }, 'boardcheck')).toBeUndefined()
    expect(settingValue({ single_tool: '1' }, 'single_tool')).toBe(1)
    expect(settingValue({ filacheck: null }, 'filacheck')).toBeUndefined()
    expect(settingValue({ diffcheck_value: -1 }, 'diffcheck_value')).toBeUndefined()
  })
  it('uses only the dedicated macros for cleaning and single-tool mode', () => {
    expect(writeSetting({ name: 'nozzle_clean_first', editable: true, value: 1 })?.command).toBe(
      'SET_NOZZLE_CLEAN_FIRST ENABLE=0'
    )
    expect(writeSetting({ name: 'single_tool', editable: true, value: 0 })?.command).toBe(
      'SET_SINGLE_TOOL ENABLE=1'
    )
    expect(writeSetting({ name: 'doorcheck', editable: true, value: 0 })?.command).toBe(
      'SAVE_VARIABLE VARIABLE=doorcheck VALUE=1'
    )
    expect(writeSetting({ name: 'boardcheck', editable: true, value: -1 })).toBeUndefined()
    expect(
      writeSetting({ name: 'use_baseline_bedmesh', editable: false, value: 0 })
    ).toBeUndefined()
    expect(writeSetting({ name: 'filacheck', editable: true, value: undefined })).toBeUndefined()
  })
  it('never enables single-tool while starting, printing, paused or waiting for state', () => {
    expect(singleToolBlocked(undefined, false, 0)).toBe(true)
    expect(singleToolBlocked('standby', false, 1)).toBe(true)
    expect(singleToolBlocked('standby', true, 0)).toBe(true)
    expect(singleToolBlocked('paused', false, 0)).toBe(true)
    expect(singleToolBlocked('printing', false, 0)).toBe(true)
    expect(singleToolBlocked('standby', false, 0)).toBe(false)
  })
  it('supports precisely the four tolerances and a separate off action', () => {
    const option = { name: 'diffcheck_value', value: 0, editable: true } as const
    expect(tolerances).toEqual([0.2, 0.3, 0.4, 0.5])
    for (const choice of tolerances) {
      expect(writeSetting(option, choice)?.command).toBe(
        'SAVE_VARIABLE VARIABLE=diffcheck_value VALUE=' + choice
      )
    }
    for (const choice of [undefined, 0, 0.1, 0.6, NaN, 1]) {
      expect(writeSetting(option, choice)).toBeUndefined()
    }
    expect(writeSetting({ ...option, value: 0.3 }, 0.4)).toBeUndefined()
    expect(writeSetting({ ...option, value: 0.4 })?.next).toBe(0)
  })
  it('identifies missing and malformed baseline matrices', () => {
    const entry = (temp: number) => ({ bed_temp: temp, mesh_data: { probed_matrix: [[0, 0.1]] } })
    expect(missingBaselines(null)).toBeUndefined()
    expect(missingBaselines({ base_meshes: [entry(30), entry(60), entry(90)] })).toEqual([])
    expect(
      missingBaselines({
        base_meshes: [entry(60), { bed_temp: 30, mesh_data: { probed_matrix: [[]] } }]
      })
    ).toEqual([30, 90])
  })
})
