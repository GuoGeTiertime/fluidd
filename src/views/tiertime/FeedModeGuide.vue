<template>
  <material-choice
    v-if="choosing"
    :title="labels.change"
    :context="context"
    :options="options"
    @select="choose"
    @close="choosing = false"
  />
  <section
    v-else-if="row"
    class="feed-mode-guide"
  >
    <header>
      <div
        ><h1>{{ labels.title }}</h1
        ><small
          >{{ context
          }}{{
            step ? ' → ' + (step.mode === 'manual' ? labels.targetManual : labels.targetAuto) : ''
          }}</small
        ></div
      >
      <button
        type="button"
        :disabled="busy"
        @click="close"
        >{{ labels.back }}</button
      >
    </header>
    <div class="mode-scroll">
      <div class="mode-info">{{ message }}</div>
      <div
        v-if="row.filamentMode !== 'transparent_manual'"
        class="mode-state"
        :class="{ alarm: row.jam }"
        >{{ statusLabel }}</div
      >
      <template v-if="!step">
        <button
          v-if="row.nativeModes"
          type="button"
          data-mode="choose"
          :disabled="!canSwitch"
          @click="choosing = true"
          >{{ labels.change }}</button
        >
        <button
          v-else-if="!trial"
          type="button"
          data-mode="legacy"
          :disabled="!canSwitch"
          @click="choose(row.manual ? 'auto' : 'manual')"
          >{{ row.manual ? labels.useAuto : labels.useManual }}</button
        >
        <button
          v-for="item in trialChannels"
          :key="item.name"
          type="button"
          class="mode-field"
          :data-trial="item.name"
          :disabled="!canUse || row.jam || !supports('FILA_BUFFER_STOP')"
          @click="toggleTrial(item.name)"
        >
          <small>{{ channelTitle(item.index) }}</small><span>{{ labels.transparent_buffer }}</span>
        </button>
        <template v-if="trial">
          <button
            type="button"
            data-trial="restore"
            :disabled="!canUse"
            @click="toggleTrial('')"
            >{{ labels.restore }}{{ trialLabel }}</button
          >
          <button
            v-if="!trialActive"
            type="button"
            data-trial="reapply"
            :disabled="!canUse || row.jam"
            @click="toggleTrial(trial.feeder)"
            >{{ labels.reapply }}</button
          >
        </template>
      </template>
      <template v-else>
        <template v-if="needEmpty">
          <button
            v-if="showCut"
            type="button"
            class="mode-cut"
            :disabled="!canUse || row.jam || !build('cut')"
            @click="control('cut')"
            >{{ words.cut }}</button
          >
          <button
            v-for="(c, i) in row.channels"
            :key="c.name"
            type="button"
            class="mode-field"
            :data-retract="c.name"
            :disabled="!canUse || !retractScript(row, c.name)"
            @click="retract(c.name, i)"
          >
            <small>{{ channelTitle(i) }}</small
            ><span>{{ cutRequired(c) ? words.cutFirst : labels.unload }}</span>
          </button>
        </template>
        <button
          v-if="!transparent && row.outlet === true && (row.manual || clearPath)"
          type="button"
          data-mode="withdraw"
          :disabled="!canUse || !withdrawScript(row)"
          @click="withdraw"
          >{{ labels.withdraw }}</button
        >
      </template>
    </div>
    <div
      v-if="operating || notice || !supported"
      class="mode-notice"
      role="status"
      >{{ operating ? words.waitForDevice : notice || words.waiting }}</div
    >
    <footer v-if="step">
      <button
        v-if="row.nativeModes"
        type="button"
        :disabled="busy"
        @click="reset"
        >{{ labels.cancelSwitch }}</button
      >
      <button
        type="button"
        class="main-key"
        data-mode="switch"
        :disabled="!canSwitch || !command"
        @click="change"
        >{{ accept }}</button
      >
    </footer>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { feedIdle, targetRow } from './bufferActions'
