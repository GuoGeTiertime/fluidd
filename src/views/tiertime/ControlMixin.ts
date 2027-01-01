import { Component, Inject, Mixins } from 'vue-property-decorator'
import StateMixin from '@/mixins/state'
import ToolheadMixin from '@/mixins/toolhead'
import type { ConfirmOptions } from '@/plugins/confirm'
import {
  boundSlot,
  dryerKey,
  hasBufferSystem,
  heatCommand,
  heatItems,
  materialState,
  numberValue,
  profileState,
  record,
  roomKey,
  toolKey
} from './controls'
import type { HeatItem } from './controls'
import { modelNamespace, readNote } from './feeds'
import { panelLabels } from './panelLabels'
import { panelSession } from './panelSession'
import { firstThermalIssue, nozzleNumber } from './printer'

const wait = 'tiertimeControl'

@Component
export default class ControlMixin extends Mixins(StateMixin, ToolheadMixin) {
  @Inject('confirmPanel') readonly confirmPanel!: (options: ConfirmOptions) => Promise<boolean>
  private confirmation?: AbortController

  get ui() {
    return panelLabels(this.$i18n.locale)
  }

  get machine() {
    return this.$typedState.printer.printer
  }

  get heaters() {
    return this.$typedGetters['printer/getHeaters']
  }

  get pending() {
    return this.hasWait([
      wait,
      this.$waits.onHomeAll,
      this.$waits.onExtrude,
      this.$waits.onPrintResume,
      this.$waits.onPrintPause,
      this.$waits.onPrintCancel
    ])
  }

  get live() {
    return this.socketReady && this.klippyReady && !this.$typedState.socket.stalled
  }

  get safe() {
    return (
      this.live &&
      !(panelSession.active
        ? panelSession.status.issue
        : firstThermalIssue(
            this.heaters,
            this.machine.heaters?.available_heaters ?? [],
            this.machine
          ))
    )
  }

  get printing() {
    return this.printerPrinting || this.machine.print_stats?.state === 'printing'
  }

  get paused() {
    return this.printerPaused && this.machine.print_stats?.state === 'paused'
  }

  get idle() {
    return (
      this.safe &&
      !this.pending &&
      !this.printerBusy &&
      !this.printing &&
      this.machine.print_stats?.state !== 'paused' &&
      this.printerState !== 'loading'
    )
  }

  get feedAllowed() {
    return this.idle || (this.safe && !this.pending && this.paused && !this.printing)
  }

  get materials() {
    return profileState(this.machine[materialState])
  }

  get buffered() {
    return hasBufferSystem(this.machine)
  }

  get singleTool() {
    return (
      this.supports('SET_SINGLE_TOOL') &&
      Number(this.machine.save_variables?.variables?.single_tool) === 1
    )
  }

  // These rows are for heater controls and limits only. Commands always use the live rows.
  get heatOptions() {
    if (!panelSession.active) return this.heatRows
    return heatItems(
      panelSession.status.options,
      this.machine,
      this.printing,
      this.supports('SET_FMROOM_TEMP'),
      true
    )
  }

  displayTemperature(item: HeatItem) {
    if (item.key === roomKey) {
      const room = numberValue(this.machine['temperature_sensor PRINTING_ROOM']?.temperature)
      if (room !== undefined) return room
    }
    return this.machine[item.key]?.temperature ?? item.temperature
  }

  get heatRows() {
    return heatItems(this.heaters, this.machine, this.printing, this.supports('SET_FMROOM_TEMP'))
  }

  get tools() {
    // Tool identity is independent of the current temperatures.
    return (this.machine.heaters?.available_heaters ?? [])
      .flatMap(key => {
        const n = nozzleNumber(key)
        return n && this.machine[key] ? [n - 1] : []
      })
      .sort((a, b) => a - b)
  }

  get activeTool() {
    return (nozzleNumber(this.machine.toolhead?.extruder ?? '') ?? 1) - 1
  }

  get printerKey() {
    const model = this.machine['gcode_macro VAR_MODEL']
    return JSON.stringify([this.$typedState.config.apiUrl, model?.model, model?.name, this.tools])
  }

  feedStatus(state: string) {
    const names: Record<string, string> = {
      work: this.ui.working,
      error: this.ui.fault,
      disabled: this.ui.disabled,
      empty: this.ui.empty,
      insert: this.ui.inserted,
      ready: this.ui.loaded,
      buffered: this.ui.buffered,
      active: this.ui.active,
      runout: this.ui.empty,
      init: this.ui.initializing,
      retract: this.ui.retracting
    }
    return Object.hasOwn(names, state) ? names[state] : state || '—'
  }

  iconMask(source: string) {
    return { maskImage: 'url("' + source + '")' }
  }

