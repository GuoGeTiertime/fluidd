<template>
  <div>
    <v-dialog
      :value="!editing"
      :transition="false"
      max-width="680"
      content-class="tt-light-popup"
      :retain-focus="false"
      :persistent="writing"
      @input="!$event && close()"
    >
      <section
        class="tt-pad tt-light-sheet"
        role="dialog"
        aria-modal="true"
        :aria-label="words.thresholds"
        @keydown.esc.stop="close"
      >
        <header>
          <h2>{{ words.thresholds }}</h2>
          <button
            type="button"
            :disabled="writing"
            @click="close"
            >{{ words.close }}</button
          >
        </header>
        <div class="light-body">
          <div class="light-context"
            >{{ point.context }} · {{ point.label }} · {{ point.state }}</div
          >
          <div class="light-readings">
            <div
              v-for="entry in readings"
              :key="entry.label"
            >
              <small>{{ entry.label }}</small>
              <span>{{ entry.value }}</span>
            </div>
          </div>
          <div class="light-params">
            <button
              v-for="field in keys"
              :key="field"
              type="button"
              :data-threshold="field"
              :disabled="!editable || !storage"
              @click="edit(field)"
            >
              <small>{{ titles[field] }}</small>
              <span>{{ lux(draft[field], field === 'jump_threshold' ? 2 : 1) }}</span>
            </button>
          </div>
          <small
            v-if="hint"
            aria-live="polite"
            >{{ hint }}</small
          >
        </div>
        <footer>
          <button
            type="button"
            :disabled="!editable || !canRestart"
            @click="apply(false)"
            >{{ words.restart }}</button
          >
          <button
            type="button"
            class="main-key"
            :disabled="!editable || !change"
            @click="apply(true)"
            >{{ words.save }}</button
          >
        </footer>
      </section>
    </v-dialog>
    <panel-number
      v-if="editing"
      :title="titles[editing]"
      :message="point.context + ' · lx'"
      :min="editing === 'jump_threshold' ? 0.01 : 0.1"
      :max="maximum"
      :decimals="editing === 'jump_threshold' ? 2 : 1"
      :initial="draft[editing]"
      :wide="$vuetify.breakpoint.width > $vuetify.breakpoint.height"
      @close="endEdit()"
      @apply="endEdit"
    />
  </div>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { feedIdle } from './bufferActions'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import locales from './feedLocales.json'
import type { Signal } from './feedSensors'
import { forcedLight } from './lightTrial'
import {
  canAdjustLight,
  confirmedLight,
  lightChange,
  lightKeys,
  lightMaximum,
  lightPrefix,
  lightRange,
  lightRevision,
  lightValues,
  lightVariable,
  linkedBuffer,
  validPair,
  type LightKey,
  type Storage
} from './optical'
import PanelNumber from './PanelNumber.vue'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import { readTrial } from './trialStorage'

