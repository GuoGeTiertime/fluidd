import { Component, Inject } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import calibrationLocales from './calibrationLocales.json'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import { languageId } from './settingsLabels'
import { calibrationState } from './setupCalibration'

type Operation = 'extruder' | 'bed' | 'chamber' | 'resonance' | 'test'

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

  get calibrationWords() {
    return calibrationLocales[languageId(this.$i18n.locale)]
  }

  // Watch only the live command. Closing the view never cancels or replays G-code.
  async followCalibration(script: string, key: string, kind: Operation, seconds: number) {
    if (document.hidden || this.progress.view || calibrationState(this.machine) !== 'idle') return
    const w = this.calibrationWords
    const device = this.printerKey
    const view = {
      title: kind === 'resonance' ? w.shaper : kind === 'test' ? w.capacity : w.pid,
      message: w[kind] + '\n' + w.waiting,
      failed: false,
      back: w.close,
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
    const fail = (reason?: string) => {
      if (view !== this.progress.view || view.failed) return
      stop()
      view.failed = true
      view.title = reason ? w.error : w.unknown
      view.message = reason || ''
      view.back = w.ok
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
      if (phase === 'busy') {
        busy = true
        if (typeof flag === 'string' && flag.trim()) view.message = flag.slice(0, 220)
      }
      if (acknowledged && busy && phase === 'idle') view.close()
    }
    const unwatch = this.$watch(read, update)
    const timeout = setTimeout(() => fail(), (seconds + 3) * 1000)
    const stop = () => {
      unwatch()
      clearTimeout(timeout)
    }
    try {
      const reply = await SocketActions.printerGcodeScript(script, {
        wait: key,
        suppressError: true
      })
      if (reply !== 'ok') {
        fail()
        return
      }
      acknowledged = true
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