  supports(command: string) {
    return (
      this.machine['gcode_macro ' + command] != null ||
      panelSession.knows('gcode_macro ' + command) ||
      Object.hasOwn(this.$typedGetters['printer/getAvailableCommands'], command)
    )
  }

  get legacyNoteNamespace() {
    // Use the existing endpoint-specific hash, never persist a raw server URL.
    return (
      'tt.spool.' +
      this.$typedGetters['config/getTokenKeys'].userToken +
      '.' +
      String(this.machine['gcode_macro VAR_MODEL']?.model ?? '') +
      '.'
    )
  }

  get noteNamespace() {
    return modelNamespace(this.legacyNoteNamespace, this.machine['gcode_macro VAR_MODEL']?.name)
  }
  readLocalNote(slot: number) {
    try {
      return readNote(
        localStorage.getItem(this.noteNamespace + slot) ??
          localStorage.getItem(this.legacyNoteNamespace + slot)
      )
    } catch {
      return {}
    }
  }

  activeSlot(tool: number) {
    return boundSlot(this.materials.bindings, tool, this.buffered)
  }

  toolConfig(tool: number) {
    return record(this.machine.configfile.settings[toolKey(tool)])
  }

  minExtrusion(tool: number) {
    return Math.max(1, Math.ceil(numberValue(this.toolConfig(tool).min_extrude_temp) ?? 170))
  }

  heatCaption(item: HeatItem, landscape: boolean) {
    const n = nozzleNumber(item.key)
    if (n) return landscape ? 'T' + (n - 1) : this.ui.tipNozzle + ' ' + n
    if (item.key === 'heater_bed') return this.ui.bed
    if (item.key === roomKey) return this.ui.printRoom
    if (item.key === dryerKey) return this.ui.spoolRoom
    return this.heaterLabel(item)
  }

  applyHeat(key: string, value: number) {
    this.runChecked(() => {
      const item = this.heatRows.find(row => row.key === key)
      return item?.editable && this.safe && !this.pending ? heatCommand(item, value) : undefined
    })
  }

  heaterLabel(item: HeatItem) {
    const n = nozzleNumber(item.key)
    if (n) return this.ui.nozzle + ' ' + n
    const bed = /^(?:heater_generic )?heater_bed[-_]?(\d*)$/i.exec(item.key)
    if (bed) {
      const zones = this.heatOptions.filter(row =>
        /^(?:heater_generic )?heater_bed[-_]?\d*$/i.test(row.key)
      )
      if (item.key === 'heater_bed' && zones.some(row => row.linked)) {
        return this.ui.bed + ' · ' + this.ui.synced
      }
      return this.ui.bed + (zones.length > 1 || bed[1] ? ' ' + (bed[1] || '1') : '')
    }
    for (const [key, name] of [
      [roomKey, this.ui.chamber],
      [dryerKey, this.ui.dryer]
    ]) {
      if (item.key.toUpperCase().startsWith(key.toUpperCase())) {
        return (name + ' ' + item.key.slice(key.length).replace(/^[-_]/, '')).trim()
      }
    }
    return item.key.replace(/^heater_generic /, '')
  }

  // Calibration prompts use the same device and cancellation checks as other controls.
  calibrationPrompt(title: string, message: string, action = this.ui.start) {
    return {
      title,
      message,
      buttons: [
        { text: this.ui.cancel, value: false },
        { text: action, value: true }
      ]
    }
  }

  // Every confirmation re-evaluates device state, target and command before dispatch.
  async runChecked(
    build: () => string | undefined,
    prompt?: string | ConfirmOptions,
    cooling = false,
    dispatch?: (script: string, waitKey: string) => void
  ) {
    const ready = () =>
      panelSession.status.ready &&
      this.safe &&
      (cooling ? !this.hasWait('tiertimeCooling') : !this.pending)
    if (!ready()) return
    const script = build()
    if (!script) return
    if (prompt) {
      const device = this.printerKey
      const controller = new AbortController()
      this.cancelConfirmation()
      this.confirmation = controller
      const options = typeof prompt === 'string' ? { message: prompt } : prompt
      const unwatch = this.$watch(
        () =>
          [this.printerKey, this.live, this.printing, this.safe, panelSession.status.ready].join(
            '|'
          ),
        this.cancelConfirmation
      )
      const allowed = await this.confirmPanel({ ...options, signal: controller.signal }).finally(
        () => {
          unwatch()
          if (this.confirmation === controller) this.confirmation = undefined
        }
      )
      if (!allowed || controller.signal.aborted || device !== this.printerKey) return
    }
    if (ready() && build() === script) {
      const key = cooling ? 'tiertimeCooling' : wait
      if (dispatch) dispatch(script, key)
      else this.sendGcode(script, key)
      return true
    }
    return false
  }

  cancelConfirmation() {
    this.confirmation?.abort()
    this.confirmation = undefined
  }

  beforeDestroy() {
    this.cancelConfirmation()
  }
}
