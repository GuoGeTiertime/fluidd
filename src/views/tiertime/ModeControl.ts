import { Component, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { feedIdle, targetRow } from './bufferActions'
import BufferControl from './BufferControl'
import { materialState, record } from './controls'
import locales from './feedModeLocales.json'
import { feedIdentity } from './feedModes'
import { lightPrefix } from './optical'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'

const quiet = { suppressError: true }

@Component
export default class ModeControl extends BufferControl {
  protected disposed = false
  protected gate?: AbortController
  protected readonly optics: string[] = []
  get labels() {
    return locales[languageId(this.$i18n.locale)]
  }
  get context() {
    return (
      this.words.nozzle.replace('%1', String(this.target.tool + 1)) +
      ' · ' +
      this.words.bufferName.replace('%1', String(this.target.tool + 1))
    )
  }
  get busy() {
    return this.operating || this.pending
  }
  get source() {
    return this.row ? feedIdentity(this.row) : ''
  }
  get canUse() {
    return (
      !!this.row &&
      this.row.powered &&
      this.available &&
      this.idle &&
      !document.hidden &&
      (!panelSession.active || panelSession.status.lightScope === this.optics)
    )
  }
  @Watch('live')
  @Watch('printing')
  @Watch('paused')
  @Watch('printerKey')
  close() {
    this.disposed = true
    this.gate?.abort()
    this.abortBuffer()
    this.$emit('close')
  }
  beforeDestroy() {
    this.disposed = true
    this.gate?.abort()
    this.$emit('optics', null)
  }
  async askMode(title: string, message: string, button: string) {
    if (this.gate || !this.canUse) return false
    const gate = new AbortController()
    this.gate = gate
    const source = this.source
    try {
      const yes = await this.confirmPanel({
        ...this.calibrationPrompt(title, this.context + '\n' + message, button),
        signal: gate.signal
      })
      return yes && !gate.signal.aborted && !this.disposed && source === this.source && this.canUse
    } finally {
      this.gate = undefined
    }
  }
  valid() {
    return (
      !this.disposed &&
      !document.hidden &&
      this.safe &&
      !this.printing &&
      !this.paused &&
      panelSession.status.ready
    )
  }
  async refresh(lights: string[] = []) {
    const power = 'output_pin POWER_AFS'
    const fields: Record<string, string[] | null> = {
      toolhead: ['homed_axes'],
      print_stats: ['state'],
      virtual_sdcard: ['is_active'],
      idle_timeout: ['state'],
      [this.machine.filabuffer ? 'filabuffer' : this.target.buffer]: null
    }
    for (const name of lights) fields[lightPrefix + name] = null
    if (this.machine[power]) fields[power] = ['value']
    if (this.machine[materialState]) fields[materialState] = null
    if (this.machine.save_variables) fields.save_variables = ['variables']
    const status = record((await SocketActions.printerObjectsQuery(fields, quiet)).status)
    const row = targetRow(status, this.target)
    if (
      !this.valid() ||
      !row ||
      !row.powered ||
      !feedIdle(status) ||
      record(status.print_stats).state === 'paused' ||
      (fields[power] && record(status[power]).value !== 1)
    ) {
      throw Error()
    }
    return { row, status }
  }
  async sendMode(script: string) {
    if (!this.valid() || !this.idle) throw Error()
    const result = await SocketActions.printerGcodeScript(script, {
      ...quiet,
      wait: 'tiertimeControl'
    })
    if (!this.valid() || result !== 'ok') throw Error()
  }
  mounted() {
    if (panelSession.active) this.$emit('optics', { lights: this.optics, overview: true })
  }
  get outletLabel() {
    const outlet = this.row?.outlet
    return (
      this.words.outlet +
      ' · ' +
      (outlet == null ? this.words.unknown : outlet ? this.words.present : this.words.absent)
    )
  }
}
