<template>
  <v-dialog
    :value="true"
    :transition="false"
    :max-width="reviewing ? 820 : 560"
    :content-class="reviewing ? 'light-calibration-host samples' : 'light-calibration-host'"
    :persistent="busy || !!warning"
    :retain-focus="false"
    @input="!$event && cancel()"
  >
    <section
      class="tt-pad light-calibration"
      :class="{ reviewing }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      :aria-busy="busy"
    >
      <h2>{{ title }}</h2>
      <div
        :key="phase"
        class="light-instruction"
      >
        <div>{{ message }}</div>
        <small
          v-if="feedback"
          role="status"
          >{{ feedback }}</small
        >
      </div>
      <div
        v-if="reviewing"
        class="light-extrema"
      >
        <div
          v-for="entry in samples"
          :key="entry.name"
          :class="entry.grade"
          :data-sample="entry.name"
        >
          <div>{{ entry.label }}</div>
          <small>{{ range(entry) }}</small>
        </div>
      </div>
      <div
        v-if="phase === 'sensitivity'"
        class="light-levels"
      >
        <button
          v-for="i in 10"
          :key="i"
          type="button"
          :aria-pressed="level === i"
          :disabled="!enabled"
          @click="level = i"
          >{{ i }}</button
        >
      </div>
      <footer>
        <button
          v-if="!finished && warning?.grade !== 'empty'"
          type="button"
          :disabled="busy"
          @click="cancel"
          >{{ warning ? words.skip : words.cancel }}</button
        >
        <button
          type="button"
          class="main-key"
          :disabled="busy || (!finished && !enabled)"
          @click="next"
          >{{ accept }}</button
        >
      </footer>
    </section>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { feedIdle } from './bufferActions'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import labels from './feedLocales.json'
import { bufferRows } from './feeds'
import type { Lamp } from './feedSensors'
import {
  automaticLight,
  calibrationScript,
  readSample,
  readyToSample,
  sensorTarget,
  verifyCalibration,
  type LightTarget,
  type LightSample
} from './lightCalibration'
import translations from './lightCalLocales.json'
import { lightPrefix, lightRevision } from './optical'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import { readTrial } from './trialStorage'

