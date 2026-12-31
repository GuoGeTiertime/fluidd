import { afterEach, describe, expect, it, vi } from 'vitest'
import { readScheme, saveScheme } from '../colorScheme'
import { languageId, languages, settingsLabels, substitute } from '../settingsLabels'
import {
  cleanupPlan,
  diskText,
  formatReport,
  logTail,
  matchesChange,
  namePattern,
  patchProfile,
  printerDimensions,
  readProfile,
  settingInt,
  simpleFile,
  ttPackage,
  usbName,
  valueText
} from '../settingsProfile'

const printer = { name: 'Device', sn: 123456, extra: ['unchanged'] }
const raw = {
  printer,
  language: 'zh_CN',
  wizard: { setupStep: 10000, untouched: true },
  update: { onlineEnabled: false, version: '1' },
  bugReport: true,
  cameraCapture: { durationMinutes: 60, intervalSeconds: 15 },
  other: { password: 'hidden-example' }
}
const config = JSON.stringify(raw)
const profile = readProfile(config)

describe('Settings on a shared printer', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('exposes only the public fields and tolerates a byte order mark', () => {
    expect(readProfile('\uFEFF' + config)).toEqual({
      sn: '123456',
      bugReport: true,
      online: false,
      language: 'zh_CN',
      setupStep: 10000,
      interval: 15,
      duration: 60
    })
    expect(Object.isFrozen(profile)).toBe(true)
    expect(readProfile('{"printer":{"sn":0}}')).toMatchObject({
      sn: '',
      interval: 30,
      duration: 720
    })
  })
  it('does not overwrite unsupported files or lossy integers', () => {
    for (const bad of [
      '',
      'null',
      '{}',
      '[]',
      '{"printer":{}}',
      '{"printer":{"name":""},"bugReport":"false"}',
      '{"printer":{"sn":1},"update":[]}',
      '{"printer":{"sn":9007199254740992}}',
      config.padEnd(262145)
    ]) {
      expect(() => patchProfile(bad, profile, 'online')).toThrow()
    }
  })
  it('preserves other fields from the latest file and confirms only the requested option', () => {
    const updated = { ...raw, other: { password: 'updated-example' } }
    const fresh = JSON.stringify(updated)
    for (const key of ['online', 'bugReport', 'wizard'] as const) {
      const result = patchProfile(fresh, profile, key)!
      expect(matchesChange(readProfile(result), profile, key)).toBe(true)
      expect(matchesChange(profile, profile, key)).toBe(false)
      expect(JSON.parse(result)).toEqual({
        ...updated,
        ...(key === 'online'
          ? { update: { ...raw.update, onlineEnabled: true } }
          : key === 'bugReport'
            ? { bugReport: false }
            : { wizard: { ...raw.wizard, setupStep: 0 }, language: 'en_US' })
      })
    }
  })
  it('rejects changes to the device or profile while a confirmation is open', () => {
    for (const patch of [
      { printer: { sn: 999 } },
      { language: 'de' },
      { wizard: { setupStep: 1 } },
      { update: { onlineEnabled: true } },
      { bugReport: false }
    ]) {
      expect(patchProfile(JSON.stringify({ ...raw, ...patch }), profile, 'online')).toBeUndefined()
    }
  })
  it('restricts printer names and validates capture times', () => {
    expect(namePattern.test('UPHT-300_V2=+1,2')).toBe(true)
    for (const name of ['', 'A'.repeat(65), 'x y', 'a\nb', '..', 'a/b']) {
      expect(namePattern.test(name)).toBe(false)
    }
    for (const n of [0, -5, 1.7, Infinity, NaN, 3601]) expect(settingInt(n, 3600, 30)).toBe(30)
    expect(settingInt('3600', 3600, 30)).toBe(3600)
  })
  it('uses reported dimensions with an optional motion envelope fallback', () => {
    expect(printerDimensions({ xsize: 400, ysize: 300, zsize: 600 }, [1, 2, 3])).toBe(
      '400 × 300 × 600 mm'
    )
    expect(printerDimensions({ xsize: 0 }, [350, 400, 500, 0])).toBe('350 × 400 × 500 mm')
    expect(printerDimensions({}, [0, 0, 0])).toBe('—')
    expect(valueText('undefined name')).toBe('—')
    expect(diskText(null, 'free', 'total')).toBe('—')
    expect(diskText({ free: 2 ** 30, total: 2 ** 32 }, 'free', 'total')).toBe(
      'free 1.00 GB / total 4.00 GB'
    )
  })
  it('resolves settings in all supported locales', () => {
    expect(languageId('zh_Hant')).toBe('zh-HK')
    expect(languageId('zh_CN')).toBe('zh-CN')
    expect(languageId('de-DE')).toBe('de')
    expect(languageId('xx')).toBe('en')
    for (const [code] of languages) {
      const words = settingsLabels(code)
      expect(Object.keys(words).sort()).toEqual(Object.keys(settingsLabels('en')).sort())
      expect(Object.values(words).every(v => v.trim())).toBe(true)
    }
    expect(substitute('%2/%1 · %3', 4, 2, 0)).toBe('2/4 · 0')
  })
  it('keeps appearance scoped to each printer and works without browser storage', () => {
    const entries = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key),
      setItem: (key: string, value: string) => entries.set(key, value)
    })
    saveScheme('first', 'lightContrast')
    expect(readScheme('first')).toBe('lightContrast')
    expect(readScheme('second')).toBe('classic')
    entries.set('first', 'unsupported')
    expect(readScheme('first')).toBe('classic')
    vi.stubGlobal('localStorage', undefined)
    expect(saveScheme('first', 'light')).toBe('light')
    expect(readScheme('first')).toBe('classic')
  })
})

