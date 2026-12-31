import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import {
  type BufferAction,
  type FeedTarget,
  bufferScript,
  feedIdle,
  remainingFaults,
  startChoice,
  stoppedBuffer,
  targetRow
} from './bufferActions'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import locales from './feedLocales.json'
import { channelLabel, cutContext, needsCut, routeCommand } from './feeds'
import { trialReady } from './lightTrial'
import { lightPrefix } from './optical'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import { readTrial } from './trialStorage'

const quiet = { suppressError: true }

@Component
export default class BufferControl extends ControlMixin {
  @Prop({ type: Object, required: true }) readonly target!: FeedTarget
  @Prop(String) readonly material!: string
  @Prop(String) readonly cut!: string
  operating = false
  notice = ''
  private operation?: AbortController
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get system() {
    return !this.target.feeder
  }
  get row() {
    return targetRow(this.machine, this.target)
  }
  get channels() {
    return panelSession.active ? panelSession.status.channels : this.machine
  }
  get frontName() {
    return 'filament_light_sensor fila_' + this.target.name
  }
  get front() {
    return record(this.channels[this.frontName])
  }
  get showCut() {
    return this.front.filabuffer === this.target.name && this.front.filabuffer_role === 'runout'
  }
  get frontLoaded() {
    return (
      this.showCut &&
      this.front.filament_detected === true &&
      (!panelSession.active ||
        panelSession.status.lightScope?.includes('fila_' + this.target.name) === true)
    )
  }
  channelTitle(i: number) {
    return this.words.channel + channelLabel(this.target.tool, i)
  }
  get summary() {
    const row = this.row
    if (!row) return ''
    const w = this.words
    const mode =
      row.filamentMode === 'transparent_manual'
        ? w.transparentManual
        : row.filamentMode === 'transparent_buffer'
          ? w.transparent
          : row.manual
            ? w.manual
            : w.standard
    const locked = row.channels.findIndex(c => c.name === row.lockedFeeder)
    const i = row.channels.findIndex(c => c.active)
    const source = row.manual ? w.manualLabel : i < 0 ? '—' : this.channelTitle(i)
    const name = (row.manual || i >= 0) && this.material ? w.material + this.material : w.noRecord
    const flags = row.indicators
    const flag = (value: boolean | undefined, on: string, off = w.normal) =>
      value === undefined ? w.unknown : value ? on : off
    const state =
      row.mode === 'work'
        ? w.work
        : row.mode === 'error'
          ? w.fault
          : row.mode === 'disabled'
            ? w.disabled
            : '—'
    return [
      mode + (locked >= 0 ? ' · ' + this.channelTitle(locked) : '') + ' · ' + state,
      w.nozzle.replace('%1', String(row.tool + 1)) + ' ' + w.source + source + ' · ' + name,
      [
        w.jamSensor + ' ' + flag(flags.jam, w.jammed),
        w.lowSensor + ' ' + flag(flags.low, w.low),
        w.fullSensor + ' ' + flag(flags.full, w.full, w.notFull)
      ].join(' · ')
    ].join('\n')
  }
  get systemReason() {
    const row = this.row
    if (!row) return this.words.waiting
    const w = this.words
    const cut = this.cut && this.cut === cutContext(row)
    return [
      !row.powered ? w.noPower : '',
      row.error,
      ...row.channels.map(c => c.errorText),
      cut ? w.cutDone : row.channels.some(c => needsCut(row, c)) ? w.cutFirst : '',
      this.notice
    ]
      .filter(Boolean)
      .join('\n')
  }
  get toggle(): BufferAction {
    return this.row && startChoice(this.row) ? 'start' : 'stop'
  }
  get available() {
    return (
      this.system &&
      !this.operating &&
      this.feedAllowed &&
      panelSession.status.ready &&
      this.tools.includes(this.target.tool) &&
      (!this.singleTool || this.target.tool === 0)
    )
  }
  sourceScript(name: string) {
    return this.available &&
      this.row &&
      !document.hidden &&
      this.supports('FILA_BUFFER_SELECT_FEEDER')
      ? routeCommand(this.row, name, 'selectSource')
      : undefined
  }
  selectSource(name: string, index: number) {
    return this.runChecked(
      () => this.sourceScript(name),
      this.calibrationPrompt(this.words.sourceTitle, this.channelTitle(index), this.words.confirm)
    )
  }
  build(action: BufferAction, row = this.row, front = this.frontLoaded) {
    if (!row || document.hidden || !this.available) return
    return bufferScript(row, action, name => this.supports(name), front)
  }
  @Watch('available')
  abortInactive() {
    if (!this.available && !this.operating) this.operation?.abort()
  }
  @Watch('printerKey')
  abortBuffer() {
    this.operation?.abort()
  }
  beforeDestroy() {
    this.abortBuffer()
  }
  async readBuffer(action: BufferAction) {
    const fields: Record<string, string[] | null> = {
      idle_timeout: ['state'],
      print_stats: ['state'],
      virtual_sdcard: ['is_active']
    }
    const name = this.machine.filabuffer ? 'filabuffer' : 'filabuffer ' + this.target.name
    fields[name] = null
    const power = 'output_pin POWER_AFS'
    if (this.machine[power]) fields[power] = ['value']
    if (action === 'cut') {
      fields[this.frontName] = ['filament_detected', 'filabuffer', 'filabuffer_role']
    }
    const trial =
      action === 'start' &&
      this.row?.feedMode === 'auto' &&
      !this.row.nativeModes &&
      this.supports('SET_FILAMENT_LIGHT_SENSOR')
        ? await readTrial(this.target.name)
        : null
    if (trial) for (const point of trial.points) fields[lightPrefix + point.name] = null
    const { status } = await SocketActions.printerObjectsQuery(fields, quiet)
    const sample = record(status)
    const row = targetRow(sample, this.target)
    if (
      !row ||
      !row.powered ||
      !feedIdle(sample) ||
      (trial && row.mode === 'disabled' && !trialReady(trial, row, sample)) ||
      (fields[power] && Number(record(sample[power]).value) !== 1)
    ) {
      throw Error()
    }
    const front = record(sample[this.frontName])
    return {
      row,
      front:
        front.filament_detected === true &&
        front.filabuffer === row.name &&
        front.filabuffer_role === 'runout'
    }
  }
  async control(action: BufferAction) {
    const script = this.build(action)
    const before = this.row
    if (!script || !before || this.operation) return
    const w = this.words
    const title = action === 'cut' ? w.cutTitle : action === 'stop' ? w.stopTitle : w.startTitle
    const hint = action === 'cut' ? w.cutHint : action === 'stop' ? w.stopHint : w.startHint
    const label = w.bufferName.replace('%1', String(before.tool + 1))
    const gate = new AbortController()
    this.operation = gate
    const key = this.printerKey
    const current = () =>
      !gate.signal.aborted && !document.hidden && key === this.printerKey && this.safe
    const send = async (cmd: string) => {
      if (!current() || !this.feedAllowed) throw Error()
      const result = await SocketActions.printerGcodeScript(cmd, {
        ...quiet,
        wait: 'tiertimeControl'
      })
      if (!current() || result !== 'ok') throw Error()
      return (await this.readBuffer(action)).row
    }
    this.notice = ''
    try {
      const yes = await this.confirmPanel({
        ...this.calibrationPrompt(title, label + ' · ' + hint, w[action]),
        signal: gate.signal
      })
      if (!yes || !current()) return
      const check = await this.readBuffer(action)
      if (!current()) return
      if (
        check.row.mode !== before.mode ||
        this.build(action, check.row, check.front) !== script ||
        this.build(action) !== script
      ) {
        this.notice = w.failed
        return
      }
      this.$emit('cut', '')
      this.operating = true
      let actual = await send(script)
      if (!current()) return
      if (action === 'stop') {
        const reset = remainingFaults(before, actual)
        if (
          reset &&
          this.supports('FILA_BUFFER_RESET_FEEDER') &&
          this.row &&
          remainingFaults(before, this.row) === reset
        ) {
          actual = await send(reset)
        }
        if (remainingFaults(before, actual) !== '') throw Error()
        this.notice = w.stopped
      } else if (action === 'cut') {
        if (!stoppedBuffer(actual)) throw Error()
        this.$emit('cut', cutContext(actual))
        this.notice = w.sourceNotice
      } else {
        if (actual.mode !== 'work' || actual.error) throw Error()
        this.notice = w.submitted
      }
    } catch {
      if (current()) this.notice = w.uncertain
    } finally {
      if (this.operation === gate) this.operation = undefined
      this.operating = false
    }
  }
}