const quiet = { suppressError: true }
@Component({ components: { PanelNumber } })
export default class OpticalCard extends ControlMixin {
  @Prop({ type: Object, required: true }) readonly point!: Signal
  @Prop(Boolean) readonly ready!: boolean
  readonly maximum = lightMaximum
  readonly keys = lightKeys
  editing: LightKey | null = null
  original = ''
  draft = lightValues({})
  pairEdited = false
  jumpEdited = false
  writing = false
  message = ''
  private cancelled = false
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get titles() {
    return {
      lux_present: this.words.presentThreshold,
      lux_runout: this.words.emptyThreshold,
      jump_threshold: this.words.jumpThreshold
    }
  }
  get sensor() {
    return record(this.point.light?.reading)
  }
  get row() {
    return linkedBuffer(this.machine, this.sensor)
  }
  get macro() {
    return this.supports('AUTO_SET_FILAMENT_LIGHT_THRESHOLD')
  }
  get storage(): Storage | undefined {
    if (!this.machine.save_variables?.variables) return
    if (this.supports('SET_AFS_LIGHT_THRESHOLD')) return 'macro'
    if (
      !this.macro &&
      this.supports('SET_FILAMENT_LIGHT_SENSOR') &&
      this.supports('SAVE_VARIABLE') &&
      this.sensor.calib_var_prefix
    ) {
      return 'legacy'
    }
  }
  get canRestart() {
    return this.supports('SET_FILAMENT_LIGHT_SENSOR')
  }
  get stale() {
    return !!this.original && lightRevision(this.sensor) !== this.original
  }
  get allowed() {
    const row = this.row
    return !!(
      this.original &&
      !forcedLight(this.sensor) &&
      !this.stale &&
      row &&
      this.feedAllowed &&
      panelSession.status.ready &&
      !panelSession.status.failed &&
      this.tools.includes(row.tool) &&
      (!this.singleTool || row.tool === 0) &&
      /^[\w-]+$/.test(this.point.id) &&
      lightKeys.every(k => Number.isFinite(this.sensor[k])) &&
      canAdjustLight(row, this.paused)
    )
  }
  get editable() {
    return (
      this.ready &&
      !this.editing &&
      this.allowed &&
      !this.writing &&
      !!(this.storage || this.canRestart)
    )
  }
  get jumpOnly() {
    return this.jumpEdited && !this.pairEdited
  }
  get change() {
    return (
      this.storage &&
      lightChange(
        this.point.id,
        this.storage,
        this.sensor,
        this.draft,
        !this.jumpOnly,
        this.jumpEdited
      )
    )
  }
  get hint() {
    if (this.message) return this.message
    if (!this.ready || this.writing) return this.words.waitForDevice
    if (this.stale) return this.words.stale
    if (!this.editable) return this.words.stopToEdit
    if (!this.jumpOnly && !validPair(this.draft)) return this.words.invalid
    return ''
  }
  lux(value: unknown, decimals = 0) {
    return typeof value === 'number' && Number.isFinite(value)
      ? value.toFixed(decimals) + ' lx'
      : '—'
  }
  get readings() {
    const sensor = this.ready && !this.editing ? this.sensor : {}
    const saved = record(this.machine.save_variables?.variables)
    const prefix = lightVariable(this.point.id)
    const previous = this.macro
      ? lightRange(saved[prefix + '_cal_min'], saved[prefix + '_cal_max'])
      : lightRange(sensor.cal_lux_min, sensor.cal_lux_max)
    const min = sensor.lux_min
    const max = sensor.lux_max
    const valid = typeof min === 'number' && typeof max === 'number' && min <= max
    const w = this.words
    return [
      { label: w.current, value: this.lux(sensor.lux, 2) },
      { label: w.last, value: this.lux(previous?.min) + ' – ' + this.lux(previous?.max) },
      { label: w.measuredMin, value: this.lux(valid ? min : null) },
      { label: w.measuredMax, value: this.lux(valid ? max : null) }
    ]
  }
  @Watch('ready', { immediate: true })
  initialize() {
    if (!this.ready || this.original) return
    this.original = lightRevision(this.sensor)
    this.draft = lightValues(this.sensor)
  }
  @Watch('allowed')
  lock() {
    if (!this.allowed && this.editing) this.endEdit()
  }
  close() {
    if (!this.writing && !this.editing) this.$emit('close')
  }
  edit(field: LightKey) {
    if (!this.editable || document.hidden) return
    this.editing = field
    this.$emit('keypad', true)
  }
  endEdit(value?: number) {
    const field = this.editing
    if (!field) return
    if (this.allowed && value !== undefined) {
      if (field === 'jump_threshold') this.jumpEdited = true
      else if (this.draft[field] !== value) this.pairEdited = true
      this.draft[field] = value
      this.message = ''
    }
    this.editing = null
    this.$emit('keypad', false)
  }
  beforeDestroy() {
    this.cancelled = true
  }
  async apply(save: boolean) {
    const before = this.row
    const expected = this.change
    if (!this.editable || !before || (save ? !expected : !this.canRestart) || document.hidden) {
      return
    }
    const device = this.printerKey
    const paused = this.paused
    const name = this.point.id
    const current = () =>
      !this.cancelled &&
      !document.hidden &&
      this.safe &&
      this.ready &&
      this.printerKey === device &&
      this.paused === paused &&
      this.point.id === name &&
      this.row?.key === before.key &&
      this.row?.tool === before.tool
    const key = lightPrefix + name
    const power = 'output_pin POWER_AFS'
    const fields: Record<string, string[] | null> = {
      print_stats: ['state'],
      idle_timeout: ['state'],
      virtual_sdcard: ['is_active'],
      [this.machine.filabuffer ? 'filabuffer' : before.key]: null,
      [key]: null
    }
    if (this.machine[power]) fields[power] = ['value']
    this.writing = true
    this.message = this.words.waitForDevice
    try {
      if (
        before.feedMode === 'auto' &&
        !before.nativeModes &&
        this.canRestart &&
        (await readTrial(before.name))
      ) {
        this.message = this.words.stopToEdit
        return
      }
      if (!current()) return
      const fresh = record((await SocketActions.printerObjectsQuery(fields, quiet)).status)
      const sensor = record(fresh[key])
      const check = linkedBuffer(fresh, sensor)
      if (!current()) return
      if (
        !this.allowed ||
        !feedIdle(fresh) ||
        (record(fresh.print_stats).state === 'paused') !== paused ||
        (fields[power] && record(fresh[power]).value !== 1) ||
        !check ||
        check.key !== before.key ||
        check.tool !== before.tool ||
        check.mode !== before.mode ||
        !canAdjustLight(check, paused) ||
        lightRevision(sensor) !== this.original ||
        (save ? this.change?.command !== expected?.command : !this.canRestart)
      ) {
        this.message = this.words.stale
        return
      }
      const command = save
        ? expected?.command
        : 'SET_FILAMENT_LIGHT_SENSOR SENSOR=' + name + ' RESET_LUX=1'
      if (!command) return
      const response = await SocketActions.printerGcodeScript(command, {
        ...quiet,
        wait: 'tiertimeControl'
      })
      if (!current()) return
      if (response !== 'ok') throw Error()
      if (!save) {
        this.message = this.words.collecting
        return
      }
      const status = record(
        (
          await SocketActions.printerObjectsQuery(
            { [key]: [...lightKeys], save_variables: ['variables'] },
            quiet
          )
        ).status
      )
      if (!current()) return
      const saved = record(record(status.save_variables).variables)
      if (expected && confirmedLight(expected, record(status[key]), saved)) this.$emit('close')
      else this.message = this.words.notStored
    } catch {
      if (current()) this.message = this.words.unconfirmed
    } finally {
      this.writing = false
      if (!this.cancelled && !current()) this.$emit('close')
    }
  }
}
</script>
<style lang="scss">
.v-dialog.tt-light-popup {
  margin: 16px;
  border-radius: 16px;
  max-height: calc(100dvh - 32px);
  box-shadow: none;
}
.tt-pad.tt-light-sheet {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  max-height: calc(100dvh - 32px);
  box-shadow: inset 0 0 0 1px var(--border);
  border-radius: 16px;
  background: var(--panel);
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  font-size: 20px;
  line-height: 29px;
  overflow-wrap: anywhere;
  header,
  footer {
    display: flex;
    gap: 12px;
    align-items: center;
    flex: none;
  }
  header h2 {
    flex: 1;
    font-size: 26px;
  }
  header button {
    width: 112px;
    flex: none;
    font-size: 22px;
  }
  button {
    font-size: 20px;
    min-height: 64px;
    font-weight: 400;
    line-height: 1.2;
    padding: 4px 8px;
    white-space: normal;
    transition: none;
  }
  footer button {
    flex: 1;
    align-self: stretch;
  }
  footer .main-key {
    font-weight: 600;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 16px;
    line-height: 23px;
  }
  .light-context {
    font-size: 18px;
    color: var(--muted);
    line-height: 27px;
  }
  .light-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    min-height: 0;
    overflow: auto;
    scrollbar-width: thin;
    overscroll-behavior: contain;
    container-type: inline-size;
  }
  .light-readings,
  .light-params {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 12px;
  }
  .light-readings span {
    display: block;
    margin-top: 2px;
    contain: layout paint;
  }
  .light-params {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .light-params button {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    text-align: left;
    align-content: center;
    min-height: 80px;
    padding: 6px 42px 6px 16px;
    position: relative;
    font-size: 22px;
    line-height: 32px;
    small {
      text-overflow: ellipsis;
      white-space: nowrap;
      overflow: hidden;
    }
    &::after {
      content: '>';
      color: var(--blue);
      position: absolute;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
    }
  }
  @container (max-width:509px) {
    .light-params {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .light-params button:last-child {
      grid-column: 1/-1;
    }
  }
  @container (max-width:379px) {
    .light-readings {
      grid-template-columns: minmax(0, 1fr);
    }
    .light-params button {
      font-size: 18px;
      padding: 5px 18px 5px 9px;
    }
    .light-params button::after {
      right: 6px;
    }
  }
  @media (max-width: 480px), (max-height: 439px) {
    gap: 8px;
    padding: 12px;
    header h2 {
      font-size: 21px;
    }
    button,
    header button {
      min-height: 48px;
      font-size: 16px;
    }
    header button {
      width: 88px;
    }
    .light-body {
      gap: 8px;
    }
  }
}
</style>
