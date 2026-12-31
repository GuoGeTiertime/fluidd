import { factoryTemplate, fitsModel, modelFile, verifyModel } from '../factoryModel'

describe('ScreenQML calibration model selection', () => {
  const ht = factoryTemplate({ name: 'UP1000-HT', model: 30010 })!
  const heads = { axis_minimum: [-10, -10, 0], axis_maximum: [300, 300, 300] }
  const config = { nozzle_diameter: 0.4, filament_diameter: 1.75 }
  const file = { path: ht.file, size: ht.size, modified: 10, permissions: 'rw' as const }
  it('identifies only known printer and model pairs', () => {
    expect(ht.file).toBe('NHTest-UPHT-1000.gcode')
    expect(factoryTemplate({ name: 'NCTI-FDM300', model: 5002 })?.file).toBe(
      'NHTest-UPHT-300.gcode'
    )
    for (const name of ['UP300', 'UP310', 'UP400', 'UP600', 'UPHT-300', 'UPHT-1000']) {
      expect(factoryTemplate({ name })?.file).toBe('NHTest-' + name + '.gcode')
    }
    for (const name of ['UP700', 'NCTI-FDM300', 'UP400 Pro', 'UP1000-V1', '../UP400', null]) {
      expect(factoryTemplate({ name, model: 30010 })).toBeUndefined()
    }
  })
  it('keeps height templates separate from size and skew', () => {
    for (const name of ['UP300', 'UP310', 'UP400', 'UP600', 'UPHT-300', 'UPHT-1000']) {
      const template = factoryTemplate({ name }, false)!
      expect(template.file).toBe('skew_calibration_' + name + '.gcode')
      expect(template.max[2]).toBeCloseTo(80.23)
      expect(modelFile(template, [file])).toBeUndefined()
    }
    expect(factoryTemplate({ name: 'NCTI-FDM300', model: 5002 }, false)?.file).toBe(
      'skew_calibration_UPHT-300.gcode'
    )
    expect(factoryTemplate({ name: 'UP700' }, false)).toBeUndefined()
  })
  it('checks coordinates after the offsets in the model and the configured nozzle', () => {
    expect(fitsModel(ht, heads, config)).toBe(true)
    expect(fitsModel(ht, { ...heads, axis_maximum: [246, 300, 300] }, config)).toBe(false)
    expect(fitsModel(ht, { ...heads, axis_minimum: [-10, -10, 0.3] }, config)).toBe(false)
    expect(fitsModel(ht, heads, { ...config, nozzle_diameter: 0.6 })).toBe(false)
    expect(fitsModel(ht, heads, { ...config, filament_diameter: 2.85 })).toBe(false)
    expect(fitsModel(ht, {}, {})).toBe(false)
  })
  it('rejects changed and USB files and accepts a matching archived job', () => {
    const archived = { ...file, path: 'History/' + ht.file }
    expect(modelFile(ht, [file])).toEqual(file)
    expect(modelFile(ht, [archived])).toEqual(archived)
    expect(modelFile(ht, [{ ...file, size: 12 }, archived])).toBeUndefined()
    expect(modelFile(ht, [{ ...file, path: 'USBsd/' + ht.file }])).toBeUndefined()
    expect(modelFile(ht, [{ ...file, permissions: '' }])).toBeUndefined()
  })
  it('checks integrity even when the file length is unchanged', async () => {
    const abc = { ...ht, size: 3, sri: 'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=' }
    const signal = new AbortController().signal
    expect(await verifyModel('data:text/plain,abc', abc, signal)).toBe(true)
    await expect(verifyModel('data:text/plain,xyz', abc, signal)).rejects.toThrow()
  })
})