function directory(root: string, names: string[], permissions = 'rw') {
  return {
    root_info: { name: root, permissions },
    files: names.map(filename => ({
      filename,
      permissions: filename.startsWith('locked') ? 'r' : 'rw',
      modified: 1,
      size: 9
    }))
  } as Moonraker.Files.GetDirectoryResponse
}

describe('Settings log and storage boundaries', () => {
  it('limits the log, drops the truncated first line and masks common credentials', () => {
    const tail = logTail(Array.from({ length: 400 }, (_, i) => 'line ' + i).join('\r\n') + '\r\n')
    expect(tail.split('\n')).toHaveLength(200)
    expect(tail.startsWith('line 200\n')).toBe(true)
    expect(
      logTail(
        'partial\npassword=sample\nhttps://admin:example@test/path\napi-key example\n',
        false,
        true
      )
    ).toBe('***\nhttps://***@test/path\n***')
    expect(logTail('partial\nother\nreporter ready\n上报服务就绪\n', true, true)).toBe(
      'reporter ready\n上报服务就绪'
    )
    expect(
      formatReport({ safe: 1, auth: { api_key: 'value' }, nested: ['Authorization: example'] })
    ).not.toMatch(/value|example/)
  })
  it('rejects subpaths, dotfiles, encoded paths and control characters', () => {
    for (const name of [
      '',
      '../example.tt',
      '.hidden.tt',
      'a\\b',
      'x/y',
      'x%2Fy.tt',
      'x\n.tt',
      'test\u0000.tt',
      'x'.repeat(260)
    ]) {
      expect(simpleFile(name)).toBe(false)
      expect(ttPackage(name)).toBe(false)
    }
    expect(ttPackage('package.TT')).toBe(true)
    expect(ttPackage('package.tt.tmp')).toBe(false)
    expect(usbName('usb0')).toBe(true)
    expect(usbName('usb/other')).toBe(false)
    expect(usbName('config')).toBe(false)
  })
  it('only selects confirmed printable files from the selected writable root', () => {
    const files = [
      'sample.gcode',
      'a.gco',
      '.hidden.g',
      'locked.gcode',
      'nested/test.nc',
      'printer.cfg',
      'history.json'
    ]
    const dir = directory('gcodes', files)
    expect(cleanupPlan('gcodes/History', dir).map(f => f.path)).toEqual([
      'gcodes/History/a.gco',
      'gcodes/History/sample.gcode'
    ])
    expect(cleanupPlan('gcodes', directory('config', files))).toEqual([])
    expect(cleanupPlan('gcodes', directory('gcodes', files, 'r'))).toEqual([])
    expect(cleanupPlan('gcodes', directory('gcodes', ['a.gco']))).not.toEqual(
      cleanupPlan('gcodes', dir)
    )
  })
  it('excludes active logs, unrelated files and directories from cleanup', () => {
    const dir = directory('logs', [
      'klippy.log',
      'ScreenQML.log',
      'moonraker.log.2026-12-31.gz',
      'klippy.log.1',
      'other.log.1',
      'web.log',
      '../klippy.log.2'
    ])
    expect(cleanupPlan('logs', dir).map(f => f.path)).toEqual([
      'logs/klippy.log.1',
      'logs/moonraker.log.2026-12-31.gz'
    ])
  })
})
