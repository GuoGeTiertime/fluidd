import { describe, expect, it } from 'vitest'
import type { PrintFile } from '../fileBrowser'
import { archivePath, archiveSource, finishedPrint } from '../printResult'

const job = { file: '模型.gcode', id: 'job1', state: 'complete' }
const file: PrintFile = { path: job.file, size: 90, modified: 41, permissions: 'rw' }
describe('Print outcome', () => {
  it('only prompts on an observed terminal transition for the same connection and file', () => {
    const running = { ...job, state: 'printing' }
    expect(finishedPrint(job, running)).toBe(true)
    expect(finishedPrint({ ...job, state: 'cancelled' }, { ...job, state: 'paused' })).toBe(true)
    for (const previous of [
      null,
      job,
      { ...running, id: 'other' },
      { ...running, state: 'standby' }
    ]) {
      expect(finishedPrint(job, previous)).toBe(false)
    }
    expect(finishedPrint(null, running)).toBe(false)
    expect(finishedPrint({ ...job, state: 'error' }, running)).toBe(true)
    expect(archiveSource({ ...job, state: 'error' })).toBe(false)
  })
  it('only archives a completed root print', () => {
    expect(archiveSource(job)).toBe(true)
    expect(archiveSource({ ...job, state: 'cancelled' })).toBe(false)
    for (const name of ['History/a.g', 'USBsd0/a.g', '../a.g', 'a.cfg', '/a.g', '.a.g']) {
      expect(archiveSource({ ...job, file: name })).toBe(false)
    }
  })
  it('rejects an existing, replaced, read-only or missing file', () => {
    expect(archivePath(file, [file])).toBe('History/' + job.file)
    for (const list of [
      [],
      [file, { ...file, path: 'History/模型.GCODE' }],
      [{ ...file, modified: 42 }],
      [{ ...file, size: 10 }]
    ]) {
      expect(archivePath(file, list)).toBe('')
    }
    expect(archivePath({ ...file, permissions: 'r' }, [file])).toBe('')
  })
})
