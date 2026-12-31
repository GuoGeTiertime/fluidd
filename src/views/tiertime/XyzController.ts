import { Component, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import ControlMixin from './ControlMixin'
import { record, numberValue } from './controls'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import {
  type Alignment,
  type Scan,
  scanDefaults,
  within,
  alignmentJob,
  automaticSites,
  saveScript,
  calibrationContext,
  checkedWrite,
  coordinates,
  motionReady,
  offsets,
  point
} from './xyzCalibration'
import {
  cameraList,
  detectCommand,
  readDetection,
  type Algorithm,
  type Detection
} from './xyzCamera'
import { xyzHomed } from './xyzJog'
import locales from './xyzLocales.json'
import { offsetDraft, offsetJob, type WriteMode, type OffsetDraft } from './xyzOffset'
import { type Report, displayedReport, followReport, readReport, reportFields } from './xyzReport'

const tabs = ['camera', 'jog', 'calibrate', 'more', 'reports'] as const
type Tab = (typeof tabs)[number]
const quiet = { suppressError: true }

@Component
export default class XyzController extends ControlMixin {
  readonly tabs = tabs
  tab: Tab = 'camera'
  cameraIndex = 0
  step = 1
  write: OffsetDraft | null = null
  readonly moreKeys = ['detector', 'rings', 'writeXY', 'writeZ'] as const
  editStep = false
  editScan = false
  scan: Scan | null = null
  zoom = 1
  guides = true
  algorithm: Algorithm = 'r16'
  tip: Detection | null = null
  busy = false
  message = ''
  visible = !document.hidden
  private epoch = 0
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get active() {
    return this.visible && this.live && !this.singleTool && this.tools.length > 1
  }
  get cameras() {
    return cameraList(this.$typedState.config.apiUrl, this.$typedState.webcams.webcams)
  }
  get camera() {
    return this.cameras[this.cameraIndex] ?? this.cameras[0]
  }
  get cameraLabel() {
    const cam = this.camera
    if (!cam) return this.words.noCamera
    return cam.name + ' (' + (this.cameras.indexOf(cam) + 1) + '/' + this.cameras.length + ')'
  }
  get homed() {
    return xyzHomed(this.machine.toolhead)
  }
  changeStep(value: number) {
    if (
      this.editStep &&
      this.operable &&
      this.homed &&
      Number.isFinite(value) &&
      value >= 0.01 &&
      value <= 50
    ) {
      this.step = Math.round(value * 100) / 100
    }
    this.editStep = false
  }
  @Watch('operable')
  closeJogInput(allowed: boolean) {
    if (!allowed) {
      this.editStep = false
      this.editScan = false
      this.write = null
      this.check?.abort()
    }
  }
  get operable() {
    return (
      this.active &&
      this.idle &&
      !this.busy &&
      panelSession.status.ready &&
      !this.machine.virtual_sdcard?.is_active
    )
  }
  get canDetect() {
    return (
      this.operable &&
      this.homed &&
      this.tab === 'camera' &&
      !!this.camera &&
      this.supports('XYZCAL_DETECT')
    )
  }
  get summary() {
    const r = this.tip
    const status = this.busy ? this.words.busy : r?.ok ? 'OK' : '—'
    const values = [
      status,
      (r?.confidence ?? 0).toFixed(2),
      r?.ok ? ' r=' + Math.round(r.radius) : '',
      r?.ok ? ' cx=' + Math.round(r.x) + ' cy=' + Math.round(r.y) : '',
      ' 50.0px/mm',
      ' klip'
    ]
    return this.words.confidence.replace(/%([1-6])/g, (_, i: string) => values[Number(i) - 1])
  }
  get viewKey() {
    return [
      this.active,
      this.camera?.path,
      this.printerKey,
      this.$typedState.socket.connectionId
    ].join('|')
  }
  selectTab(tab: Tab) {
    if (this.busy) return
    this.message = ''
    this.tab = tab
  }
  @Watch('viewKey')
  discard() {
    const interrupted = this.running !== null || this.message === this.words.stopped
    this.clearOperation()
    this.editStep = false
    this.editScan = false
    this.write = null
    this.scan = null
    this.epoch++
    this.tip = null
    this.message = interrupted ? this.words.stopped : ''
    this.busy = false
  }
  get tipPosition() {
    return this.tip ? this.machine.gcode_move?.gcode_position?.slice(0, 3).join() : ''
  }
  @Watch('tipPosition')
  clearAfterMovement(now: string, last: string) {
    if (last && last !== now) this.tip = null
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
    if (this.active && !this.$typedState.webcams.webcams.length) {
      SocketActions.serverWebcamsList(quiet).catch(() => {})
    }
  }
  beforeDestroy() {
    this.stopReports?.()
    this.clearOperation()
    document.removeEventListener('visibilitychange', this.visibility)
    this.epoch++
  }
  visibility() {
    this.visible = !document.hidden
  }
  stepCamera(delta: number) {
    if (this.busy || !this.cameras.length) return
    this.cameraIndex =
      (this.cameras.indexOf(this.camera) + delta + this.cameras.length) % this.cameras.length
  }
  async readDetector() {
    const { status } = await SocketActions.printerObjectsQuery({ xyzcal_detect: null }, quiet)
    return record(record(status).xyzcal_detect)
  }
  readonly positions = ['goMain', 'saveMain', 'goSecond', 'saveSecond'] as const
  running: Alignment | null = null
  cancelPending = false
  controllerInfo: Record<string, unknown> = {}
  private check?: AbortController
  private progressTimeout?: ReturnType<typeof setTimeout>
  private limit?: ReturnType<typeof setTimeout>
  private stopReports?: () => void
  reportInfo: Report = readReport(null)
  cleared: Report | null = null
  checkingReport = false
  get report() {
    return displayedReport(this.reportInfo, this.cleared, this.words.cleared)
  }
  get reportKey() {
    return this.tab === 'reports' &&
      this.active &&
      (this.supports('XYZCAL_DCXZ') ||
        this.supports('XYZCAL_CENTER') ||
        this.supports('XYZCAL_AUTO'))
      ? this.viewKey
      : ''
  }
  @Watch('printerKey')
  @Watch('$typedState.socket.connectionId')
  forgetReport() {
    this.cleared = null
    this.controllerInfo = {}
    this.reportInfo = readReport(null)
  }
  @Watch('reportKey')
  watchReports() {
    this.stopReports?.()
    const key = this.reportKey
    this.checkingReport = !!key
    if (!key) return
    this.stopReports = followReport(
      async () => {
        const { status } = await SocketActions.printerObjectsQuery(
          { xyzcal_calib: reportFields },
          quiet
        )
        return record(status).xyzcal_calib
      },
      info => {
        if (key !== this.reportKey) return
        this.checkingReport = false
        if (!info) {
          this.reportInfo = { ...this.reportInfo, busy: false, message: this.words.failed }
          return
        }
        if (
          info.busy ||
          info.body !== this.cleared?.body ||
          info.message !== this.cleared.message
        ) {
          this.cleared = null
        }
        this.reportInfo = info
      }
    )
  }
  clearReport() {
    if (this.tab !== 'reports' || this.checkingReport || this.report.busy) return
    this.cleared = this.reportInfo
  }
  get context() {
    const config = record(record(this.machine.configfile.settings).xyzcal_calib)
    const min = numberValue(config.z_min_mm) ?? 60
    return calibrationContext(this.machine, min, this.camera?.path ?? '', this.algorithm)
  }
  get mainLabel() {
    return coordinates(this.context.main)
  }
  get secondLabel() {
    return coordinates(this.context.second)
  }
  get xyLabel() {
    const [x, y] = offsets(this.context.v)
    return this.words.offsetXY.replace('%1', x).replace('%2', y)
  }
  get zLabel() {
    return offsets(this.context.v)[2]
  }
  get t1Label() {
    return this.words.offsets.replace('%1', this.xyLabel).replace('%2', this.zLabel)
  }
  get algorithmKey() {
    return 'tt.xyz.algorithm.' + this.$typedGetters['config/getTokenKeys'].userToken
  }
  @Watch('algorithmKey', { immediate: true })
  loadAlgorithm() {
    this.algorithm = 'r16'
    try {
      if (localStorage.getItem(this.algorithmKey) === 'nozzle_find') this.algorithm = 'nozzle_find'
    } catch {
      // Keep a per-view default in a restricted browser.
    }
  }
  get moreLabels() {
    return {
      detector: this.algorithm === 'r16' ? this.words.algoR16 : this.words.algoFind,
      rings: this.guides ? this.words.enabled : this.words.disabled,
      writeXY: this.xyLabel,
      writeZ: this.zLabel
    }
  }
  get canWrite() {
    return this.operable && this.supports('SET_DUAL_TOOL_OFFSET') && this.supports('SAVE_VARIABLE')
  }
  changeOption(key: WriteMode | 'detector' | 'rings') {
    if (!this.operable || this.tab !== 'more') return
    this.message = ''
    if (key === 'detector') {
      this.algorithm = this.algorithm === 'r16' ? 'nozzle_find' : 'r16'
      this.tip = null
      try {
        localStorage.setItem(this.algorithmKey, this.algorithm)
      } catch {
        // The active selection still applies for this session.
      }
    } else if (key === 'rings') {
      this.guides = !this.guides
    } else if (this.canWrite) {
      this.write = offsetDraft(key, this.context.v, this.controllerInfo.dcx_solved_offset)
    }
  }
  saveOffsets(input: OffsetDraft) {
    if (!this.write || !this.canWrite || this.write.mode !== input.mode) return
    this.write = null
    return this.runAlignment(input.mode, input)
  }
  get canMeasure() {
    return (
      this.operable &&
      this.homed &&
      this.supports('XYZCAL_DETECT') &&
      this.supports('XYZCAL_SET_NOZZLE_RADIUS')
    )
  }
  get canCancel() {
    return this.active && !this.cancelPending && this.supports('XYZCAL_CANCEL')
  }
  get canSetupScan() {
    const { main, second, head, minZ } = this.context
    return (
      this.operable &&
      this.homed &&
      !!this.camera &&
      this.supports('XYZCAL_DCXZ') &&
      this.supports('XYZCAL_CANCEL') &&
      within(main, head) &&
      within(second, head) &&
      main[2] >= minZ &&
      minZ > 0
    )
  }
  openScan() {
    if (!this.canSetupScan || this.tab !== 'calibrate') return
    const defaults = scanDefaults(this.context.v)
    if (this.scan?.ref !== defaults.ref) this.scan = defaults
    this.editScan = true
  }
  startScan() {
    if (!this.editScan || !this.allows('scan')) return
    this.editScan = false
    return this.runAlignment('scan')
  }
  build(kind: Alignment, ctx = this.context) {
    return alignmentJob(kind, ctx, name => this.supports(name), this.scan ?? undefined)
  }
  allows(kind: Alignment) {
    return this.operable && !!this.build(kind)
  }
  async approve(title: string, hint: string) {
    if (!this.operable || this.check) return false
    const controller = new AbortController()
    this.check = controller
    try {
      const yes = await this.confirmPanel({
        ...this.calibrationPrompt(title, hint, this.words.ok),
        signal: controller.signal
      })
      return yes && !controller.signal.aborted && this.operable
    } finally {
      if (this.check === controller) this.check = undefined
    }
  }
  clearOperation() {
    this.check?.abort()
    clearTimeout(this.limit)
    clearTimeout(this.progressTimeout)
    this.running = null
    this.cancelPending = false
  }
  async cancelAlignment() {
    if (!this.canCancel || !this.running) return
    this.cancelPending = true
    const epoch = this.epoch
    try {
      await SocketActions.printerGcodeScript('XYZCAL_CANCEL', quiet)
    } catch {
      if (this.epoch === epoch) {
        this.cancelPending = false
        this.message = this.words.failed
      }
    }
  }
  progress(epoch: number) {
    clearTimeout(this.progressTimeout)
    this.progressTimeout = setTimeout(async () => {
      if (!this.running || this.epoch !== epoch || !this.active) return
      try {
        const { status } = await SocketActions.printerObjectsQuery(
          { xyzcal_calib: ['busy', 'phase', 'message'] },
          quiet
        )
        if (!this.running || this.epoch !== epoch) return
        const data = record(record(status).xyzcal_calib)
        if (data.busy === true && typeof data.message === 'string' && data.message) {
          this.message = data.message.slice(0, 90)
        }
      } catch {
        // The final status query determines whether the operation succeeded.
      }
      if (this.epoch === epoch && this.running) this.progress(epoch)
    }, 1200)
  }
  async readMotion(long: boolean, manual = false) {
    const fields: Record<string, string[] | null> = {
      toolhead: ['homed_axes', 'axis_minimum', 'axis_maximum', 'position'],
      gcode_move: ['gcode_position'],
      idle_timeout: ['state'],
      print_stats: ['state'],
      virtual_sdcard: ['is_active'],
      save_variables: ['variables']
    }
    if (long) fields.xyzcal_calib = ['busy', 'phase', 'message', 'error']
    const { status } = await SocketActions.printerObjectsQuery(fields, quiet)
    const host = record(record(status).xyzcal_calib)
    if (!motionReady(status, !manual) || (long && host.busy !== false)) throw Error()
    return calibrationContext(status, this.context.minZ, this.context.path, this.algorithm)
  }
  async runAlignment(kind: Alignment | WriteMode, input?: OffsetDraft) {
    const manual = kind === 'writeZ' || kind === 'writeXY'
    const tab = manual ? 'more' : 'calibrate'
    if (
      this.tab !== tab ||
      (manual ? !this.canWrite || input?.mode !== kind : !this.allows(kind))
    ) {
      return
    }
    const build = (ctx: ReturnType<typeof calibrationContext>) => {
      if (kind === 'writeZ' || kind === 'writeXY') {
        return input && offsetJob(input, ctx.v, ctx.head, name => this.supports(name))
      }
      return this.build(kind, ctx)
    }
    const checkHost = manual && this.supports('XYZCAL_DCXZ')
    const view = this.viewKey
    const epoch = ++this.epoch
    const current = () => this.epoch === epoch && this.viewKey === view
    this.busy = true
    this.message = ''
    let submitted = false
    try {
      // Do not ask the operator to confirm a throttled position sample.
      const before = await this.readMotion(
        checkHost || kind === 'center' || kind === 'auto' || kind === 'scan',
        manual
      )
      if (!current()) return
      const job = build(before)
      if (!job || (!manual && !this.homed) || !this.idle) throw Error()
      this.busy = false
      const hint = [
        job.detail,
        job.writes && !job.script.includes('DUAL_TOOL_INIT') ? '' : this.ui.calibrationWarning
      ]
        .filter(Boolean)
        .join('\n')
      if (!(await this.approve(this.words[kind], hint)) || !current() || this.tab !== tab) {
        return
      }
      this.busy = true
      this.tip = null
      const state = await this.readMotion(checkHost || !!job.long, manual)
      if (!current()) return
      if (
        !this.idle ||
        !panelSession.status.ready ||
        (!manual && !this.homed) ||
        build(state)?.script !== job.script
      ) {
        throw Error()
      }
      if (job.long && !manual) {
        this.controllerInfo = {}
        this.reportInfo = readReport(null)
        this.cleared = null
        this.running = kind
        this.limit = setTimeout(
          () => {
            if (!current()) return
            this.discard()
            this.message = this.words.timeout
          },
          kind === 'center' ? 180000 : 1200000
        )
        this.progress(epoch)
      }
      this.message = this.words.pending
      submitted = true
      const reply = await SocketActions.printerGcodeScript(job.script, {
        ...quiet,
        wait: 'tiertimeControl'
      })
      if (!current()) return
      clearTimeout(this.progressTimeout)
      if (reply !== 'ok') throw Error()
      const variables = this.machine.save_variables
      const fields: Record<string, string[] | null> = {
        save_variables: ['variables'],
        gcode_move: ['gcode_position']
      }
      if (job.long) fields.xyzcal_calib = null
      const { status } = await SocketActions.printerObjectsQuery(fields, quiet)
      if (!current()) return
      if (job.long) {
        const info = record(record(status).xyzcal_calib)
        this.controllerInfo = info
        this.reportInfo = readReport(info)
        if (info.busy !== false || info.phase !== 'done' || info.error || this.cancelPending) {
          throw Error()
        }
      }
      if (kind === 'auto') {
        const completed = { ...state, v: record(status.save_variables?.variables) }
        const sites = automaticSites(this.controllerInfo, completed)
        if (!sites) throw Error()
        if (!checkedWrite(sites, completed.v)) {
          const fresh = await this.readMotion(true)
          if (!current()) return
          if (
            this.build(kind, fresh)?.script !== job.script ||
            !automaticSites(this.controllerInfo, fresh) ||
            !this.idle ||
            !panelSession.status.ready
          ) {
            throw Error()
          }
          const saved = await SocketActions.printerGcodeScript(saveScript(sites), {
            ...quiet,
            wait: 'tiertimeControl'
          })
          if (!current()) return
          if (saved !== 'ok') throw Error()
          const read = await SocketActions.printerObjectsQuery(
            { save_variables: ['variables'] },
            quiet
          )
          if (!current()) return
          if (!checkedWrite(sites, read.status.save_variables?.variables)) throw Error()
          status.save_variables = read.status.save_variables
        }
      }
      if (job.destination) {
        const p = point(status.gcode_move?.gcode_position)
        if (!p || job.destination.some((v, i) => Math.abs(p[i] - v) > 0.05)) throw Error()
      }
      if (job.writes && !checkedWrite(job.writes, status.save_variables?.variables)) throw Error()
      if (this.machine.save_variables === variables && status.save_variables) {
        await this.$typedDispatch('socket/notifyStatusUpdate', {
          save_variables: status.save_variables
        })
      }
      if (!current()) return
      if (job.writes && !checkedWrite(job.writes, this.context.v)) throw Error()
      if (kind === 'writeZ') {
        this.controllerInfo = { ...this.controllerInfo, dcx_solved_offset: job.writes?.t1_offset_z }
      }
      this.message = this.words.done
    } catch {
      if (current()) this.message = submitted ? this.words.uncertain : this.words.failed
    } finally {
      if (current()) {
        this.clearOperation()
        this.busy = false
      }
    }
  }
  async measureRadius() {
    const detection = await this.detect(true)
    if (!detection?.ok || !this.canMeasure || this.tab !== 'calibrate') return
    const radius = detection.radius
    if (radius < 10 || radius > 17) {
      this.message = this.words.failed
      return
    }
    const half = Math.max(1.5, radius * 0.15)
    const label = this.words.band
      .replace('%1', radius.toFixed(1))
      .replace('%2', (radius - half).toFixed(1))
      .replace('%3', (radius + half).toFixed(1))
    if (
      !(await this.approve(this.words.confirmRadius, label)) ||
      this.tip !== detection ||
      !this.canMeasure ||
      this.tab !== 'calibrate'
    ) {
      return
    }
    const epoch = ++this.epoch
    this.busy = true
    try {
      const answer = await SocketActions.printerGcodeScript(
        'XYZCAL_SET_NOZZLE_RADIUS R=' + radius.toFixed(2) + ' TOL=0.150',
        { ...quiet, wait: 'tiertimeControl' }
      )
      if (epoch !== this.epoch) return
      if (answer !== 'ok') throw Error()
      const saved = await this.readDetector()
      if (epoch === this.epoch) {
        this.message =
          numberValue(saved.nozzle_radius_px) === Number(radius.toFixed(2))
            ? this.words.done
            : this.words.uncertain
      }
    } catch {
      if (epoch === this.epoch) this.message = this.words.uncertain
    } finally {
      if (epoch === this.epoch) this.busy = false
    }
  }
  async detect(measure = false) {
    if (measure ? !this.canMeasure : !this.canDetect) return
    const base = detectCommand(this.camera.path, this.algorithm)
    const command = base && base + (measure ? ' MIN_RADIUS=10 MAX_RADIUS=17' : '')
    if (!command) return
    const epoch = ++this.epoch
    const position = this.machine.gcode_move?.gcode_position?.slice(0, 3).join()
    const key = this.viewKey
    this.message = ''
    this.tip = null
    this.busy = true
    try {
      const before = await this.readDetector()
      if (epoch !== this.epoch || key !== this.viewKey) return
      const seq = Number(before.detect_seq)
      if (
        before.api_ready !== true ||
        before.busy !== false ||
        !Number.isSafeInteger(seq) ||
        seq < 0 ||
        !this.idle ||
        !this.homed ||
        !this.active ||
        !panelSession.status.ready ||
        this.machine.virtual_sdcard?.is_active
      ) {
        throw Error()
      }
      await SocketActions.printerGcodeScript(command, { ...quiet, wait: 'tiertimeControl' })
      if (epoch !== this.epoch || key !== this.viewKey) return
      const result = readDetection(await this.readDetector(), seq)
      if (epoch !== this.epoch || key !== this.viewKey) return
      if (
        !result ||
        !this.idle ||
        !this.homed ||
        position !== this.machine.gcode_move?.gcode_position?.slice(0, 3).join()
      ) {
        throw Error()
      }
      this.tip = result
      if (!result.ok) this.message = this.words.failed
      return result
    } catch {
      if (epoch === this.epoch) this.message = this.words.failed
    } finally {
      if (epoch === this.epoch) this.busy = false
    }
  }
}