import BufferControl from './BufferControl'
import {
  hardwareLimit,
  identifier,
  integer,
  materialState,
  numberValue,
  profileState,
  record,
  toolKey
} from './controls'
import locales from './feedModeLocales.json'
import {
  confirmedMode,
  emptyAutomatic,
  feedIdentity,
  modeOptions,
  modePathClear,
  switchScript,
  type ModeProgress,
  type ModeOption
} from './feedModes'
import { cutContext, needsCut, routeCommand, type BufferRow } from './feeds'
import {
  sameTrial,
  snapshotTrial,
  trialReady,
  trialScript,
  trialSensors,
  type LightTrial
} from './lightTrial'
import MaterialChoice from './MaterialChoice.vue'
import { lightPrefix } from './optical'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import { readTrial, persistTrial } from './trialStorage'

const quiet = { suppressError: true }
@Component({ components: { MaterialChoice } })
export default class FeedModeGuide extends BufferControl {
  @Prop(Object) readonly progress?: ModeProgress
  choosing = false
  private disposed = false
  private gate?: AbortController
  private readonly optics: string[] = []
  trial: LightTrial | null = null
  loadedTrial = false
  get legacyTrial() {
    return (
      this.row?.feedMode === 'auto' &&
      !this.row.nativeModes &&
      this.supports('SET_FILAMENT_LIGHT_SENSOR')
    )
  }
  get trialChannels() {
    if (!this.legacyTrial || !this.row || !this.loadedTrial || this.trial) return []
    const row = this.row
    return row.channels.flatMap((c, i) =>
      trialSensors(row, c.name, this.channels) ? [{ name: c.name, index: i }] : []
    )
  }
  get trialActive() {
    return !!(this.trial && this.row && trialReady(this.trial, this.row, this.channels))
  }
  get trialLabel() {
    const index = this.row?.channels.findIndex(c => c.name === this.trial?.feeder) ?? -1
    return index < 0 ? '' : ' · ' + this.channelTitle(index)
  }
  async loadTrial() {
    const source = this.source
    this.loadedTrial = false
    this.trial = null
    if (!this.legacyTrial) return
    try {
      const trial = await readTrial(this.target.name)
      if (this.disposed || !this.live || source !== this.source) return
      this.trial = trial
      this.loadedTrial = true
      if (trial && this.progress) this.reset()
    } catch {
      if (!this.disposed) this.notice = this.labels.unavailable
    }
  }
  async toggleTrial(feeder: string) {
    if (
      !this.canUse ||
      !this.row ||
      !this.loadedTrial ||
      !this.legacyTrial ||
      this.step ||
      !this.supports('FILA_BUFFER_STOP')
    ) {
      return
    }
    const w = this.labels
    const existing = this.trial
    const restore = !feeder
    const channel = feeder || existing?.feeder
    if (!channel || (!restore && this.row.jam) || (existing && channel !== existing.feeder)) return
    const names = trialSensors(this.row, channel, this.channels)
    if (!names) return
    const title = restore ? w.restore : existing ? w.reapply : w.testTitle
    const index = this.row.channels.findIndex(c => c.name === channel)
    if (
      !(await this.askMode(
        title,
        this.channelTitle(index) + '\n' + (restore ? w.restoreHint : w.testHint),
        title
      ))
    ) {
      return
    }
    const source = this.source
    const current = () => this.valid() && this.source === source && this.legacyTrial
    this.notice = ''
    this.operating = true
    try {
      if (!sameTrial(existing, await readTrial(this.target.name)) || !current()) throw Error()
      const first = await this.refresh(names)
      if (!current() || feedIdentity(first.row) !== source) throw Error()
      if (first.row.mode !== 'disabled' || first.row.active || first.row.busy) {
        await this.sendMode('FILA_BUFFER_STOP BUFFER=' + first.row.name)
      }
      const stopped = await this.refresh(names)
      if (!current() || feedIdentity(stopped.row) !== source) throw Error()
      const trial = existing ?? snapshotTrial(stopped.row, channel, stopped.status)
      if (!trial) {
        this.notice = w.originals
        return
      }
      const command = trialScript(trial, stopped.row, stopped.status, restore)
      if (!command) {
        this.notice = restore ? w.restoreFailed : w.clearOthers
        return
      }
      if (!existing) {
        if ((await readTrial(this.target.name)) || !current()) throw Error()
        await persistTrial(trial)
      }
      if (!current() || !sameTrial(trial, await readTrial(trial.buffer)) || !current()) {
        throw Error()
      }
      this.trial = trial
      const fresh = await this.refresh(names)
      if (
        !current() ||
        feedIdentity(fresh.row) !== source ||
        !this.row ||
        trialScript(trial, this.row, this.channels, restore) !== command ||
        trialScript(trial, fresh.row, fresh.status, restore) !== command
      ) {
        throw Error()
      }
      await this.sendMode(command)
      if (!current()) return
      const actual = await this.refresh(names)
      if (
        !current() ||
        actual.row.mode !== 'disabled' ||
        actual.row.active ||
        !trialReady(trial, actual.row, actual.status, restore)
      ) {
        this.notice = restore ? w.restoreFailed : w.trialPending
        return
      }
      if (restore) {
        if (!sameTrial(trial, await readTrial(trial.buffer)) || !current()) throw Error()
        await persistTrial(trial, true)
        if (!current() || (await readTrial(trial.buffer))) throw Error()
        this.trial = null
      }
      this.notice = restore ? w.restored : w.applied
    } catch {
      this.notice = restore ? w.restoreFailed : w.unavailable
      if (current()) await this.loadTrial()
    } finally {
      this.operating = false
    }
  }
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
  get step() {
    return this.progress && this.progress.source === this.source ? this.progress : undefined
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
  get frontLoaded() {
    return this.canUse && this.showCut && this.front.filament_detected === true
  }
  get supported() {
    return this.row?.nativeModes
      ? this.supports('FILA_BUFFER_SET_MODE') && !!this.machine.save_variables?.variables
      : this.supports('SET_FILABUFFER_MODE')
  }
  get canSwitch() {
    return (
      this.canUse &&
      (!this.legacyTrial || (this.loadedTrial && !this.trial)) &&
      this.supported &&
      (this.row?.mode === 'disabled' || this.supports('FILA_BUFFER_STOP'))
    )
  }
  get options() {
    return this.row
      ? modeOptions(this.row).map(item => ({
          value: item.mode + (item.feeder ? ':' + item.feeder : ''),
          label: this.modeLabel(item),
          item
        }))
      : []
  }
  modeLabel(item: ModeOption) {
    const index = this.row?.channels.findIndex(c => c.name === item.feeder) ?? -1
    return this.labels[item.mode] + (index >= 0 ? ' · ' + this.channelTitle(index) : '')
  }
  get needEmpty() {
    return !!(this.row && this.step && emptyAutomatic(this.row, this.step.mode))
  }
  get clearPath() {
    return this.row && modePathClear(this.row, true)
  }
  get transparent() {
    return (
      this.row?.filamentMode.startsWith('transparent_') ||
      this.step?.mode.startsWith('transparent_')
    )
  }
  get message() {
    const row = this.row
    const w = this.labels
    if (!row) return ''
    if (this.trial) return w.transparent_buffer
    if (!this.step) {
      const idx = row.channels.findIndex(c => c.name === row.lockedFeeder)
      const mode = row.filamentMode
      const label =
        mode === 'transparent_manual'
          ? w.transparent_manual
          : mode === 'transparent_buffer'
            ? w.transparent_buffer
            : row.manual
              ? w.manual
              : w.auto
      return label + (idx < 0 ? '' : ' · ' + this.channelTitle(idx))
    }
    if (this.needEmpty) return w.emptyBoth
    if (this.transparent) return this.step.mode === 'transparent_buffer' ? w.transfer : w.clearPath
    return w.clearManual
  }
  get statusLabel() {
    const row = this.row
    if (!row) return ''
    if (row.jam) return this.labels.jam
    if (this.trial || row.filamentMode === 'transparent_buffer') return this.labels.opticsOff
    return (
      this.words.outlet +
      ' · ' +
      (row.outlet == null
        ? this.words.unknown
        : row.outlet
          ? this.words.present
          : this.words.absent)
    )
  }
  get accept() {
    return this.step?.mode === 'transparent_buffer'
      ? this.labels.confirmLoading
      : this.step?.mode !== 'manual' || this.transparent
        ? this.labels.confirmClear
        : this.labels.switchManual
  }
  get command() {
    return this.row && this.step ? switchScript(this.row, this.step) : undefined
  }
  mounted() {
    if (panelSession.active) this.$emit('optics', { lights: this.optics, overview: true })
    if (!this.source) this.close()
    else this.loadTrial()
  }
  @Watch('source')
  changed() {
    this.gate?.abort()
    this.choosing = false
    if (this.progress && !this.step) this.reset()
    if (!this.row) this.close()
    else this.loadTrial()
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
  reset() {
    this.notice = ''
    this.$emit('cut', '')
    this.$emit('progress', null)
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
  async choose(value: string) {
    this.choosing = false
    const option = this.options.find(o => o.value === value)
    if (!this.canSwitch || this.step || !option || !identifier(this.target.name)) return
    const w = this.labels
    const source = this.source
    if (
      !(await this.askMode(w.switchTitle.replace('%1', option.label), w.beforeStop, w.begin)) ||
      !this.canSwitch ||
      this.source !== source
    ) {
      return
    }
    this.notice = ''
    this.operating = true
    try {
      let { row } = await this.refresh()
      if (feedIdentity(row) !== source || this.source !== source || !this.supported) throw Error()
      if (row.mode !== 'disabled' || row.active || row.busy) {
        if (!this.supports('FILA_BUFFER_STOP')) throw Error()
        await this.sendMode('FILA_BUFFER_STOP BUFFER=' + row.name)
        row = (await this.refresh()).row
      }
      if (
        feedIdentity(row) !== source ||
        source !== this.source ||
        row.mode !== 'disabled' ||
        row.active ||
        row.busy
      ) {
        throw Error()
      }
      this.$emit('progress', { ...option.item, source })
    } catch {
      this.notice = w.notStopped
    } finally {
      this.operating = false
    }
  }
  async change() {
    const target = this.step
    const script = this.command
    if (!target || !script || !this.canSwitch) return
    this.operating = true
    this.notice = ''
    try {
      if (this.legacyTrial && (await readTrial(this.target.name))) throw Error()
      const { row } = await this.refresh()
      if (this.command !== script || switchScript(row, target) !== script || !this.supported) {
        throw Error()
      }
      await this.sendMode(script)
      const actual = await this.refresh()
      const value = target.mode + (target.feeder ? ':' + target.feeder : '')
      if (
        !confirmedMode(actual.row, target) ||
        (row.nativeModes &&
          record(record(actual.status.save_variables).variables)[
            'filabuffer_mode_' + row.name.toLowerCase()
          ] !== value)
      ) {
        throw Error()
      }
      this.reset()
      this.notice = this.labels.changed + ' · ' + this.modeLabel(target)
    } catch {
      this.notice = this.labels.failed
    } finally {
      this.operating = false
    }
  }

  cutRequired(c: BufferRow['channels'][number]) {
    return this.row && needsCut(this.row, c) && (!this.cut || this.cut !== cutContext(this.row))
  }
  retractScript(row: BufferRow, name: string) {
    if (
      !this.needEmpty ||
      row.mode !== 'disabled' ||
      !this.supports('FILA_BUFFER_RETRACT_FILAMENT')
    ) {
      return
    }
    return routeCommand(row, name, 'retract', this.cut)
  }
  async retract(name: string, index: number) {
    if (!this.row || !this.canUse) return
    const script = this.retractScript(this.row, name)
    if (
      !script ||
      !(await this.askMode(
        this.labels.retractConfirm,
        this.channelTitle(index),
        this.labels.unload
      ))
    ) {
      return
    }
    this.operating = true
    this.notice = ''
    try {
      const { row } = await this.refresh()
      if (
        !this.row ||
        this.source !== feedIdentity(row) ||
        this.retractScript(this.row, name) !== script ||
        this.retractScript(row, name) !== script
      ) {
        throw Error()
      }
      this.$emit('cut', '')
      await this.sendMode(script)
      this.notice = this.words.sourceNotice
    } catch {
      this.notice = this.labels.retractFail
    } finally {
      this.operating = false
    }
  }
  withdrawScript(row: BufferRow, status: Record<string, unknown> = this.machine) {
    const homed = record(status.toolhead).homed_axes
    const tool = row.tool
    const state = profileState(status[materialState])
    const slot = this.activeSlot(tool)
    const temperature = slot == null ? undefined : numberValue(record(state.profiles[slot]).extrude)
    if (
      !this.step ||
      this.transparent ||
      row.jam ||
      row.outlet !== true ||
      row.busy ||
      !(row.manual || modePathClear(row, true)) ||
      row.mode !== 'disabled' ||
      !this.supports('UI_WITHDRAW') ||
      (!row.manual && !this.supports('FILA_BUFFER_STOP')) ||
      typeof homed !== 'string' ||
      !['x', 'y', 'z'].every(axis => homed.includes(axis)) ||
      !state.ready ||
      slot == null ||
      String(state.bindings[tool]) !== String(slot) ||
      !integer(
        temperature,
        this.minExtrusion(tool),
        hardwareLimit(toolKey(tool), this.toolConfig(tool))
      )
    ) {
      return
    }
    return (
      'UI_WITHDRAW N=' +
      tool +
      ' TEMP=' +
      temperature +
      (row.manual ? '' : '\nFILA_BUFFER_STOP BUFFER=' + row.name)
    )
  }
  async withdraw() {
    if (!this.row || !this.canUse) return
    const script = this.withdrawScript(this.row)
    if (
      !script ||
      !(await this.askMode(
        this.labels.withdrawConfirm,
        this.labels.withdrawHint,
        this.labels.withdraw
      ))
    ) {
      return
    }
    this.operating = true
    this.notice = ''
    try {
      const { row, status } = await this.refresh()
      if (
        !this.row ||
        this.source !== feedIdentity(row) ||
        this.withdrawScript(this.row) !== script ||
        this.withdrawScript(row, status) !== script
      ) {
        throw Error()
      }
      this.$emit('cut', '')
      await this.sendMode(script)
      this.notice = this.labels.remove
    } catch {
      this.notice = this.labels.withdrawFail
    } finally {
      this.operating = false
    }
  }
}
</script>
<style lang="scss" scoped>
.feed-mode-guide {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  flex: 1;
  padding: 12px 24px 24px;
  gap: 12px;
  overflow-wrap: anywhere;
  font-size: 20px;
  line-height: 29px;
  button {
    font-size: 22px;
    line-height: 1.2;
    min-height: 64px;
    transition: none;
    font-weight: 400;
    white-space: normal;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex: none;
    h1 {
      font-size: 22px;
      line-height: 34px;
    }
    small {
      display: block;
      font-size: 13px;
      line-height: 18px;
      margin-top: 2px;
    }
    button {
      width: 112px;
      flex: none;
    }
  }
  .mode-scroll {
    min-height: 0;
    flex: 1;
    overflow: auto;
    scrollbar-width: thin;
    padding-right: 12px;
    overscroll-behavior: contain;
    > * + * {
      margin-top: 12px;
    }
    > button {
      width: 100%;
    }
    .mode-cut {
      width: 200px;
    }
  }
  .mode-state,
  .mode-notice {
    font-size: 18px;
    line-height: 27px;
    color: var(--muted);
    &.alarm {
      color: var(--red);
    }
  }
  .mode-field {
    position: relative;
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    justify-content: center;
    text-align: left;
    gap: 2px;
    padding: 7px 40px 7px 18px;
    min-height: 80px;
    line-height: 32px;
    small {
      font-size: 16px;
      line-height: 23px;
    }
    &::after {
      content: '>';
      position: absolute;
      right: 18px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--blue);
    }
  }
  footer {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: none;
    button {
      width: 200px;
    }
    button.main-key {
      flex: 1;
      min-height: 80px;
      font-weight: 600;
    }
  }
}
@container (min-width:520px) and (max-width:660px) {
  .feed-mode-guide .mode-scroll button[data-trial='restore'] {
    font-size: 20.5px;
    padding-inline: 6px;
  }
}
@container (max-width:519px) or (max-height:470px) {
  .feed-mode-guide {
    padding: 8px 12px 12px;
    gap: 8px;
    font-size: 17px;
    line-height: 24px;
    header h1 {
      font-size: 20px;
      line-height: 26px;
    }
    header button {
      width: 88px;
    }
    button {
      min-height: 50px;
      font-size: 17px;
    }
    .mode-state,
    .mode-notice {
      font-size: 16px;
      line-height: 21px;
    }
    .mode-scroll {
      padding-right: 0;
      > * + * {
        margin-top: 8px;
      }
    }
    .mode-field {
      min-height: 64px;
      line-height: 22px;
    }
    footer button {
      width: 35%;
    }
    footer button.main-key {
      min-height: 62px;
    }
  }
}
</style>