type Phase = 'start' | 'sample' | 'review' | 'sensitivity' | 'complete' | 'invalid'
const quiet = { suppressError: true }
@Component
export default class LightCalibration extends ControlMixin {
  @Prop({ type: Object, required: true }) readonly target!: LightTarget
  @Prop({ type: Array, required: true }) readonly lights!: Lamp[]
  phase: Phase = 'start'
  samples: LightSample[] = []
  choices: string[] = []
  warningIndex = -1
  level = 2
  progress = ''
  error = ''
  private cancelled = false
  private submitted = false
  get lang() {
    return languageId(this.$i18n.locale)
  }
  get words() {
    return translations[this.lang]
  }
  get busy() {
    return !!this.progress
  }
  get finished() {
    return this.phase === 'complete' || this.phase === 'invalid'
  }
  get reviewing() {
    return this.phase === 'review' && !this.warning
  }
  get warning() {
    return this.samples[this.warningIndex]
  }
  get row() {
    return bufferRows(this.machine).find(
      b => b.key === this.target.key && b.name === this.target.name && b.tool === this.target.tool
    )
  }
  get currentPoints() {
    return this.row ? sensorTarget(this.row, this.lights, labels[this.lang])?.points : undefined
  }
  get sameSensors() {
    const actual = this.currentPoints
    return (
      !!actual &&
      actual.length === this.target.points.length &&
      actual.every((p, i) => p.name === this.target.points[i].name)
    )
  }
  get unchanged() {
    return (
      this.sameSensors &&
      this.target.points.every((p, i) => p.revision === this.currentPoints?.[i].revision)
    )
  }
  get supported() {
    return (
      this.supports('APPLY_AFS_LIGHT_CALIBRATION') &&
      this.supports('SET_FILAMENT_LIGHT_SENSOR') &&
      !!this.machine.save_variables?.variables &&
      (this.row?.mode === 'disabled' || this.supports('FILA_BUFFER_STOP'))
    )
  }
  get valid() {
    return (
      this.safe &&
      !this.printing &&
      panelSession.status.ready &&
      !panelSession.status.failed &&
      this.sameSensors &&
      !!this.row &&
      automaticLight(this.row) &&
      (this.phase === 'start' || readyToSample(this.row)) &&
      this.tools.includes(this.target.tool) &&
      (!this.singleTool || this.target.tool === 0)
    )
  }
  get enabled() {
    return (
      !this.finished &&
      !this.busy &&
      this.valid &&
      this.supported &&
      this.feedAllowed &&
      this.unchanged
    )
  }
  get title() {
    const w = this.words
    if (this.finished) return w.title
    if (this.warning) return this.warning.label
    if (this.phase === 'start') return w.initial
    if (this.phase === 'sample') return w.sample
    if (this.phase === 'review') return w.extrema
    return w.sensitivity
  }
  get message() {
    const w = this.words
    const warning = this.warning
    if (this.phase === 'invalid') return w.invalid
    if (this.phase === 'complete') return w.complete
    if (warning) {
      return warning.min === undefined || warning.max === undefined
        ? w.empty
        : w.warn.replace('%1', (warning.max - warning.min).toFixed(2))
    }
    return this.phase === 'start'
      ? w.begin
      : this.phase === 'sample'
        ? w.insert
        : this.phase === 'review'
          ? w.review
          : w.save
  }
  get feedback() {
    const w = this.words
    if (this.finished) return ''
    if (this.busy || this.error) return this.progress || this.error
    if (!this.supported) {
      return w.requires.replace('%1', 'save_variables').replace('%2', 'APPLY_AFS_LIGHT_CALIBRATION')
    }
    return !this.enabled ? w.unavailable : ''
  }
  get accept() {
    const w = this.words
    return this.finished
      ? w.done
      : this.warning
        ? this.warning.grade === 'empty'
          ? w.skip
          : w.apply
        : this.phase === 'start'
          ? w.start
          : this.phase === 'sample'
            ? w.next
            : this.phase === 'review'
              ? w.continue
              : w.ok
  }
  range(sample: LightSample) {
    const { min, max } = sample
    const w = this.words
    if (min === undefined || max === undefined) return w.noSamples
    const diff = max - min
    return (
      w.range
        .replace('%1', min.toFixed(2))
        .replace('%2', max.toFixed(2))
        .replace('%3', diff.toFixed(2)) +
      (diff < 10 ? w.below.replace('%1', diff < 5 ? '5' : '10') : '')
    )
  }
  @Watch('printerKey')
  @Watch('live')
  invalidate() {
    if (this.finished) return
    this.cancelled = true
    this.phase = 'invalid'
    this.warningIndex = -1
    this.progress = ''
  }
  @Watch('valid')
  @Watch('unchanged')
  checkState() {
    if (!this.valid || (!this.submitted && !this.unchanged)) this.invalidate()
  }
  beforeDestroy() {
    this.cancelled = true
  }
  cancel() {
    if (this.busy) return
    if (this.warning) this.decide(false)
    else this.$emit('close')
  }
  decide(use: boolean) {
    if (!this.enabled) return
    if (this.warning && use && this.warning.grade !== 'empty') this.choices.push(this.warning.name)
    const i = this.samples.findIndex(
      (sample, j) => j > this.warningIndex && sample.grade !== 'normal'
    )
    this.warningIndex = i
    if (i >= 0) return
    if (this.choices.length) this.phase = 'sensitivity'
    else this.$emit('close')
  }
  async next() {
    if (this.busy) return
    if (this.finished) {
      this.$emit('close')
      return
    }
    if (!this.enabled || document.hidden) return
    if (this.phase === 'review') {
      this.decide(true)
      return
    }
    const w = this.words
    const phase = this.phase
    const paused = this.paused
    const current = () =>
      !this.cancelled &&
      !document.hidden &&
      this.valid &&
      this.paused === paused &&
      this.phase === phase
    this.error = ''
    this.progress = phase === 'start' ? w.resetting : phase === 'sample' ? w.capturing : w.saving
    try {
      const { row, status } = await this.query(paused)
      if (
        !current() ||
        !this.unchanged ||
        !this.feedAllowed ||
        !this.supported ||
        !this.row ||
        this.row.mode !== row.mode
      ) {
        return this.invalidate()
      }
      if (phase === 'start') {
        if (row.mode !== 'disabled') {
          await this.send('FILA_BUFFER_STOP BUFFER=' + row.name + '\nG4 P200')
          if (!current()) return this.invalidate()
          const actual = await this.query(paused)
          if (!readyToSample(actual.row)) throw Error()
        } else if (!readyToSample(row)) throw Error()
        if (!current() || !this.unchanged || !this.feedAllowed || !this.supported) {
          return this.invalidate()
        }
        await this.send(
          this.target.points
            .map(p => 'SET_FILAMENT_LIGHT_SENSOR SENSOR=' + p.name + ' RESET_LUX=1')
            .join('\n')
        )
        if (!current()) return this.invalidate()
        const result = await this.query(paused)
        if (!current() || !readyToSample(result.row) || !this.row || !readyToSample(this.row)) {
          throw Error()
        }
        this.phase = 'sample'
      } else if (!readyToSample(row)) {
        this.invalidate()
      } else if (phase === 'sample') {
        // Capture a fixed set once. Subsequent readings must never change what is being reviewed.
        this.samples = this.target.points.map(p =>
          readSample(p, record(status[lightPrefix + p.name]))
        )
        this.choices = this.samples.filter(s => s.grade === 'normal').map(s => s.name)
        this.phase = 'review'
      } else {
        const selected = this.samples.filter(s => this.choices.includes(s.name))
        const script = calibrationScript(this.target, selected, this.level)
        if (!script) throw Error()
        this.submitted = true
        await this.send(script)
        if (!current()) return this.invalidate()
        const actual = await this.query(paused, true)
        if (!current() || !readyToSample(actual.row)) return this.invalidate()
        const result = verifyCalibration(actual.status, row.name, selected, this.level)
        if (result.missing.length) this.error = w.missing.replace('%1', result.missing.join(', '))
        else if (!result.level) this.error = w.noLevel
        else this.phase = 'complete'
      }
    } catch {
      if (!current()) return this.invalidate()
      this.error = phase === 'start' ? w.failedReset : phase === 'sample' ? w.failedRead : w.failed
    } finally {
      this.progress = ''
      this.submitted = false
      if (!this.finished && !this.unchanged && this.phase !== 'sensitivity') this.invalidate()
    }
  }
  async send(command: string) {
    const response = await SocketActions.printerGcodeScript(command, {
      ...quiet,
      wait: 'tiertimeControl'
    })
    if (response !== 'ok') throw Error()
  }
  async query(paused: boolean, after = false) {
    const fields: Record<string, string[] | null> = {
      print_stats: ['state'],
      virtual_sdcard: ['is_active'],
      idle_timeout: ['state'],
      [this.machine.filabuffer ? 'filabuffer' : this.target.key]: null
    }
    if (after) fields.save_variables = ['variables']
    for (const { name } of this.target.points) fields[lightPrefix + name] = null
    if (
      this.row?.feedMode === 'auto' &&
      !this.row.nativeModes &&
      (await readTrial(this.target.name))
    ) {
      throw Error()
    }
    if (this.cancelled || document.hidden) throw Error()
    const status = record((await SocketActions.printerObjectsQuery(fields, quiet)).status)
    const row = bufferRows(status).find(
      b => b.key === this.target.key && b.name === this.target.name && b.tool === this.target.tool
    )
    if (
      !row ||
      !feedIdle(status) ||
      !automaticLight(row) ||
      (record(status.print_stats).state === 'paused') !== paused ||
      this.target.points.some(p => {
        const sensor = record(status[lightPrefix + p.name])
        return (
          sensor.filabuffer !== this.target.name || (!after && p.revision !== lightRevision(sensor))
        )
      })
    ) {
      throw Error()
    }
    return { row, status }
  }
}
</script>
<style lang="scss">
.v-dialog.light-calibration-host {
  transition: none;
  margin: 12px 20px;
  border-radius: 16px;
  box-shadow: none;
  max-height: calc(100% - 24px);
  &.samples {
    container-type: size;
    height: calc(100% - 24px);
  }
}
html.tt-panel-document .v-dialog.light-calibration-host.samples {
  max-height: calc(100% - 24px);
}
.tt-pad.light-calibration {
  --lc-gap: 12px;
  --lc-inset: 20px;
  --lc-button: 56px;
  --lc-row: 62px;
  --lc-space: 6px;
  display: flex;
  flex-direction: column;
  gap: var(--lc-gap);
  padding: var(--lc-inset);
  color: var(--text);
  box-shadow: inset 0 0 0 2px var(--blue);
  border-radius: 16px;
  background: var(--surface);
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  font-size: 20px;
  line-height: 29px;
  max-height: calc(100dvh - 24px);
  overflow-wrap: anywhere;
  h2 {
    font-size: 28px;
    font-weight: 400;
    line-height: 40px;
  }
  .light-instruction {
    overflow: auto;
    padding-right: 12px;
    color: var(--muted);
    scrollbar-width: thin;
  }
  small {
    font-size: 16px;
    line-height: 23px;
    display: block;
  }
  .light-instruction small {
    color: var(--amber);
    margin-top: var(--lc-gap);
  }
  &.reviewing {
    height: 100%;
    .light-instruction {
      flex: none;
      max-height: 30%;
    }
  }
  .light-extrema {
    flex: 1;
    overflow: auto;
    min-height: 0;
    scrollbar-width: thin;
    > div {
      font-size: 18px;
      line-height: 27px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-height: var(--lc-row);
      margin-right: 12px;
      padding: 3px 10px;
      background: var(--panel);
      box-shadow: inset 0 0 0 1px var(--outline, var(--line));
      border-radius: 8px;
      & + div {
        margin-top: var(--lc-space);
      }
      &.warn {
        color: var(--text);
        --outline: var(--amber);
      }
      &.empty,
      &.low {
        --outline: var(--red);
      }
      small {
        color: var(--outline, var(--muted));
      }
    }
  }
  button {
    min-height: var(--lc-button);
    padding: 6px;
    line-height: 1.15;
    font-weight: 400;
    font-size: 22px;
    transition: none;
  }
  button[aria-pressed='true'] {
    box-shadow: inset 0 0 0 1px var(--blue);
    font-weight: 600;
  }
  footer {
    display: flex;
    flex: none;
    gap: 10px;
    button {
      flex: 1;
    }
    .main-key {
      font-weight: 600;
    }
  }
  .light-levels {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
    button {
      min-height: 48px;
    }
  }
  @container (max-height:515px) {
    &.reviewing {
      --lc-inset: 14px;
      --lc-gap: 6px;
      --lc-button: 48px;
      --lc-row: 47px;
      --lc-space: 3px;
    }
  }
  @container (max-height:455px) and (min-width:575px) {
    &.reviewing {
      --lc-row: 42px;
      h2 {
        font-size: 24px;
        line-height: 32px;
      }
      .light-extrema > div {
        font-size: 16px;
        line-height: 20px;
        padding-block: 2px;
        small {
          font-size: 15px;
          line-height: 18px;
        }
      }
    }
  }
  @media (max-height: 539px) {
    --lc-inset: 14px;
    --lc-gap: 6px;
    --lc-button: 48px;
    --lc-row: 47px;
    --lc-space: 3px;
  }
  @media (max-width: 500px), (max-height: 410px) {
    --lc-inset: 14px;
    --lc-gap: 8px;
    h2 {
      font-size: 22px;
      line-height: 30px;
    }
    font-size: 17px;
    line-height: 24px;
    button {
      font-size: 18px;
    }
  }
  @media (max-width: 599.98px) and (max-height: 350px) {
    // Keep the threshold warning legible above both rows of sensitivity keys.
    html:not(.tt-panel-document) & {
      --lc-inset: 10px;
      --lc-gap: 4px;
      --lc-button: 44px;
      line-height: 22px;
      h2 {
        line-height: 26px;
      }
      .light-levels button {
        min-height: 44px;
      }
    }
  }
}
</style>
