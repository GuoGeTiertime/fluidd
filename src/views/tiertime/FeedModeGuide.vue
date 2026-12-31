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
import ModeControl from './ModeControl'
import { readTrial, persistTrial } from './trialStorage'

@Component({ components: { MaterialChoice } })
export default class FeedModeGuide extends ModeControl {
  @Prop(Object) readonly progress?: ModeProgress
  choosing = false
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
  get step() {
    return this.progress && this.progress.source === this.source ? this.progress : undefined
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
    return this.outletLabel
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
  reset() {
    this.notice = ''
    this.$emit('cut', '')
    this.$emit('progress', null)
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
<style lang="scss" scoped src="./modeGuide.scss"></style>
