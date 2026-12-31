import { Component, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import StateMixin from '@/mixins/state'
import { printable } from './fileOperations'
import { idleAfterStart, observedStart, startError, type StartPhase } from './printStart'
import { readOnly as manualResponse } from './settingsAccess'

type Request = { file: string; phase: StartPhase; baseline: string }

@Component
export default class PrintStartMixin extends StateMixin {
  startRequest: Request | null = null
  private checkTimer?: ReturnType<typeof setTimeout>
  get preparing() {
    return this.startRequest?.phase === 'sentStart' || this.startRequest?.phase === 'acceptedStart'
  }
  get startPending() {
    return (
      this.preparing ||
      this.startRequest?.phase === 'checkingStart' ||
      this.startRequest?.phase === 'unknownStart'
    )
  }
  get startSession() {
    const { connectionId, stalled } = this.$typedState.socket
    return this.socketReady && this.klippyReady && !stalled && connectionId != null
      ? this.$typedGetters['config/getTokenKeys'].userToken
      : ''
  }
  get startupFeedback() {
    if (!this.startRequest) return
    const stats = this.$typedState.printer.printer.print_stats
    const current = observedStart(this.startRequest.file, this.startRequest.baseline, stats)
    if (!current && (stats?.state === 'printing' || stats?.state === 'paused')) return 'other'
    return current
  }

  @Watch('startupFeedback')
  finishStart() {
    const request = this.startRequest
    if (!request || !this.startupFeedback) return
    this.completeStart(request, this.startupFeedback === 'failedStart' ? 'failedStart' : null)
  }
  @Watch('startSession', { immediate: true })
  restoreStart(session: string) {
    this.releaseStart()
    if (!session) return
    try {
      const file = sessionStorage.getItem('tt.start.' + session)
      if (file && printable(file)) {
        this.startRequest = {
          file,
          phase: 'unknownStart',
          baseline: startError(this.$typedState.printer.printer.print_stats)
        }
        this.finishStart()
      }
    } catch {
      // Private browsing can disable per-tab persistence.
    }
  }
  beforeDestroy() {
    this.releaseStart()
  }
  releaseStart() {
    clearTimeout(this.checkTimer)
    this.startRequest = null
  }
  completeStart(request: Request, phase: 'failedStart' | 'notStarted' | null) {
    if (this.startRequest !== request) return
    clearTimeout(this.checkTimer)
    if (!phase) this.startRequest = null
    else request.phase = phase
    try {
      sessionStorage.removeItem('tt.start.' + this.startSession)
    } catch {
      // The live request also works without sessionStorage.
    }
  }

  async submitPrint(file: string) {
    if (!this.startSession || this.startPending || !printable(file) || document.hidden) return
    const request: Request = {
      file,
      phase: 'sentStart',
      baseline: startError(this.$typedState.printer.printer.print_stats)
    }
    this.startRequest = request
    try {
      sessionStorage.setItem('tt.start.' + this.startSession, file)
    } catch {
      // Do not block an explicit print when only sessionStorage is unavailable.
    }
    this.checkTimer = setTimeout(() => this.checkPrintStart(), 15000)
    try {
      const result = await SocketActions.printerPrintStart(file, manualResponse)
      if (request !== this.startRequest || request.phase !== 'sentStart') return
      if (result === 'ok') request.phase = 'acceptedStart'
      else this.checkPrintStart()
    } catch {
      // A transport failure does not prove that the controller rejected the print.
      if (request === this.startRequest && request.phase === 'sentStart') this.checkPrintStart()
    }
  }

  async checkPrintStart() {
    const request = this.startRequest
    if (!request || !this.startPending || request.phase === 'checkingStart') return
    clearTimeout(this.checkTimer)
    if (!this.startSession || document.hidden) {
      request.phase = 'unknownStart'
      return
    }
    request.phase = 'checkingStart'
    const fields: Record<string, string[] | null> = {
      print_stats: ['state', 'filename', 'message'],
      idle_timeout: ['state']
    }
    const printer = this.$typedState.printer.printer
    if (printer.virtual_sdcard) fields.virtual_sdcard = ['is_active']
    if (
      printer['gcode_macro START_PRINT'] ||
      printer.configfile?.settings?.['gcode_macro start_print']
    ) {
      fields['gcode_macro START_PRINT'] = ['in_start']
    }
    try {
      const { status } = await SocketActions.printerObjectsQuery(fields, manualResponse)
      if (this.startRequest !== request || request.phase !== 'checkingStart') return
      const observed = observedStart(request.file, request.baseline, status.print_stats)
      if (observed === 'active') {
        // One-shot recovery of the missed server update. Never repeat the print command.
        await this.$typedDispatch('socket/notifyStatusUpdate', status)
        if (this.startRequest === request) this.finishStart()
        if (this.startRequest === request) request.phase = 'unknownStart'
      } else if (observed === 'failedStart') this.completeStart(request, 'failedStart')
      else if (idleAfterStart(status)) this.completeStart(request, 'notStarted')
      else request.phase = 'unknownStart'
    } catch {
      if (request === this.startRequest && request.phase === 'checkingStart') {
        request.phase = 'unknownStart'
      }
    }
  }
}
