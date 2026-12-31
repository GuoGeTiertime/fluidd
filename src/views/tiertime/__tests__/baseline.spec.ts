import { baselineWarning, checkBaseline } from '../baseline'
import translations from '../calibrationLocales.json'

const temp = 60
const start = Date.UTC(2026, 10, 2, 12)
const now = start + 450000
const time = new Date(now - 30000).toISOString()
const matrix = [
  [1, -2],
  [0.1, 0.3]
]
const base = { bed_temp: temp, timestamp: time, probed_matrix: matrix }
const mesh = { base_mesh_temp: 60, base_mesh: base }
const entry = { bed_temp: 60, timestamp: time, mesh_data: { probed_matrix: matrix } }
const file = { base_meshes: [entry] }
describe('bed mesh baseline reports', () => {
  it('requires the correct reference, matrix and saved report', () => {
    const check = (live: unknown, disk: unknown) =>
      checkBaseline(live, disk, temp, start, null, {}, now)
    expect(check(mesh, file)).toBe('saved')
    expect(check({ ...mesh, base_mesh_temp: 30 }, file)).toBe('failed')
    expect(check(null, file)).toBe('unavailable')
    expect(check(mesh, null)).toBe('unavailable')
    for (const item of [
      { bed_temp: 999 },
      { timestamp: 'bad' },
      { timestamp: new Date(start).toISOString() },
      { mesh_data: {} },
      ...[
        [],
        [[1, 2], []],
        [
          [1, 2],
          [0.1, 0.3]
        ],
        [
          [1, NaN],
          [0.1, 0.3]
        ]
      ].map(probed_matrix => ({ mesh_data: { probed_matrix } }))
    ]) {
      expect(check(mesh, { base_meshes: [{ ...entry, ...item }] })).toBe('failed')
    }
  })
  it('rejects reports from an earlier run, the future and unchanged timestamps', () => {
    expect(checkBaseline(mesh, file, temp, start, time, {}, now)).toBe('stale')
    expect(checkBaseline(mesh, file, temp, now - 10000, null, {}, now)).toBe('stale')
    expect(checkBaseline(mesh, file, temp, start, null, {}, now + 160000)).toBe('stale')
    expect(checkBaseline(mesh, file, temp, start, null, {}, now - 40000)).toBe('stale')
  })
  it('uses printer-local timestamps and server headers across time zones', () => {
    const local = '2026-11-02T20:07:00.634523'
    const disk = {
      metadata: { last_updated: local },
      base_meshes: [{ ...entry, timestamp: local }]
    }
    const live = { ...mesh, base_mesh: { ...base, timestamp: local } }
    const headers = {
      date: new Date(now).toUTCString(),
      modified: new Date(now - 30000).toUTCString()
    }
    expect(checkBaseline(live, disk, temp, start, null, headers, now)).toBe('saved')
    expect(
      checkBaseline(
        live,
        disk,
        temp,
        start,
        null,
        { ...headers, modified: new Date(start).toUTCString() },
        now
      )
    ).toBe('stale')
    expect(
      checkBaseline(
        live,
        disk,
        temp,
        start,
        null,
        { ...headers, modified: new Date(now + 30000).toUTCString() },
        now
      )
    ).toBe('stale')
  })
  it('includes the cover warning only at high temperatures', () => {
    for (const t of Object.values(translations)) {
      expect(baselineWarning(t, 30, 'Bed')).not.toContain(t.cover)
      expect(baselineWarning(t, 60, 'Bed')).toContain(t.cover)
      expect(baselineWarning(t, 90, 'Bed')).toContain(t.cover)
    }
  })
})
