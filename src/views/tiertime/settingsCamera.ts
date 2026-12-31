import { v4 as uuid } from 'uuid'
import Vue from 'vue'

export interface Camera {
  name: string
  url: string
}
export interface Photo {
  blob: Blob
  format: 'jpg' | 'png'
}
export interface CaptureIO {
  valid: () => boolean
  free: (first: boolean) => Promise<number>
  save: (
    folder: string,
    name: string,
    image: Blob,
    first: boolean,
    signal: AbortSignal
  ) => Promise<void>
  frame: (url: string, signal: AbortSignal) => Promise<Photo>
}

// Do not forward printer credentials to arbitrary URLs from webcam metadata.
export function cameras(entries: Moonraker.Webcam.Entry[], base: string, service?: string) {
  const result: Camera[] = []
  let origin: URL
  try {
    origin = new URL(base)
  } catch {
    return result
  }
  for (const camera of entries) {
    if (!camera.enabled || !camera.snapshot_url) continue
    try {
      const url = new URL(camera.snapshot_url, origin)
      if (
        !/^https?:$/.test(url.protocol) ||
        url.origin !== origin.origin ||
        url.username ||
        url.password ||
        /^\/(?:api|printer|server|machine|access|websocket)(?:\/|$)/i.test(url.pathname) ||
        /auth|token|api[-_]?key|password|secret/i.test(url.search)
      ) {
        continue
      }
      if (!result.some(c => c.url === url.href)) {
        result.push({ name: camera.name || 'Camera ' + (result.length + 1), url: url.href })
      }
    } catch {
      /* Ignore malformed optional entries. */
    }
  }
  if (!entries.length && service === 'active' && /^https?:$/.test(origin.protocol)) {
    result.push({ name: 'Crowsnest', url: new URL('/webcam/?action=snapshot', origin).href })
  }
  return result
}

const MiB = 1024 * 1024
export function spaceFor(largest: number, remaining: number) {
  const bytes = (Math.ceil(largest / 4096) + 1) * 4096 * remaining
  return { bytes, required: Math.max(Math.ceil(bytes * 1.5), bytes + 200 * MiB) }
}

export async function frameFrom(blob: Blob): Promise<Photo> {
  if (blob.size < 8 || blob.size > 16 * MiB) throw Error('Unexpected frame size')
  const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer())
  const tail = new Uint8Array(await blob.slice(-8).arrayBuffer())
  if (head[0] === 0xff && head[1] === 0xd8 && tail[6] === 0xff && tail[7] === 0xd9) {
    return { blob, format: 'jpg' }
  }
  if (head.join() === '137,80,78,71,13,10,26,10' && tail.join() === '73,69,78,68,174,66,96,130') {
    return { blob, format: 'png' }
  }
  throw Error('Unexpected camera response')
}

export async function readFrame(url: string, signal: AbortSignal): Promise<Photo> {
  const cancel = new AbortController()
  const abort = () => cancel.abort()
  if (signal.aborted) abort()
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(abort, 8000)
  try {
    const response = await fetch(url, {
      signal: cancel.signal,
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit'
    })
    if (
      !response.ok ||
      !/^image\/(?:jpe?g|png)\b/i.test(response.headers.get('Content-Type') || '') ||
      Number(response.headers.get('Content-Length')) > 16 * MiB
    ) {
      await response.body?.cancel()
      throw Error('Not a snapshot')
    }
    const reader = response.body?.getReader()
    if (!reader) return await frameFrom(await response.blob())
    const parts: Blob[] = []
    let used = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      used += value.byteLength
      if (used > 16 * MiB) {
        await reader.cancel()
        throw Error('Frame too large')
      }
      parts.push(new Blob([new Uint8Array(value)]))
    }
    return await frameFrom(
      new Blob(parts, { type: response.headers.get('Content-Type') || 'image/jpeg' })
    )
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

type CaptureMessage =
  | 'cameraComplete'
  | 'cameraEnded'
  | 'cameraRunning'
  | 'cameraOffline'
  | 'cameraError'
  | 'noSpace'
  | ''
// The recorder only runs after a user starts a job. It is owned by SettingsPage,
// independent of the preview, and has at most one in-flight request and one timer.
export function createCapture() {
  const state = Vue.observable({
    active: false,
    name: '',
    folder: '',
    planned: 0,
    saved: 0,
    missed: 0,
    bytes: 0,
    required: 0,
    free: 0,
    message: '' as CaptureMessage
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  let session: AbortController | undefined

  function stop(message: CaptureMessage = 'cameraEnded') {
    if (!state.active) return
    session?.abort()
    session = undefined
    clearTimeout(timer)
    state.active = false
    state.message = message
  }

  function start(io: CaptureIO, camera: Camera, interval: number, minutes: number) {
    if (
      state.active ||
      !io.valid() ||
      !camera.url ||
      !Number.isInteger(interval) ||
      interval < 1 ||
      interval > 3600 ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 10080
    ) {
      return
    }
    const period = interval * 1000
    const duration = minutes * 60000
    const planned = Math.ceil(duration / period)
    const request = new AbortController()
    session = request
    const folder =
      'screenshots/' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + uuid().slice(0, 8)
    Object.assign(state, {
      active: true,
      name: camera.name,
      planned,
      saved: 0,
      missed: 0,
      bytes: 0,
      required: 0,
      free: 0,
      folder: '',
      message: 'cameraRunning'
    })
    let startTime = 0
    let largest = 0
    let slot = 0
    const current = () => {
      if (request !== session || request.signal.aborted) return false
      if (!io.valid()) {
        stop('cameraOffline')
        return false
      }
      return true
    }
    const advance = () => {
      if (!current()) return
      const elapsed = performance.now() - startTime
      slot = Math.min(planned, Math.max(slot + 1, Math.floor(elapsed / period) + 1))
      state.missed = slot - state.saved
      if (slot >= planned) {
        stop('cameraComplete')
        return
      }
      timer = setTimeout(tick, Math.max(0, slot * period - elapsed))
    }
    const tick = async () => {
      if (!current()) return
      const first = slot === 0
      if (!first && performance.now() - startTime >= duration) {
        state.missed = planned - state.saved
        stop('cameraComplete')
        return
      }
      let frame: Photo
      try {
        frame = await io.frame(camera.url, request.signal)
      } catch {
        if (current()) {
          if (first) stop('cameraError')
          else advance()
        }
        return
      }
      if (!current()) return
      if (!first && performance.now() - startTime >= duration) {
        advance()
        return
      }
      try {
        largest = Math.max(largest, frame.blob.size)
        const free = await io.free(first)
        if (!current()) return
        const size = spaceFor(largest, planned - slot)
        Object.assign(state, { ...size, free })
        if (!Number.isFinite(free) || free < size.required) {
          stop('noSpace')
          return
        }
        if (first) startTime = performance.now()
        else if (performance.now() - startTime >= duration) {
          advance()
          return
        }
        const filename = 'frame-' + String(slot + 1).padStart(6, '0') + '.' + frame.format
        await io.save(folder, filename, frame.blob, first, request.signal)
        if (!current()) return
        state.folder = 'gcodes/' + folder
        state.saved++
        advance()
      } catch {
        if (current()) stop('cameraError')
      }
    }
    tick()
  }
  return Object.freeze({ state, start, stop })
}
export type Capture = ReturnType<typeof createCapture>
