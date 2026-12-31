import { describe, expect, it } from 'vitest'
import { cameraList, detectCommand, readDetection } from '../xyzCamera'

describe('XYZ snapshot selection', () => {
  it('keeps device order, removes duplicates and uses the device proxy', () => {
    const cameras = cameraList('http://192.168.1.2:7125', [
      { name: 'Nozzle', snapshot_url: '/webcam2/?action=snapshot' },
      { name: 'duplicate', stream_url: 'http://127.0.0.1/webcam2/?action=stream' },
      { name: 'disabled', snapshot_url: '/webcam4/', enabled: false },
      { name: 'other', snapshot_url: 'http://example.invalid/webcam5/' },
      { name: 'unsupported', snapshot_url: '/other' }
    ])
    expect(cameras.map(cam => cam.name)).toEqual(['Nozzle', 'webcam', 'webcam3'])
    expect(cameras[0].url).toBe('http://192.168.1.2/webcam2/?action=snapshot')
    expect(detectCommand(cameras[0].path, 'r16')).toContain(
      'URL="http://127.0.0.1/webcam2/?action=snapshot"'
    )
    for (const path of [
      '/',
      '/webcam/?action=snapshot&other=true',
      '/webcam/?action=snapshot\nG28',
      'http://example.invalid/'
    ]) {
      expect(detectCommand(path, 'r16')).toBeUndefined()
    }
  })
  it('requires a fresh detection on the same image with bounded coordinates', () => {
    const result = {
      busy: false,
      detect_seq: 12,
      ok: true,
      cx_px: 321,
      cy_px: 240,
      frame_w: 640,
      frame_h: 480,
      radius_px: 16,
      confidence: 0.91
    }
    expect(readDetection(result, 11)?.x).toBe(321)
    for (const patch of [
      { busy: true },
      { detect_seq: 11 },
      { detect_seq: 13 },
      { radius_px: -2 },
      { frame_h: 0 },
      { cx_px: 640 },
      { confidence: 2 }
    ]) {
      expect(readDetection({ ...result, ...patch }, 11)).toBeUndefined()
    }
    expect(readDetection({ ...result, ok: false, cx_px: -1 }, 11)?.ok).toBe(false)
  })
})
