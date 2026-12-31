import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cameras,
  createCapture,
  frameFrom,
  readFrame,
  spaceFor,
  type CaptureIO,
  type Photo
} from '../settingsCamera'

const source = { name: 'Front', url: 'http://printer/webcam/?action=snapshot' }
const photo: Photo = {
  blob: new Blob([Uint8Array.from([255, 216, 0, 0, 0, 0, 255, 217])], { type: 'image/jpeg' }),
  format: 'jpg'
}
function fixture() {
  return {
    valid: vi.fn(() => true),
    free: vi.fn(async () => 2 ** 32),
    save: vi.fn<CaptureIO['save']>(async () => {}),
    frame: vi.fn<CaptureIO['frame']>(async () => photo)
  } satisfies CaptureIO
}
describe('Camera selection and preview', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('uses a same-origin Crowsnest fallback only for an available service', () => {
    expect(cameras([], 'http://printer/', 'active')[0].url).toBe(source.url)
    expect(cameras([], 'http://printer/', 'inactive')).toEqual([])
    expect(cameras([], 'not an origin', 'active')).toEqual([])
  })
  it('does not visit other origins, controller endpoints or credential-bearing addresses', () => {
    const urls = [
      'http://other/camera',
      '/server/files/logs/klippy.log',
      'http://u:p@printer/example',
      '/img?access_token=dummy',
      'javascript:void(0)',
      '/machine/reboot',
      source.url,
      source.url
    ]
    const entries = urls.map(snapshot_url => ({
      snapshot_url,
      enabled: true,
      name: source.name
    })) as Moonraker.Webcam.Entry[]
    expect(cameras(entries, 'http://printer')).toEqual([source])
    expect(cameras([{ ...entries[6], enabled: false }], 'http://printer', 'active')).toEqual([])
  })
  it('accepts JPEG and PNG signatures and rejects arbitrary data', async () => {
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 73, 69, 78, 68, 174, 66, 96, 130])
    expect((await frameFrom(new Blob([png]))).format).toBe('png')
    expect((await frameFrom(photo.blob)).format).toBe('jpg')
    await expect(frameFrom(new Blob(['<html>']))).rejects.toThrow()
    await expect(frameFrom(new Blob(['unexpected response']))).rejects.toThrow()
  })
  it('rejects redirects, private sessions, non-images and oversized snapshots', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(photo.blob))
      .mockResolvedValueOnce(new Response('not a photo'))
      .mockResolvedValueOnce(
        new Response(photo.blob, {
          headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(17 * 1024 * 1024) }
        })
      )
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    expect((await readFrame(source.url, signal)).format).toBe('jpg')
    expect(fetch).toHaveBeenCalledWith(
      source.url,
      expect.objectContaining({ credentials: 'omit', redirect: 'error', cache: 'no-store' })
    )
    await expect(readFrame(source.url, signal)).rejects.toThrow()
    await expect(readFrame(source.url, signal)).rejects.toThrow()
  })
})

describe('One active recording per screen', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  it('estimates block usage and maintains both storage margins', () => {
    const small = spaceFor(1025, 2)
    expect(small.bytes).toBe(16384)
    expect(small.required).toBe(small.bytes + 200 * 1024 * 1024)
    const large = spaceFor(1024 * 1024, 1024)
    expect(large.required).toBe(large.bytes * 1.5)
  })
  it('does no work until started with valid arguments', () => {
    const job = createCapture()
    const io = fixture()
    for (const [interval, minutes] of [
      [0, 1],
      [1, 0],
      [1.2, 1],
      [3601, 1],
      [1, 10081]
    ]) {
      job.start(io, source, interval, minutes)
    }
    io.valid.mockReturnValue(false)
    job.start(io, source, 1, 1)
    expect(io.frame).not.toHaveBeenCalled()
    expect(job.state.active).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('takes the first frame immediately, skips duplicate starts and keeps one fixed schedule', async () => {
    const job = createCapture()
    const io = fixture()
    job.start(io, source, 30, 1)
    job.start(io, source, 1, 100)
    await vi.advanceTimersByTimeAsync(29999)
    expect(io.save).toHaveBeenCalledTimes(1)
    expect(job.state).toMatchObject({ active: true, planned: 2, saved: 1, missed: 0 })
    expect(job.state.folder).toMatch(/^gcodes\/screenshots\/[\w-]+$/)
    await vi.advanceTimersByTimeAsync(1)
    expect(io.save.mock.calls.map(c => [c[1], c[3]])).toEqual([
      ['frame-000001.jpg', true],
      ['frame-000002.jpg', false]
    ])
    expect(job.state).toMatchObject({
      active: false,
      saved: 2,
      missed: 0,
      message: 'cameraComplete'
    })
    expect(vi.getTimerCount()).toBe(0)
  })
  it('never uploads when there is insufficient free space or the camera fails', async () => {
    for (const err of ['noSpace', 'cameraError']) {
      const job = createCapture()
      const io = fixture()
      if (err === 'noSpace') io.free.mockResolvedValueOnce(512)
      else io.frame.mockRejectedValueOnce(Error('unavailable'))
      job.start(io, source, 30, 1)
      await vi.advanceTimersByTimeAsync(60000)
      expect(job.state).toMatchObject({ active: false, saved: 0, message: err })
      expect(io.save).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    }
  })
  it('skips missed slots instead of overlapping slow uploads or queueing bursts', async () => {
    const job = createCapture()
    const io = fixture()
    io.save.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          setTimeout(resolve, 32000)
        })
    )
    job.start(io, source, 15, 1)
    await vi.advanceTimersByTimeAsync(44999)
    expect(io.frame).toHaveBeenCalledTimes(1)
    expect(job.state).toMatchObject({ active: true, saved: 1, missed: 2 })
    await vi.advanceTimersByTimeAsync(1)
    expect(job.state).toMatchObject({
      active: false,
      saved: 2,
      missed: 2,
      message: 'cameraComplete'
    })
  })
  it('cancels the timer and discards late results when a job is stopped and replaced', async () => {
    const job = createCapture()
    const old = fixture()
    old.frame.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          setTimeout(() => resolve(photo), 8000)
        })
    )
    job.start(old, source, 15, 1)
    job.stop()
    expect(old.frame.mock.calls[0][1].aborted).toBe(true)
    const current = fixture()
    job.start(current, source, 30, 1)
    await vi.advanceTimersByTimeAsync(9000)
    expect(old.save).not.toHaveBeenCalled()
    expect(current.save).toHaveBeenCalledTimes(1)
    current.valid.mockReturnValue(false)
    await vi.advanceTimersByTimeAsync(60000)
    expect(current.save).toHaveBeenCalledTimes(1)
    expect(job.state.message).toBe('cameraOffline')
    expect(vi.getTimerCount()).toBe(0)
  })
  it('ignores late free-space replies after disconnecting', async () => {
    const job = createCapture()
    const io = fixture()
    io.free.mockImplementationOnce(async () => {
      io.valid.mockReturnValue(false)
      return 2 ** 32
    })
    job.start(io, source, 30, 1)
    await vi.advanceTimersByTimeAsync(60000)
    expect(job.state.message).toBe('cameraOffline')
    expect(io.save).not.toHaveBeenCalled()
  })
})
