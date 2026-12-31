import { Component, Inject } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import calibrationLocales from './calibrationLocales.json'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import { languageId } from './settingsLabels'
import { calibrationState } from './setupCalibration'

type Operation = 'extruder' | 'bed' | 'chamber' | 'resonance' | 'test'

interface Notice {
  title: string
  message: string
  cancel?: string
}
interface BaselineOperation {
  prepare: () => Promise<string | undefined>
  report: (signal: AbortSignal, started: number) => Promise<Notice>
}

export interface CalibrationProgress {
  view: {
    title: string
    message: string
    failed: boolean
    back: string
    close: () => void
  } | null
}

@Component
export default class CalibrationControl extends ControlMixin {
  @Inject('calibrationProgress') readonly progress!: CalibrationProgress
  private dismissView?: () => void
  notifying = false

  get calibrationWords() {
    return calibrationLocales[languageId(this.$i18n.locale)]
  }

  // Watch only the live command. Closing the view never cancels or replays G-code.
  async followCalibration(
    script: string,
    key: string,
    kind: Operation | BaselineOperation,
    seconds: number
  ) {
    if (document.hidden || this.progress.view || calibrationState(this.machine) !== 'idle') return
    const w = this.calibrationWords
    const device = this.printerKey
    const baseline = typeof kind === 'string' ? null : kind
    const controller = new AbortController()
    const view = {
      title: baseline
        ? w.baseline
        : kind === 'resonance'
          ? w.shaper
          : kind === 'test'
            ? w.capacity
            : w.pid,
      message: typeof kind === 'string' ? w[kind] + '\n' + w.waiting : w.waitBase,
      failed: false,
      back: baseline ? '' : w.close,
      close: () => {
        if (view !== this.progress.view) return
        stop()
        this.progress.view = null
        this.dismissView = undefined
      }
    }
    this.progress.view = view
    this.dismissView = view.close
    let acknowledged = false
    let busy = false
    let checking = false
    let started = 0
    let timeout: ReturnType<typeof setTimeout>
    const currentView = () => view === this.progress.view && !view.failed
    const finish = (notice: Notice) => {
      if (!currentView()) return
      view.close()
      if (this.safe && device === this.printerKey && !document.hidden) {
        const noticeControl = new AbortController()
        this.dismissView = () => noticeControl.abort()
        this.notifying = true
        this.confirmPanel({
          signal: noticeControl.signal,
          title: notice.title,
          message: notice.message,
          buttons: [
            ...(notice.cancel ? [{ text: notice.cancel, value: false }] : []),
            { text: w.ok, value: true }
          ]
        }).finally(() => {
          this.notifying = false
          this.dismissView = undefined
        })
      }
    }
    const fail = (reason?: string) => {
      if (view !== this.progress.view || view.failed) return
      stop()
      view.failed = true
      view.title = reason ? w.error : w.unknown
      view.message = reason || ''
      view.back = w.ok
    }
    const arm = (ms: number) => {
      clearTimeout(timeout)
      timeout = setTimeout(() => fail(), ms)
    }
    const read = () => ({
      device: this.printerKey,
      safe: this.safe,
      phase: calibrationState(this.machine),
      flag: record(this.machine.print_stats).operate_flag
    })
    const update = () => {
      if (view !== this.progress.view || view.failed) return
      const { device: current, safe, phase, flag } = read()
      if (device !== current || !safe || phase === 'printing') {
        view.close()
        return
      }
      if (!started || checking) {
        if (phase !== 'idle') view.close()
        return
      }
      if (phase === 'busy') {
        if (acknowledged && !busy) arm(seconds * 1000)
        busy = true
        if (!baseline && typeof flag === 'string' && flag.trim()) view.message = flag.slice(0, 220)
      }
      if (!acknowledged || !busy || phase !== 'idle') return
      if (!baseline || document.hidden) {
        view.close()
        return
      }
      checking = true
      arm(12000)
      baseline.report(controller.signal, started).then(finish, () => fail(w.report))
    }
    const unwatch = this.$watch(read, update)
    const hide = () => {
      if (document.hidden && (!started || checking)) view.close()
    }
    if (baseline) document.addEventListener('visibilitychange', hide)
    const stop = () => {
      unwatch()
      clearTimeout(timeout)
      controller.abort()
      document.removeEventListener('visibilitychange', hide)
    }
    try {
      if (baseline) {
        arm(8000)
        const reason = await baseline.prepare()
        if (!currentView()) return
        if (reason) {
          finish({ title: w.error, message: reason })
          return
        }
        if (
          document.hidden ||
          !this.idle ||
          this.printerKey !== device ||
          calibrationState(this.machine) !== 'idle'
        ) {
          view.close()
          return
        }
      }
      started = Date.now()
      arm((seconds + 3) * 1000)
      const reply = await SocketActions.printerGcodeScript(script, {
        wait: key,
        suppressError: true
      })
      if (!currentView()) return
      if (reply !== 'ok') {
        fail()
        return
      }
      acknowledged = true
      if (!busy) arm(12000)
      update()
    } catch (error) {
      const message = record(error).message
      fail(typeof message === 'string' ? message.slice(0, 220) : w.unknown)
    }
  }

  beforeDestroy() {
    this.dismissView?.()
  }
}
